import { Link } from 'react-router-dom'

export default function Brand({ to = '/', tagline = false, size = 'md' }) {
  return (
    <Link to={to} className="inline-flex items-center gap-2.5" aria-label="FogLine home">
      <span className="grid h-8 w-8 place-items-center rounded-sm border border-kerb bg-night" aria-hidden>
        <svg viewBox="0 0 32 32" width="22" height="22"><path d="M5 22h22M7 17h18M10 12h12" stroke="#8aa3c4" strokeWidth="2" strokeLinecap="round" opacity=".6" /><circle cx="16" cy="7" r="3" fill="#e8a838" /></svg>
      </span>
      <span className="leading-none">
        <span className={`block font-display font-bold tracking-wide ${size === 'lg' ? 'text-3xl' : 'text-2xl'}`}>FogLine</span>
        {tagline && <span className="mt-0.5 block text-[11px] text-haze">Safer journeys through winter fog</span>}
      </span>
    </Link>
  )
}
