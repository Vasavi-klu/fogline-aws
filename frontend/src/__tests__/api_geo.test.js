import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, ApiError, NetworkError, setNetworkGate } from '../services/api.js'
import { ROUTE, haversineM, nearestSegment, projectToKm, validCoords } from '../utils/geo.js'
import { ageText, formatDistance, isoMinutesAgo, newEventId, severityOf, verificationOf } from '../utils/format.js'

afterEach(() => { setNetworkGate(() => true); vi.restoreAllMocks() })

describe('api client', () => {
  it('blocks all traffic during a simulated signal drop without calling fetch', async () => {
    const f = vi.spyOn(globalThis, 'fetch')
    setNetworkGate(() => false)
    await expect(api.health()).rejects.toBeInstanceOf(NetworkError)
    expect(f).not.toHaveBeenCalled()
  })
  it('maps server error envelope to ApiError and sends the trip token header', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ error: { code: 'unauthorized', message: 'nope' } }), { status: 401 }))
    await expect(api.getTrip('t1', 'tok')).rejects.toMatchObject({ status: 401, code: 'unauthorized' })
    expect(f.mock.calls[0][1].headers['X-Trip-Token']).toBe('tok')
  })
  it('treats fetch failure as NetworkError and 5xx as retryable', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('failed'))
    await expect(api.health()).rejects.toBeInstanceOf(NetworkError)
    expect(new ApiError(503, 'x', 'y').retryable).toBe(true)
    expect(new ApiError(422, 'x', 'y').retryable).toBe(false)
  })
})

describe('geo + format', () => {
  it('validates coordinates', () => {
    expect(validCoords(16.3, 80.4)).toBe(true)
    expect(validCoords(123, 80)).toBe(false)
    expect(validCoords(NaN, 80)).toBe(false)
  })
  it('matches Guntur and rejects far-away points', () => {
    expect(nearestSegment(16.3067, 80.4365).segment.segment_id).toBe('NH16-GNT')
    expect(nearestSegment(28.6, 77.2).segment).toBeNull()
  })
  it('projects onto the route km axis', () => {
    expect(Math.round(projectToKm(16.3067, 80.4365).km)).toBeGreaterThan(340)
    expect(ROUTE.length).toBeGreaterThan(100)
    expect(Math.round(haversineM(0, 0, 0, 1) / 1000)).toBe(111)
  })
  it('formats distance, age and ids', () => {
    expect(formatDistance(450)).toBe('450 m'); expect(formatDistance(2500)).toBe('2.5 km')
    expect(ageText(isoMinutesAgo(95))).toBe('1 h 35 min ago'); expect(ageText(null)).toBe('no timestamp')
    expect(newEventId()).toMatch(/^[0-9a-f-]{36}$/)
    expect(severityOf('dense').label).toBe('Dense fog'); expect(verificationOf('stale').tone).toBe('warn')
  })
})
