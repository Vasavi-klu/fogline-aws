export const SEVERITY = {
  clear:      { label: 'Clear',      color: '#6ea8e6', text: 'text-fog-clear' },
  shallow:    { label: 'Shallow fog', color: '#d8d27a', text: 'text-fog-shallow' },
  moderate:   { label: 'Moderate fog', color: '#f2b441', text: 'text-fog-moderate' },
  dense:      { label: 'Dense fog',  color: '#ee7b3e', text: 'text-fog-dense' },
  very_dense: { label: 'Very dense fog', color: '#e5484d', text: 'text-fog-very' },
  unknown:    { label: 'Unknown',    color: '#7c8aa5', text: 'text-fog-unknown' },
}
export const severityOf = (s) => SEVERITY[s] || SEVERITY.unknown

export const VERIFICATION = {
  traveler_confirmed:   { label: 'Traveler-confirmed', tone: 'good', hint: 'A fresh traveler report (under 60 min) says open.' },
  provider_open:        { label: 'Provider says open', tone: 'ok',   hint: 'Opening hours say open now. Not independently confirmed.' },
  provider_operational: { label: 'Provider: operational', tone: 'ok', hint: 'Listed as operating, but no current hours.' },
  unknown:              { label: 'Unknown', tone: 'mute', hint: 'No usable evidence.' },
  stale:                { label: 'Stale', tone: 'warn', hint: 'Only old reports exist; they were rejected.' },
  closed:               { label: 'Closed', tone: 'bad', hint: 'Provider or a fresh report says closed.' },
}
export const verificationOf = (v) => VERIFICATION[v] || VERIFICATION.unknown

export function formatDistance(m) {
  if (m == null) return '-'
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`
}

export function formatTime(iso, opts = {}) {
  if (!iso) return '-'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '-'
  return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: opts.seconds ? '2-digit' : undefined })
}

export function ageText(iso, now = Date.now()) {
  if (!iso) return 'no timestamp'
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return 'no timestamp'
  const s = Math.max(0, Math.round((now - t) / 1000))
  if (s < 60) return `${s}s ago`
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  return `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min ago`
}

export function newEventId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
  // RFC4122 v4 fallback for older browsers
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
  })
}

export function isoMinutesAgo(min, now = Date.now()) {
  return new Date(now - min * 60000).toISOString().replace(/\.\d{3}Z$/, 'Z')
}
