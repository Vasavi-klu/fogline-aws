import { SEGMENTS, KM_MAX, projectToKm } from '../utils/geo.js'
import { severityOf } from '../utils/format.js'

const W = 1000, H = 150, PAD = 36

const x = (km) => PAD + (km / KM_MAX) * (W - PAD * 2)

/**
 * NH-16 as a single road line with milestone stones. Fog haze is drawn only where we actually have
 * a visibility sample (the traveler's segment, plus any segments from "Scan corridor").
 */
export default function CorridorTape({ position, weather, scan, onSelectSegment, selectedId }) {
  const you = position ? projectToKm(position.latitude, position.longitude) : null
  const samples = { ...(scan || {}) }
  if (weather?.available && weather.segment_id) samples[weather.segment_id] = weather
  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img"
        aria-label="NH-16 corridor from Visakhapatnam to Nellore with fog severity at sampled segments and your position">
        <defs>
          <filter id="haze"><feGaussianBlur stdDeviation="9" /></filter>
        </defs>
        {SEGMENTS.map((s) => {
          const w = samples[s.segment_id]
          if (!w?.available) return null
          const sev = severityOf(w.severity)
          const r = w.severity === 'clear' ? 0 : 46
          return r ? <ellipse key={s.segment_id} cx={x(s.km_marker)} cy={72} rx={r} ry={28} fill={sev.color} opacity="0.38" filter="url(#haze)" className="fog-drift" /> : null
        })}
        <line x1={PAD} x2={W - PAD} y1={72} y2={72} stroke="#3b4a68" strokeWidth="10" strokeLinecap="round" />
        <line x1={PAD} x2={W - PAD} y1={72} y2={72} stroke="#0a1020" strokeWidth="2" strokeDasharray="14 12" />
        {SEGMENTS.map((s) => {
          const w = samples[s.segment_id]
          const sev = w?.available ? severityOf(w.severity) : null
          const sel = selectedId === s.segment_id
          return (
            <g key={s.segment_id} transform={`translate(${x(s.km_marker)} 72)`} onClick={() => onSelectSegment?.(s.segment_id)}
              style={{ cursor: onSelectSegment ? 'pointer' : 'default' }}>
              {/* milestone stone */}
              <path d="M-9 14 v-14 a9 9 0 0 1 18 0 v14 z" fill="#f3f1e6" stroke={sel ? '#f2b441' : '#2a3752'} strokeWidth={sel ? 2.5 : 1.5} transform="translate(0 6)" />
              <path d="M-9 20 v-8 a9 9 0 0 1 18 0 v8 z" fill="#e9c13a" transform="translate(0 -6)" opacity=".95" />
              <text y="-20" textAnchor="middle" fontSize="15" fill="#e8edf7" fontFamily="Barlow Condensed, sans-serif" fontWeight="600">{s.name}</text>
              <text y="46" textAnchor="middle" fontSize="12" fill="#9aa8c2">{s.km_marker} km</text>
              <text y="62" textAnchor="middle" fontSize="12" fontWeight="600" fill={sev ? sev.color : '#5d6b86'}>
                {w?.available ? `${w.visibility_m} m` : 'not sampled'}
              </text>
            </g>
          )
        })}
        {you && (
          <g transform={`translate(${x(you.km)} 72)`}>
            <circle r="13" fill="#f2b441" opacity=".25" />
            <circle r="7" fill="#f2b441" stroke="#0a1020" strokeWidth="2.5" />
            <text y="-34" textAnchor="middle" fontSize="12" fontWeight="700" fill="#f2b441">YOU</text>
          </g>
        )}
      </svg>
      <figcaption className="mt-1 text-xs text-haze">
        Approximate town-level waypoints, not survey chainage. Haze shows model visibility only where a segment was sampled.
      </figcaption>
    </figure>
  )
}
