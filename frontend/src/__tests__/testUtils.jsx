import { vi } from 'vitest'
import { act, render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from '../App.jsx'
import { createDemoProvider } from '../services/auth/demoProvider.js'
import * as queue from '../services/offlineQueue.js'

export const sim = (mode = 'simulated') => ({ source: 'FogLine demo simulator', mode, fetched_at: '2026-12-19T10:00:00Z', last_updated: '2026-12-19T10:00:00Z', limitations: ['SIMULATED demonstration data.'], confidence: 'low' })
export const WEATHER = { segment_id: 'NH16-GNT', segment_name: 'Guntur', available: true, visibility_m: 120, severity: 'dense', conditions: 'Fog (simulated)', temperature_c: 9, relative_humidity_pct: 98, dew_point_c: 8.8, fog_reported_by_model: true, hourly_visibility: [], meta: sim() }
export const STOPS = { available: true, meta: sim(), recommendations: ['sim-bp-001'], freshness_threshold_minutes: 60, stops: [
  { stop_id: 'sim-bp-001', name: 'Highway Petrol Pump (Demo)', category: 'petrol_pump', latitude: 16.33, longitude: 80.45, distance_m: 2500, verification: 'traveler_confirmed', verification_reasons: ['Fresh report'], accepted_reports: [], rejected_reports: [], business_status: 'OPERATIONAL', open_now: true, meta: { ...sim(), confidence: 'high' } },
  { stop_id: 'sim-lodge-003', name: 'Venkateswara Lodge (Demo)', category: 'shelter', latitude: 16.35, longitude: 80.4, distance_m: 6000, verification: 'stale', verification_reasons: [], accepted_reports: [], rejected_reports: [{ report_id: 'r2', rejection_reason: 'stale_report_age_95min_exceeds_60min', reported_at: '2026-12-19T08:25:00Z' }], meta: sim() }] }
export const TRIP_VIEW = { trip_id: 'trip-1', traveler_name: 'Asha', trip_status: 'active', deadman_status: 'monitoring', last_heartbeat: new Date().toISOString(), last_position_at: new Date().toISOString(),
  started_at: '2026-12-19T10:00:00Z', mode: 'simulated', consent_family_alerts: true, consent_location_monitoring: true, contact: { name: 'Mom', email_masked: 'm***@example.com' }, alerts: { family_delay: null, deadman: null } }

/** Route-aware fetch mock. Keys are "METHOD /exact/path". Returns the recorded calls array. */
export function mockApi(over = {}) {
  const calls = []
  const table = {
    'GET /api/weather': () => WEATHER,
    'GET /api/stops': () => STOPS,
    'POST /api/trips': () => ({ trip: TRIP_VIEW, trip_token: 'tok-secret', contact_subscription: 'pending_confirmation', heartbeat_interval_s: 30, heartbeat_expiry_s: 120 }),
    'GET /api/trips/trip-1': () => TRIP_VIEW,
    'POST /api/heartbeat': () => ({ trip_id: 'trip-1', received_at: new Date().toISOString(), deadman_status: 'monitoring' }),
    'POST /api/trips/trip-1/end': () => ({ trip_status: 'ended' }),
    'GET /health': () => ({ status: 'ok', env: 'dev', time: 't', capabilities: { places_configured: false, sns_configured: true, agent_enabled: true, bedrock_model_id: 'm' } }),
    ...over,
  }
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init = {}) => {
    const path = new URL(String(url)).pathname, m = init.method || 'GET'
    const body = init.body ? JSON.parse(init.body) : null
    calls.push({ path, m, body, url: String(url), headers: init.headers || {} })
    const h = table[`${m} ${path}`]
    if (!h) return new Response(JSON.stringify({ error: { code: 'not_found', message: 'no mock' } }), { status: 404 })
    const r = h({ body, url: String(url) })
    return r instanceof Response ? r : new Response(JSON.stringify(r), { status: 200 })
  })
  return calls
}

export const fastProvider = () => createDemoProvider({ iterations: 1000 })

export async function resetBrowserState() {
  localStorage.clear(); sessionStorage.clear(); await queue.clearAll()
}

/** Render the whole app at a route, optionally already signed in with a demo account. */
export async function renderApp(path = '/', { signedIn = true, provider = fastProvider() } = {}) {
  if (signedIn) await provider.signUp({ name: 'Asha Rao', email: 'asha@example.com', password: 'correct horse' })
  let utils
  await act(async () => {
    utils = render(<MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><App provider={provider} /></MemoryRouter>)
  })
  return { provider, ...utils }
}
