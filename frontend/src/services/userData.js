// Per-user data kept in this browser's localStorage. The backend has no "list my journeys / contacts / alerts"
// endpoints, so the UI shows what THIS DEVICE recorded and labels it that way. No tokens or passwords are stored here.
const PREFIX = 'fogline.user.'

function read(userId, key, fallback) {
  try { const v = JSON.parse(localStorage.getItem(`${PREFIX}${userId}.${key}`)); return v ?? fallback } catch { return fallback }
}
function write(userId, key, value) {
  try { localStorage.setItem(`${PREFIX}${userId}.${key}`, JSON.stringify(value)) } catch { /* storage full or blocked */ }
}

export const DEFAULT_PREFS = {
  defaultDataMode: 'demo',      // 'demo' (simulated) | 'live'
  defaultLocationSource: 'sim', // 'gps' | 'manual' | 'sim'
  readAnswersAloud: false,
  prefillFamilyConsent: false,  // pre-tick (never auto-accept) the consent boxes on the new-journey form
  prefillMonitoringConsent: false,
}
export const getPrefs = (u) => ({ ...DEFAULT_PREFS, ...read(u, 'prefs', {}) })
export const setPrefs = (u, patch) => { const next = { ...getPrefs(u), ...patch }; write(u, 'prefs', next); return next }

// ---- trusted contacts ----
export const getContacts = (u) => read(u, 'contacts', [])
export function saveContact(u, c) {
  const all = getContacts(u)
  const id = c.id || crypto.randomUUID()
  const rec = { subscription: null, ...all.find((x) => x.id === id), ...c, id, email: c.email.trim().toLowerCase(), name: c.name.trim() }
  const next = all.some((x) => x.id === id) ? all.map((x) => (x.id === id ? rec : x)) : [...all, rec]
  write(u, 'contacts', next)
  return rec
}
export const removeContact = (u, id) => write(u, 'contacts', getContacts(u).filter((c) => c.id !== id))
export function noteSubscription(u, email, status) {
  const all = getContacts(u)
  write(u, 'contacts', all.map((c) => (c.email === email.trim().toLowerCase() ? { ...c, subscription: { status, requestedAt: new Date().toISOString() } } : c)))
}

// ---- journeys started from this device ----
export const getJourneys = (u) => read(u, 'journeys', []).sort((a, b) => b.started_at.localeCompare(a.started_at))
export function addJourney(u, j) { write(u, 'journeys', [j, ...read(u, 'journeys', []).filter((x) => x.id !== j.id)].slice(0, 100)); return j }
export function updateJourney(u, id, patchOrFn) {
  const all = read(u, 'journeys', [])
  write(u, 'journeys', all.map((j) => (j.id === id ? { ...j, ...(typeof patchOrFn === 'function' ? patchOrFn(j) : patchOrFn) } : j)))
}
export const getJourney = (u, id) => read(u, 'journeys', []).find((j) => j.id === id) || null

// ---- alert history (what the server reported to this device) ----
export const getAlerts = (u) => read(u, 'alerts', [])
export function addAlert(u, a) {
  const all = read(u, 'alerts', [])
  if (a.key && all.some((x) => x.key === a.key)) return false // already logged
  write(u, 'alerts', [{ ...a, at: a.at || new Date().toISOString() }, ...all].slice(0, 200))
  return true
}

export function clearUserData(u) {
  ['prefs', 'contacts', 'journeys', 'alerts'].forEach((k) => { try { localStorage.removeItem(`${PREFIX}${u}.${k}`) } catch { /* ignore */ } })
}
