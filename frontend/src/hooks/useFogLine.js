import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, NetworkError, ApiError } from '../services/api.js'
import { useNetwork } from './useNetwork.js'
import { useGeolocation } from './useGeolocation.js'
import { useOfflineQueue } from './useOfflineQueue.js'
import { useTrip } from './useTrip.js'
import { useSpeech } from './useSpeech.js'
import { haversineM, nearestSegment } from '../utils/geo.js'
import { isoMinutesAgo, newEventId } from '../utils/format.js'
import * as userData from '../services/userData.js'

const REFRESH_MOVE_M = 1500
const REFRESH_MS = 5 * 60 * 1000

/** Single app-level hook that wires network, position, data fetching, co-pilot, offline queue and trip. */
export function useFogLine({ userId = 'anonymous', prefs = userData.DEFAULT_PREFS } = {}) {
  const [demo, setDemo] = useState(prefs.defaultDataMode !== 'live') // Demo = explicit SIMULATED data. Live = real providers only.
  const mode = demo ? 'simulated' : 'auto'
  const queueRef = useRef(null)
  const net = useNetwork(() => queueRef.current?.sync())
  const geo = useGeolocation(prefs.defaultLocationSource || 'sim')
  const q = useOfflineQueue(net.online)
  queueRef.current = q

  const pos = geo.position
  const nearest = pos ? nearestSegment(pos.latitude, pos.longitude) : { segment: null }
  const segment = nearest.segment

  const [weather, setWeather] = useState({ data: null, error: null, loading: false })
  const [stops, setStops] = useState({ data: null, error: null, loading: false })
  const [scan, setScan] = useState({}) // segment_id -> weather result
  const lastFetch = useRef({ lat: null, lon: null, at: 0, mode: null })

  const refresh = useCallback(async (force = false) => {
    if (!pos) return
    const lf = lastFetch.current
    const moved = lf.lat == null ? Infinity : haversineM(lf.lat, lf.lon, pos.latitude, pos.longitude)
    if (!force && moved < REFRESH_MOVE_M && Date.now() - lf.at < REFRESH_MS && lf.mode === mode) return
    lastFetch.current = { lat: pos.latitude, lon: pos.longitude, at: Date.now(), mode }
    setWeather((w) => ({ ...w, loading: true })); setStops((s) => ({ ...s, loading: true }))
    const [w, s] = await Promise.allSettled([
      api.weather(pos.latitude, pos.longitude, mode, segment?.segment_id),
      api.stops(pos.latitude, pos.longitude, mode),
    ])
    setWeather({ data: w.status === 'fulfilled' ? w.value : null, loading: false,
      error: w.status === 'rejected' ? w.reason.message : null })
    setStops({ data: s.status === 'fulfilled' ? s.value : null, loading: false,
      error: s.status === 'rejected' ? s.reason.message : null })
  }, [pos, mode, segment])

  useEffect(() => { if (net.online) refresh(false) }, [pos?.latitude, pos?.longitude, mode, net.online]) // eslint-disable-line

  const scanCorridor = useCallback(async (segments) => {
    const out = {}
    await Promise.allSettled(segments.map(async (s) => {
      try { out[s.segment_id] = await api.weather(s.latitude, s.longitude, mode, s.segment_id) } catch { /* leave unsampled */ }
    }))
    setScan(out)
  }, [mode])

  const visibility = weather.data
  const fogRisk = visibility?.available
    ? (['moderate', 'dense', 'very_dense'].includes(visibility.severity) ? 'high' : visibility.severity === 'shallow' ? 'elevated' : 'low')
    : 'unknown'

  const tripHook = useTrip({ position: pos, segmentId: segment?.segment_id, fogRisk, online: net.online })

  // ----- journeys, contacts and alert history (device-local, see services/userData.js) ------------------
  const [dataVersion, setDataVersion] = useState(0)
  const bump = useCallback(() => setDataVersion((v) => v + 1), [])
  const journeys = useMemo(() => userData.getJourneys(userId), [userId, dataVersion])   // eslint-disable-line react-hooks/exhaustive-deps
  const contacts = useMemo(() => userData.getContacts(userId), [userId, dataVersion])   // eslint-disable-line react-hooks/exhaustive-deps
  const alertLog = useMemo(() => userData.getAlerts(userId), [userId, dataVersion])     // eslint-disable-line react-hooks/exhaustive-deps

  const startJourney = useCallback(async (form) => {
    const res = await tripHook.start(form)
    if (!res) return null
    const t = res.trip
    userData.addJourney(userId, { id: t.trip_id, started_at: t.started_at, ended_at: null, mode: form.mode,
      traveler_name: form.traveler_name, contact_name: form.contact_name, contact_email_masked: t.contact?.email_masked,
      start_segment: segment?.name || null, consent_family_alerts: form.consent_family_alerts,
      consent_location_monitoring: form.consent_location_monitoring, subscription: res.subscription, events: [] })
    if (form.consent_family_alerts) userData.noteSubscription(userId, form.contact_email, res.subscription)
    bump()
    return t.trip_id
  }, [tripHook, userId, segment, bump])

  const endJourney = useCallback(async () => {
    const id = await tripHook.end()
    if (id) { userData.updateJourney(userId, id, { ended_at: new Date().toISOString() }); bump() }
    return id
  }, [tripHook, userId, bump])

  // log alert state that the SERVER reports (sent_at is the dedupe key)
  const serverAlerts = tripHook.trip?.alerts
  useEffect(() => {
    if (!serverAlerts || !tripHook.session) return
    let changed = false
    for (const kind of ['family_delay', 'deadman']) {
      const a = serverAlerts[kind]
      if (a?.sent_at) changed = userData.addAlert(userId, { key: `${tripHook.session.trip_id}:${kind}:${a.sent_at}`, trip_id: tripHook.session.trip_id,
        kind, status: a.status, at: a.sent_at, source: 'server' }) || changed
    }
    if (changed) bump()
  }, [serverAlerts, tripHook.session, userId, bump])

  // ----- co-pilot --------------------------------------------------------
  const [assist, setAssist] = useState({ loading: false, result: null, error: null, history: [] })
  const [allowAlert, setAllowAlert] = useState(true)
  const [useAgent, setUseAgent] = useState(true)
  const speech = useSpeech((text) => ask(text))  // eslint-disable-line no-use-before-define
  const [speakAnswers, setSpeakAnswers] = useState(!!prefs.readAnswersAloud)

  const ask = useCallback(async (text, opts = {}) => {
    if (!text?.trim() || !pos) return
    setAssist((a) => ({ ...a, loading: true, error: null }))
    const eventId = opts.eventId || newEventId()
    try {
      const sess = tripHook.session
      const res = await api.assist({
        event_id: eventId, text: text.trim(), latitude: pos.latitude, longitude: pos.longitude,
        accuracy_m: pos.accuracy_m ?? undefined, position_timestamp: pos.timestamp || undefined,
        segment_id: segment?.segment_id, trip_id: sess?.trip_id, allow_family_alert: !!(sess && allowAlert),
        data_mode: mode, use_agent: useAgent,
      }, sess?.token)
      setAssist((a) => ({ loading: false, error: null, result: res,
        history: [{ text: text.trim(), at: new Date().toISOString(), id: eventId }, ...a.history].slice(0, 6) }))
      if (speakAnswers) speech.speak(res.message)
      if (sess) {
        userData.updateJourney(userId, sess.trip_id, (j) => ({ events: [{ at: new Date().toISOString(), text: text.trim().slice(0, 160),
          orchestrator: res.orchestrator, alert: res.family_alert?.status || null, tools: (res.trace || []).map((t) => t.tool) }, ...(j.events || [])].slice(0, 30) }))
        if (res.family_alert) userData.addAlert(userId, { key: `assist:${eventId}`, trip_id: sess.trip_id, kind: 'family_delay',
          status: res.family_alert.status, reason: res.family_alert.reason || null, source: 'assist', mode: demo ? 'simulated' : 'live' })
        bump()
      }
      tripHook.poll()
    } catch (e) {
      const msg = e instanceof NetworkError
        ? 'No connection. The co-pilot needs the network. You can still queue a fog report below; it will sync when signal returns.'
        : e instanceof ApiError ? `${e.message}${e.details ? ': ' + e.details.map((d) => d.field).join(', ') : ''}` : e.message
      setAssist((a) => ({ ...a, loading: false, error: msg }))
    }
  }, [pos, segment, tripHook, allowAlert, mode, useAgent, speakAnswers, speech, userId, demo, bump])

  // ----- reports (online -> send, offline -> IndexedDB queue) -------------
  const [reportNote, setReportNote] = useState(null)
  const submitReport = useCallback(async (partial, { forceQueue = false } = {}) => {
    const payload = { event_id: newEventId(), report_type: 'fog', reported_at: isoMinutesAgo(0), source: 'traveler_app',
      mode: demo ? 'simulated' : 'live', latitude: pos?.latitude, longitude: pos?.longitude,
      segment_id: segment?.segment_id || 'NH16-GNT', ...partial }
    if (!forceQueue && net.online) {
      try {
        const r = await api.report(payload)
        setReportNote({ kind: 'sent', text: r.status === 'rejected' ? `Server rejected it: ${r.rejection_reason}` : 'Report saved.' })
        return
      } catch (e) {
        if (!(e instanceof NetworkError)) { setReportNote({ kind: 'error', text: e.message }); return }
      }
    }
    await q.enqueue(payload)
    setReportNote({ kind: 'queued', text: 'No signal: report saved on this device and will sync automatically.' })
    if (net.online) q.sync()
  }, [demo, pos, segment, net.online, q])

  return { demo, setDemo, mode, net, geo, pos, segment, weather, stops, scan, scanCorridor, refresh, fogRisk,
    trip: tripHook, assist, ask, allowAlert, setAllowAlert, useAgent, setUseAgent, speech, speakAnswers, setSpeakAnswers,
    queue: q, submitReport, reportNote, journeys, contacts, alertLog, startJourney, endJourney, refreshUserData: bump, userId }
}
