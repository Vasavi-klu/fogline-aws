export function haversineM(lat1, lon1, lat2, lon2) {
  const R = 6371000, rad = (d) => (d * Math.PI) / 180
  const dp = rad(lat2 - lat1), dl = rad(lon2 - lon1)
  const a = Math.sin(dp / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dl / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(a))
}

export const validCoords = (lat, lon) =>
  Number.isFinite(lat) && Number.isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180

// NH-16 demonstration waypoints (approximate; mirrors backend/app/segments.py)
export const SEGMENTS = [
  { segment_id: 'NH16-VSKP', name: 'Visakhapatnam', latitude: 17.6868, longitude: 83.2185, km_marker: 0 },
  { segment_id: 'NH16-ANK', name: 'Anakapalle', latitude: 17.6913, longitude: 83.0037, km_marker: 42 },
  { segment_id: 'NH16-TUNI', name: 'Tuni', latitude: 17.359, longitude: 82.548, km_marker: 112 },
  { segment_id: 'NH16-RJY', name: 'Rajahmundry', latitude: 17.0005, longitude: 81.804, km_marker: 190 },
  { segment_id: 'NH16-ELR', name: 'Eluru', latitude: 16.7107, longitude: 81.0952, km_marker: 265 },
  { segment_id: 'NH16-VJA', name: 'Vijayawada', latitude: 16.5062, longitude: 80.648, km_marker: 330 },
  { segment_id: 'NH16-GNT', name: 'Guntur', latitude: 16.3067, longitude: 80.4365, km_marker: 362 },
  { segment_id: 'NH16-ONG', name: 'Ongole', latitude: 15.5057, longitude: 80.0499, km_marker: 480 },
  { segment_id: 'NH16-NLR', name: 'Nellore', latitude: 14.4426, longitude: 79.9865, km_marker: 600 },
]
export const KM_MAX = SEGMENTS[SEGMENTS.length - 1].km_marker

/** Interpolated points along the route, roughly every stepKm, each carrying its km marker. */
export function buildRoute(stepKm = 3) {
  const pts = []
  for (let i = 0; i < SEGMENTS.length - 1; i++) {
    const a = SEGMENTS[i], b = SEGMENTS[i + 1]
    const n = Math.max(1, Math.round((b.km_marker - a.km_marker) / stepKm))
    for (let k = 0; k < n; k++) {
      const f = k / n
      pts.push({
        latitude: a.latitude + (b.latitude - a.latitude) * f,
        longitude: a.longitude + (b.longitude - a.longitude) * f,
        km: a.km_marker + (b.km_marker - a.km_marker) * f,
      })
    }
  }
  const last = SEGMENTS[SEGMENTS.length - 1]
  pts.push({ latitude: last.latitude, longitude: last.longitude, km: last.km_marker })
  return pts
}
export const ROUTE = buildRoute()

export function nearestSegment(lat, lon, radiusM = 40000) {
  let best = null, bd = Infinity
  for (const s of SEGMENTS) {
    const d = haversineM(lat, lon, s.latitude, s.longitude)
    if (d < bd) { best = s; bd = d }
  }
  return bd <= radiusM ? { segment: best, distance_m: bd } : { segment: null, distance_m: bd }
}

/** Project a coordinate onto the route; returns approximate km marker and distance from the road line. */
export function projectToKm(lat, lon) {
  let best = null, bd = Infinity
  for (const p of ROUTE) {
    const d = haversineM(lat, lon, p.latitude, p.longitude)
    if (d < bd) { best = p; bd = d }
  }
  return { km: best ? best.km : 0, off_route_m: bd }
}

export function routeIndexNear(segmentId) {
  const s = SEGMENTS.find((x) => x.segment_id === segmentId) || SEGMENTS[6]
  let bi = 0, bd = Infinity
  ROUTE.forEach((p, i) => {
    const d = haversineM(s.latitude, s.longitude, p.latitude, p.longitude)
    if (d < bd) { bd = d; bi = i }
  })
  return bi
}
