// Thin fetch wrapper. All secrets (Google key, AWS credentials) live on the server; this file holds none.
const BASE = (import.meta.env?.VITE_API_BASE_URL || 'http://localhost:8080').replace(/\/$/, '')

export class NetworkError extends Error {
  constructor(message = 'Network unreachable') { super(message); this.name = 'NetworkError' }
}
export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message); this.name = 'ApiError'; this.status = status; this.code = code; this.details = details
  }
  get retryable() { return this.status >= 500 || this.status === 429 || this.status === 408 }
}

let gate = () => true
/** The UI can veto all traffic (used by "simulate signal drop"). */
export function setNetworkGate(fn) { gate = fn }

export async function request(path, { method = 'GET', body, token, signal, timeoutMs = 28000 } = {}) {
  if (!gate()) throw new NetworkError('Signal drop (simulated or offline)')
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  signal?.addEventListener?.('abort', () => ctrl.abort())
  let res
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { 'X-Trip-Token': token } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    })
  } catch (e) {
    throw new NetworkError(e?.name === 'AbortError' ? 'Request timed out' : 'Could not reach FogLine API')
  } finally {
    clearTimeout(timer)
  }
  let data = null
  try { data = await res.json() } catch { /* empty body */ }
  if (!res.ok) {
    const err = data?.error || {}
    throw new ApiError(res.status, err.code || 'http_error', err.message || `HTTP ${res.status}`, err.details)
  }
  return data
}

const qs = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v != null)).toString()

export const api = {
  health: () => request('/health'),
  weather: (lat, lon, mode, segment_id) => request(`/api/weather?${qs({ latitude: lat, longitude: lon, mode, segment_id })}`),
  stops: (lat, lon, mode) => request(`/api/stops?${qs({ latitude: lat, longitude: lon, mode })}`),
  assist: (body, token) => request('/api/assist', { method: 'POST', body, token }),
  report: (body) => request('/api/report', { method: 'POST', body }),
  startTrip: (body) => request('/api/trips', { method: 'POST', body }),
  getTrip: (id, token) => request(`/api/trips/${encodeURIComponent(id)}`, { token }),
  endTrip: (id, token) => request(`/api/trips/${encodeURIComponent(id)}/end`, { method: 'POST', token }),
  heartbeat: (body, token) => request('/api/heartbeat', { method: 'POST', body, token }),
  deadmanTest: (trip_id, token, run_now = true) => request('/api/deadman-test', { method: 'POST', body: { trip_id, run_now }, token }),
}
