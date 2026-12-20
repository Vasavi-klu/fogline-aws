import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError } from '../services/api.js'

const KEY = 'fogline.trip'

function load() {
  try { return JSON.parse(sessionStorage.getItem(KEY) || 'null') } catch { return null }
}

/** Trip + dead-man heartbeat. The trip token lives in sessionStorage only (cleared when the tab closes). */
export function useTrip({ position, segmentId, fogRisk, online }) {
  const [session, setSession] = useState(load)        // { trip_id, token, heartbeat_interval_s, heartbeat_expiry_s, mode }
  const [trip, setTrip] = useState(null)              // server view
  const [error, setError] = useState(null)
  const [hb, setHb] = useState({ lastOkAt: null, failures: 0, paused: false })
  const [subscription, setSubscription] = useState(null)
  const posRef = useRef(position); posRef.current = position
  const ctxRef = useRef({}); ctxRef.current = { segmentId, fogRisk }

  const persist = (s) => { setSession(s); try { s ? sessionStorage.setItem(KEY, JSON.stringify(s)) : sessionStorage.removeItem(KEY) } catch { /* ignore */ } }

  const start = useCallback(async (form) => {
    setError(null)
    try {
      const p = posRef.current
      const res = await api.startTrip({ ...form, latitude: p.latitude, longitude: p.longitude, segment_id: ctxRef.current.segmentId })
      setSubscription(res.contact_subscription)
      setTrip(res.trip)
      setHb({ lastOkAt: res.trip.last_heartbeat, failures: 0, paused: false })
      persist({ trip_id: res.trip.trip_id, token: res.trip_token, heartbeat_interval_s: res.heartbeat_interval_s,
        heartbeat_expiry_s: res.heartbeat_expiry_s, mode: form.mode })
      return { trip: res.trip, subscription: res.contact_subscription }
    } catch (e) { setError(e.message); return null }
  }, [])

  const end = useCallback(async () => {
    if (!session) return null
    try { await api.endTrip(session.trip_id, session.token) } catch { /* trip may already be gone */ }
    const id = session.trip_id
    persist(null); setTrip(null); setSubscription(null)
    return id
  }, [session])

  const sendHeartbeat = useCallback(async () => {
    if (!session || hb.paused) return
    const p = posRef.current
    if (!p) return
    try {
      const r = await api.heartbeat({ trip_id: session.trip_id, latitude: p.latitude, longitude: p.longitude,
        accuracy_m: p.accuracy_m ?? undefined, position_timestamp: p.timestamp || new Date().toISOString(),
        fog_risk: ctxRef.current.fogRisk || 'unknown', segment_id: ctxRef.current.segmentId || undefined }, session.token)
      setHb((h) => ({ ...h, lastOkAt: r.received_at, failures: 0 }))
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) { persist(null); setTrip(null); return }
      setHb((h) => ({ ...h, failures: h.failures + 1 }))
    }
  }, [session, hb.paused])

  useEffect(() => {
    if (!session) return
    sendHeartbeat()
    const t = setInterval(sendHeartbeat, (session.heartbeat_interval_s || 30) * 1000)
    return () => clearInterval(t)
  }, [session, sendHeartbeat])

  const poll = useCallback(async () => {
    if (!session) return
    try { setTrip(await api.getTrip(session.trip_id, session.token)) } catch (e) {
      if (e instanceof ApiError && e.status === 401) { persist(null); setTrip(null) }
    }
  }, [session])
  useEffect(() => {
    if (!session) return
    poll()
    const t = setInterval(poll, 8000)
    return () => clearInterval(t)
  }, [session, poll, online])

  const setPaused = (paused) => setHb((h) => ({ ...h, paused }))
  const expireNow = useCallback(async () => {
    if (!session) return null
    try { const r = await api.deadmanTest(session.trip_id, session.token, true); await poll(); return r } catch (e) { setError(e.message); return null }
  }, [session, poll])

  return { session, trip, error, hb, subscription, start, end, setPaused, expireNow, poll }
}
