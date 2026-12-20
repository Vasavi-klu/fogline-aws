import { AlertTriangle, Database, FlaskConical, Radio } from 'lucide-react'
import { formatTime } from '../utils/format.js'

const MODES = {
  live: { label: 'LIVE', cls: 'text-mode-live border-mode-live/50', Icon: Radio },
  cached: { label: 'CACHED', cls: 'text-mode-cached border-mode-cached/50', Icon: Database },
  simulated: { label: 'SIMULATED', cls: 'text-mode-sim border-mode-sim/60 border-dashed', Icon: FlaskConical },
  unavailable: { label: 'UNAVAILABLE', cls: 'text-mode-off border-mode-off/60', Icon: AlertTriangle },
}

/** Every data block carries its mode, source and time. */
export default function DataBadge({ meta, compact = false }) {
  if (!meta) return null
  const m = MODES[meta.mode] || MODES.unavailable
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-haze" data-testid="data-badge">
      <span className={`chip ${m.cls}`}><m.Icon size={12} aria-hidden />{m.label}</span>
      {!compact && (<>
        <span>{meta.source}</span>
        <span title={`Fetched ${meta.fetched_at}`}>fetched {formatTime(meta.fetched_at)}</span>
        {meta.last_updated && meta.last_updated !== meta.fetched_at && <span>data from {formatTime(meta.last_updated)}</span>}
      </>)}
    </span>
  )
}

export function Limitations({ meta }) {
  if (!meta?.limitations?.length && !meta?.error) return null
  return (
    <details className="mt-2 text-xs text-haze">
      <summary className="cursor-pointer select-none hover:text-ink">Confidence: {meta.confidence}. Limitations</summary>
      <ul className="mt-1 list-disc space-y-1 pl-5">
        {meta.limitations.map((l, i) => <li key={i}>{l}</li>)}
        {meta.error && <li className="text-fog-very">Error: {meta.error}</li>}
      </ul>
    </details>
  )
}
