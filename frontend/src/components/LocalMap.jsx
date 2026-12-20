import { SEGMENTS } from '../utils/geo.js'
import { verificationOf } from '../utils/format.js'

const TONE = { good: '#4cc3a4', ok: '#8fb4ff', warn: '#f2b441', bad: '#e5484d', mute: '#7c8aa5' }
const S = 360

/** Plan view around the traveler (self-contained SVG, works without map tiles or signal). */
export default function LocalMap({ position, stops, visibility, onPick, pickedId }) {
  if (!position) return null
  const span = Math.max(0.06, ...(stops || []).map((s) => Math.max(Math.abs(s.latitude - position.latitude), Math.abs(s.longitude - position.longitude)))) * 1.25
  const px = (lon) => S / 2 + ((lon - position.longitude) / span) * (S / 2 - 24)
  const py = (lat) => S / 2 - ((lat - position.latitude) / span) * (S / 2 - 24)
  const route = SEGMENTS.map((s) => `${px(s.longitude)},${py(s.latitude)}`).join(' ')
  const fogR = visibility?.available ? (visibility.severity === 'clear' ? 0 : visibility.severity === 'shallow' ? 60 : visibility.severity === 'moderate' ? 80 : 110) : 0
  return (
    <svg viewBox={`0 0 ${S} ${S}`} className="w-full max-w-[420px]" role="img" aria-label="Plan view of nearby stops around your position">
      <defs><radialGradient id="fogg"><stop offset="0" stopColor="#c9d4ea" stopOpacity=".34" /><stop offset="1" stopColor="#c9d4ea" stopOpacity="0" /></radialGradient></defs>
      <rect width={S} height={S} fill="#0d1526" stroke="#2a3752" />
      <polyline points={route} fill="none" stroke="#3b4a68" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      {fogR > 0 && <circle cx={S / 2} cy={S / 2} r={fogR} fill="url(#fogg)" className="fog-drift" />}
      {(stops || []).map((s) => {
        const tone = TONE[verificationOf(s.verification).tone]
        const picked = pickedId === s.stop_id
        return (
          <g key={s.stop_id} transform={`translate(${px(s.longitude)} ${py(s.latitude)})`} onClick={() => onPick?.(s.stop_id)} style={{ cursor: 'pointer' }}>
            <circle r={picked ? 9 : 6} fill={tone} stroke={picked ? '#fff' : '#0a1020'} strokeWidth="2" />
            {s.verification === 'closed' && <path d="M-4 -4 L4 4 M4 -4 L-4 4" stroke="#0a1020" strokeWidth="2" />}
          </g>)
      })}
      <g transform={`translate(${S / 2} ${S / 2})`}><circle r="9" fill="#f2b441" opacity=".3" /><circle r="5" fill="#f2b441" stroke="#0a1020" strokeWidth="2" /></g>
      <text x="8" y={S - 8} fontSize="10" fill="#9aa8c2">Plan view, north up. Dot colour = verification level.</text>
    </svg>
  )
}
