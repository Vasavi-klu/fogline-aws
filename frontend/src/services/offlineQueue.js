// IndexedDB-backed offline report queue. Each report keeps the UUID event_id it was created with,
// so retries after reconnect are idempotent on the server (conditional write on report_id).
const DB_NAME = 'fogline'
const STORE = 'reports'
const VERSION = 1

let dbPromise = null
export function resetDbHandle() { dbPromise = null }

function openDb() {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) {
        const s = db.createObjectStore(STORE, { keyPath: 'event_id' })
        s.createIndex('status', 'status')
        s.createIndex('created_at', 'created_at')
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => { dbPromise = null; reject(req.error) }
  })
  return dbPromise
}

function tx(mode, fn) {
  return openDb().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode)
    const store = t.objectStore(STORE)
    let out
    Promise.resolve(fn(store)).then((v) => { out = v }).catch(reject)
    t.oncomplete = () => resolve(out)
    t.onerror = () => reject(t.error)
    t.onabort = () => reject(t.error)
  }))
}
const wrap = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error) })

/** Add a report. `payload` is the exact JSON body for POST /api/report (must contain event_id). */
export async function enqueue(payload) {
  if (!payload?.event_id) throw new Error('event_id required')
  const rec = { event_id: payload.event_id, payload, status: 'pending', attempts: 0,
    created_at: new Date().toISOString(), last_error: null, server: null }
  // check first: a failed add() would abort the whole IndexedDB transaction
  await tx('readwrite', async (s) => {
    const existing = await wrap(s.get(rec.event_id))
    if (!existing) await wrap(s.add(rec)) // same event id queued twice: keep the first
  })
  return rec
}
export const listAll = () => tx('readonly', (s) => wrap(s.getAll())).then((r) => r.sort((a, b) => a.created_at.localeCompare(b.created_at)))
export const listPending = () => listAll().then((r) => r.filter((x) => x.status === 'pending'))
export async function update(event_id, patch) {
  return tx('readwrite', async (s) => {
    const cur = await wrap(s.get(event_id))
    if (!cur) return null
    const next = { ...cur, ...patch }
    await wrap(s.put(next))
    return next
  })
}
export const remove = (event_id) => tx('readwrite', (s) => wrap(s.delete(event_id)))
export const clearAll = () => tx('readwrite', (s) => wrap(s.clear()))
export async function clearFinished() {
  const all = await listAll()
  await Promise.all(all.filter((r) => r.status !== 'pending').map((r) => remove(r.event_id)))
}
