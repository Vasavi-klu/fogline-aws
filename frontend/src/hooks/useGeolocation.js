import { useCallback, useEffect, useRef, useState } from 'react'
import { ROUTE, SEGMENTS, routeIndexNear, validCoords } from '../utils/geo.js'

/** Position sources: 'gps' (browser Geolocation), 'manual' (pick a segment), 'sim' (NH-16 simulation). */
export function useGeolocation(initialSource = 'sim') {
  const [source, setSource] = useState(initialSource)
  const [gps, setGps] = useState(null)
  const [gpsError, setGpsError] = useState(null)
  const [manualId, setManualId] = useState('NH16-GNT')
  const [simIdx, setSimIdx] = useState(() => routeIndexNear('NH16-GNT'))
  const [simRunning, setSimRunning] = useState(false)
  const watchId = useRef(null)

  useEffect(() => {
    if (source !== 'gps') {
      if (watchId.current != null) navigator.geolocation?.clearWatch(watchId.current)
      watchId.current = null
      return
    }
    if (!navigator.geolocation) { setGpsError('This browser has no Geolocation API. Use manual or simulation.'); return }
    setGpsError(null)
    watchId.current = navigator.geolocation.watchPosition(
      (p) => setGps({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy_m: p.coords.accuracy,
        timestamp: new Date(p.timestamp).toISOString() }),
      (e) => setGpsError(e.code === 1 ? 'Location permission denied. Use manual or simulation.' : 'Could not get a GPS fix.'),
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 })
    return () => { if (watchId.current != null) navigator.geolocation.clearWatch(watchId.current) }
  }, [source])

  useEffect(() => {
    if (!(source === 'sim' && simRunning)) return
    const t = setInterval(() => setSimIdx((i) => (i + 1) % ROUTE.length), 3000)
    return () => clearInterval(t)
  }, [source, simRunning])

  let position = null
  if (source === 'gps' && gps && validCoords(gps.latitude, gps.longitude)) position = { ...gps, source: 'gps' }
  if (source === 'manual') {
    const s = SEGMENTS.find((x) => x.segment_id === manualId) || SEGMENTS[0]
    position = { latitude: s.latitude, longitude: s.longitude, accuracy_m: null, timestamp: null, source: 'manual' }
  }
  if (source === 'sim') {
    const p = ROUTE[simIdx]
    position = { latitude: p.latitude, longitude: p.longitude, accuracy_m: 5, timestamp: null, source: 'sim' }
  }
  const stepSim = useCallback((d) => setSimIdx((i) => Math.min(ROUTE.length - 1, Math.max(0, i + d))), [])
  return { position, source, setSource, gpsError, manualId, setManualId, simRunning, setSimRunning, stepSim }
}
