import { useMemo } from 'react'

/**
 * A night highway in dense fog, drawn in SVG. Decorative only (aria-hidden).
 * If /images/hero-fog-highway.jpg exists it is shown on top and the SVG becomes the fallback.
 */
export default function FogHighwayScene({ className = '', photo = true }) {
  const dashes = useMemo(() => {
    const out = []
    for (let i = 0; i < 16; i++) {
      const t0 = Math.pow(i / 16, 2.1), t1 = Math.pow((i + 0.55) / 16, 2.1)
      const y0 = 470 + 430 * t0, y1 = 470 + 430 * t1
      const w0 = 1 + 13 * t0, w1 = 1 + 13 * t1
      out.push({ d: `M${800 - w0},${y0} L${800 + w0},${y0} L${800 + w1},${y1} L${800 - w1},${y1} Z`, o: Math.min(0.9, 0.08 + t1 * 1.3) })
    }
    return out
  }, [])
  const posts = useMemo(() => {
    const out = []
    for (let i = 1; i < 9; i++) {
      const t = Math.pow(i / 9, 2.2), y = 470 + 430 * t
      const dx = 10 + 690 * t
      out.push({ y, xl: 790 - dx, xr: 810 + dx, r: 1.5 + 7 * t, o: 0.25 + 0.6 * t })
    }
    return out
  }, [])
  return (
    <div className={`absolute inset-0 overflow-hidden bg-night ${className}`} aria-hidden="true">
      <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full">
        <defs>
          <linearGradient id="fs-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#060b16" /><stop offset=".35" stopColor="#101a2e" /><stop offset=".52" stopColor="#3b4c69" /><stop offset="1" stopColor="#0a1120" /></linearGradient>
          <linearGradient id="fs-road" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2a374f" /><stop offset=".25" stopColor="#141c2d" /><stop offset="1" stopColor="#090e19" /></linearGradient>
          <radialGradient id="fs-glow" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#f4d58a" stopOpacity=".55" /><stop offset=".4" stopColor="#e8a838" stopOpacity=".18" /><stop offset="1" stopColor="#e8a838" stopOpacity="0" /></radialGradient>
          <radialGradient id="fs-fog" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#b9c7de" stopOpacity=".55" /><stop offset="1" stopColor="#b9c7de" stopOpacity="0" /></radialGradient>
          <linearGradient id="fs-haze" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#7e92b3" stopOpacity="0" /><stop offset=".48" stopColor="#7e92b3" stopOpacity=".55" /><stop offset=".62" stopColor="#7e92b3" stopOpacity=".2" /><stop offset="1" stopColor="#7e92b3" stopOpacity="0" /></linearGradient>
          <radialGradient id="fs-vig" cx=".5" cy=".5" r=".75"><stop offset=".55" stopColor="#060b16" stopOpacity="0" /><stop offset="1" stopColor="#060b16" stopOpacity=".85" /></radialGradient>
          <filter id="fs-blur6"><feGaussianBlur stdDeviation="6" /></filter>
          <filter id="fs-blur14"><feGaussianBlur stdDeviation="14" /></filter>
          <filter id="fs-grain"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="4" /><feColorMatrix type="saturate" values="0" /></filter>
        </defs>
        <rect width="1600" height="900" fill="url(#fs-sky)" />
        <ellipse cx="800" cy="470" rx="520" ry="150" fill="url(#fs-glow)" />
        <polygon points="790,470 810,470 1560,900 40,900" fill="url(#fs-road)" />
        <line x1="790" y1="470" x2="40" y2="900" stroke="#aab7cc" strokeOpacity=".28" strokeWidth="3" />
        <line x1="810" y1="470" x2="1560" y2="900" stroke="#aab7cc" strokeOpacity=".28" strokeWidth="3" />
        {dashes.map((d, i) => <path key={i} d={d.d} fill="#e9eef7" opacity={d.o} />)}
        {posts.map((p, i) => (<g key={i}><circle cx={p.xl} cy={p.y} r={p.r * 2.4} fill="#e8a838" opacity={p.o * 0.35} filter="url(#fs-blur6)" /><circle cx={p.xl} cy={p.y} r={p.r * 0.6} fill="#f4d58a" opacity={p.o} /><circle cx={p.xr} cy={p.y} r={p.r * 2.4} fill="#e8a838" opacity={p.o * 0.35} filter="url(#fs-blur6)" /><circle cx={p.xr} cy={p.y} r={p.r * 0.6} fill="#f4d58a" opacity={p.o} /></g>))}
        {/* traffic: tail lights ahead (right lane), headlights approaching (left lane) */}
        <g filter="url(#fs-blur6)"><circle cx="838" cy="505" r="7" fill="#e5484d" opacity=".85" /><circle cx="862" cy="505" r="7" fill="#e5484d" opacity=".85" /><circle cx="866" cy="556" r="11" fill="#e5484d" opacity=".55" /><circle cx="906" cy="556" r="11" fill="#e5484d" opacity=".55" /></g>
        <g filter="url(#fs-blur14)"><circle cx="738" cy="520" r="20" fill="#fbe9bd" opacity=".75" /><circle cx="772" cy="520" r="20" fill="#fbe9bd" opacity=".75" /><circle cx="690" cy="610" r="34" fill="#fbe9bd" opacity=".35" /></g>
        <rect y="330" width="1600" height="330" fill="url(#fs-haze)" />
        <ellipse className="fog-drift" cx="560" cy="520" rx="640" ry="120" fill="url(#fs-fog)" opacity=".7" />
        <ellipse className="fog-drift-slow" cx="1120" cy="580" rx="700" ry="130" fill="url(#fs-fog)" opacity=".6" />
        <ellipse className="fog-drift" cx="800" cy="700" rx="900" ry="140" fill="url(#fs-fog)" opacity=".35" />
        <rect width="1600" height="900" fill="url(#fs-vig)" />
        <rect width="1600" height="900" filter="url(#fs-grain)" opacity=".07" />
      </svg>
      {photo && <img src="/images/hero-fog-highway.jpg" alt="" className="absolute inset-0 h-full w-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none' }} />}
    </div>
  )
}
