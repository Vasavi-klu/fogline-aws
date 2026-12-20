import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import App from '../App.jsx'

const sim = (mode = 'simulated') => ({ source: 'FogLine demo simulator', mode, fetched_at: '2026-12-19T10:00:00Z', last_updated: '2026-12-19T10:00:00Z', limitations: ['SIMULATED demonstration data.'], confidence: 'low' })
const WEATHER = { segment_id: 'NH16-GNT', segment_name: 'Guntur', available: true, visibility_m: 120, severity: 'dense', conditions: 'Fog (simulated)', temperature_c: 9, relative_humidity_pct: 98, dew_point_c: 8.8, fog_reported_by_model: true, hourly_visibility: [], meta: sim() }
const STOPS = { available: true, meta: sim(), recommendations: ['sim-bp-001'], freshness_threshold_minutes: 60, stops: [
  { stop_id: 'sim-bp-001', name: 'Highway Petrol Pump (Demo)', category: 'petrol_pump', latitude: 16.33, longitude: 80.45, distance_m: 2500, verification: 'traveler_confirmed', verification_reasons: ['Fresh report'], accepted_reports: [], rejected_reports: [], business_status: 'OPERATIONAL', open_now: true, meta: { ...sim(), confidence: 'high' } },
  { stop_id: 'sim-lodge-003', name: 'Venkateswara Lodge (Demo)', category: 'shelter', latitude: 16.35, longitude: 80.4, distance_m: 6000, verification: 'stale', verification_reasons: [], accepted_reports: [], rejected_reports: [{ report_id: 'r2', rejection_reason: 'stale_report_age_95min_exceeds_60min', reported_at: '2026-12-19T08:25:00Z' }], meta: sim() }] }

function mockFetch(handlers = {}) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    const u = String(url)
    const key = Object.keys(handlers).find((k) => u.includes(k))
    if (key) return new Response(JSON.stringify(handlers[key](init)), { status: 200 })
    if (u.includes('/api/weather')) return new Response(JSON.stringify(WEATHER))
    if (u.includes('/api/stops')) return new Response(JSON.stringify(STOPS))
    return new Response(JSON.stringify({ error: { code: 'not_found', message: 'x' } }), { status: 404 })
  })
}
afterEach(() => vi.restoreAllMocks())

describe('App', () => {
  it('loads simulated visibility and verified/stale stops in demo mode', async () => {
    const f = mockFetch()
    render(<App />)
    expect(await screen.findByTestId('vis-value')).toHaveTextContent('120')
    expect(await screen.findByText('Highway Petrol Pump (Demo)')).toBeInTheDocument()
    expect(screen.getByText('Traveler-confirmed')).toBeInTheDocument()
    expect(screen.getByText(/Demo mode: fog, stops and reports are SIMULATED/)).toBeInTheDocument()
    expect(f.mock.calls.some(([u]) => String(u).includes('mode=simulated'))).toBe(true)
  })

  it('simulated signal drop queues a report in IndexedDB and reconnect syncs it', async () => {
    const posted = []
    mockFetch({ '/api/report': (init) => { const b = JSON.parse(init.body); posted.push(b); return { report_id: b.event_id, status: 'accepted', duplicate: false } } })
    render(<App />)
    await screen.findByTestId('vis-value')
    fireEvent.click(screen.getAllByRole('button', { name: /Simulate signal drop/ })[0])
    expect(await screen.findByText(/Signal drop \(simulated\)/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '80 m' }))
    await waitFor(() => expect(screen.getByTestId('pending-count')).toHaveTextContent('1'))
    expect(posted).toHaveLength(0)                       // nothing left the device while offline
    fireEvent.click(screen.getAllByRole('button', { name: /Simulate reconnect/ })[0])
    await waitFor(() => expect(posted).toHaveLength(1), { timeout: 4000 })
    await waitFor(() => expect(screen.getByTestId('pending-count')).toHaveTextContent('0'))
    expect(posted[0].visibility_m).toBe(80)
  })

  it('switching to Live data requests mode=auto and shows an explicit unavailable state', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const u = String(url)
      if (u.includes('/api/weather')) return new Response(JSON.stringify({ ...WEATHER, available: false, visibility_m: null, severity: 'unknown', meta: { ...sim('unavailable'), error: 'ConnectError' } }))
      if (u.includes('/api/stops')) return new Response(JSON.stringify({ available: false, stops: [], recommendations: [], meta: { ...sim('unavailable'), error: 'GOOGLE_PLACES_API_KEY is not configured on the server.' } }))
      return new Response('{}', { status: 404 })
    })
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Live data' }))
    expect(await screen.findByText(/No stop data available/)).toBeInTheDocument()
    expect(screen.getByText(/GOOGLE_PLACES_API_KEY/)).toBeInTheDocument()
    expect(screen.getByTestId('vis-value')).toHaveTextContent('--')
  })

  it('asking the co-pilot shows the message and the backend trace', async () => {
    mockFetch({ '/api/assist': () => ({ event_id: 'e', message: 'Dense fog near Guntur.', orchestrator: 'deterministic_pipeline', orchestrator_note: 'Strands/Bedrock unavailable (AccessDenied); ran the same tools in a fixed pipeline.',
      model_id: null, family_alert: null, disclaimer: 'Verification levels are computed by FogLine code.', started_at: '2026-12-19T10:00:00Z', finished_at: '2026-12-19T10:00:01Z',
      trace: [{ step: 1, tool: 'get_visibility', input: { segment_id: 'NH16-GNT' }, status: 'ok', started_at: '2026-12-19T10:00:00Z', duration_ms: 4, output_summary: '120 m, dense', decisions: [], error: null }] }) })
    render(<App />)
    await screen.findByTestId('vis-value')
    fireEvent.click(screen.getByRole('button', { name: 'Send to co-pilot' }))
    expect(await screen.findByTestId('agent-message')).toHaveTextContent('Dense fog near Guntur.')
    expect(screen.getByText('Fixed tool pipeline (no LLM)')).toBeInTheDocument()
    expect(screen.getByText('get_visibility')).toBeInTheDocument()
  })

  it('shows the architecture page', async () => {
    mockFetch({ '/health': () => ({ status: 'ok', env: 'dev', time: 't', capabilities: { places_configured: false, sns_configured: true, agent_enabled: true, bedrock_model_id: 'm' } }) })
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Architecture' }))
    expect(await screen.findByText(/How FogLine works/)).toBeInTheDocument()
    expect(await screen.findByText('ok (dev)')).toBeInTheDocument()
  })
})
