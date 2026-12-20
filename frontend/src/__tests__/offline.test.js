import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as queue from '../services/offlineQueue.js'
import { syncQueue, backoffMs } from '../services/sync.js'
import { ApiError, NetworkError } from '../services/api.js'
import { newEventId } from '../utils/format.js'

const report = (over = {}) => ({ event_id: newEventId(), report_type: 'fog', segment_id: 'NH16-GNT', visibility_m: 90,
  reported_at: new Date().toISOString(), ...over })

beforeEach(async () => { await queue.clearAll() })

describe('IndexedDB offline queue', () => {
  it('persists reports with pending status and a unique id', async () => {
    const r = report()
    await queue.enqueue(r)
    const all = await queue.listAll()
    expect(all).toHaveLength(1)
    expect(all[0]).toMatchObject({ event_id: r.event_id, status: 'pending', attempts: 0 })
  })
  it('ignores a second enqueue of the same event id', async () => {
    const r = report()
    await queue.enqueue(r); await queue.enqueue(r)
    expect(await queue.listAll()).toHaveLength(1)
  })
  it('rejects payloads without event_id', async () => {
    await expect(queue.enqueue({ report_type: 'fog' })).rejects.toThrow()
  })
  it('lists in creation order and clears finished only', async () => {
    const a = report(), b = report()
    await queue.enqueue(a); await new Promise((r) => setTimeout(r, 5)); await queue.enqueue(b)
    await queue.update(a.event_id, { status: 'synced' })
    expect((await queue.listAll()).map((x) => x.event_id)).toEqual([a.event_id, b.event_id])
    await queue.clearFinished()
    expect((await queue.listAll()).map((x) => x.event_id)).toEqual([b.event_id])
  })
})

describe('sync after reconnect', () => {
  it('stays pending while offline, then syncs everything once online', async () => {
    const a = report(), b = report()
    await queue.enqueue(a); await new Promise((r) => setTimeout(r, 5)); await queue.enqueue(b)

    const offline = vi.fn().mockRejectedValue(new NetworkError('down'))
    const s1 = await syncQueue({ sendReport: offline })
    expect(s1.stoppedOffline).toBe(true)
    expect(offline).toHaveBeenCalledTimes(1)               // stops at the first network failure
    expect((await queue.listPending())).toHaveLength(2)
    expect((await queue.listAll())[0].attempts).toBe(1)

    const sent = []
    const online = vi.fn(async (p) => { sent.push(p.event_id); return { status: 'accepted', duplicate: false } })
    const s2 = await syncQueue({ sendReport: online })
    expect(s2).toMatchObject({ synced: 2, remaining: 0, stoppedOffline: false })
    expect(sent).toEqual([a.event_id, b.event_id])          // same ids as queued -> idempotent on the server
  })

  it('records server-side rejection of a stale report as synced+rejected', async () => {
    const r = report({ reported_at: new Date(Date.now() - 75 * 60000).toISOString() })
    await queue.enqueue(r)
    const s = await syncQueue({ sendReport: async () => ({ status: 'rejected', rejection_reason: 'stale_report_age_75min_exceeds_60min' }) })
    expect(s.rejected).toBe(1)
    const [rec] = await queue.listAll()
    expect(rec.status).toBe('synced')
    expect(rec.server.rejection_reason).toMatch(/stale_report/)
  })

  it('marks 4xx as failed (not retried) and keeps 5xx pending for retry', async () => {
    const bad = report(), flaky = report()
    await queue.enqueue(bad); await new Promise((r) => setTimeout(r, 5)); await queue.enqueue(flaky)
    const send = vi.fn(async (p) => {
      if (p.event_id === bad.event_id) throw new ApiError(422, 'validation_error', 'bad')
      throw new ApiError(503, 'http_error', 'unavailable')
    })
    const s = await syncQueue({ sendReport: send })
    expect(s.failed).toBe(1)
    const all = Object.fromEntries((await queue.listAll()).map((x) => [x.event_id, x]))
    expect(all[bad.event_id].status).toBe('failed')
    expect(all[flaky.event_id].status).toBe('pending')
    expect(all[flaky.event_id].attempts).toBe(1)
  })

  it('does not run two syncs at once (no double send)', async () => {
    await queue.enqueue(report())
    let calls = 0
    const slow = async () => { calls++; await new Promise((r) => setTimeout(r, 30)); return { status: 'accepted' } }
    await Promise.all([syncQueue({ sendReport: slow }), syncQueue({ sendReport: slow })])
    expect(calls).toBe(1)
  })

  it('backs off exponentially up to 60 s', () => {
    expect([0, 1, 2, 3, 10].map(backoffMs)).toEqual([5000, 10000, 20000, 40000, 60000])
  })
})
