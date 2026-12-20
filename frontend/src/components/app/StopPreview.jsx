import { Link } from 'react-router-dom'
import DataBadge from '../DataBadge.jsx'
import { EmptyState, Loading, Notice, StatusPill } from '../ui/index.jsx'
import { formatDistance, verificationOf } from '../../utils/format.js'

const TONE = { good: 'good', ok: 'info', warn: 'warn', bad: 'bad', mute: 'mute' }

export default function StopPreview({ stops, limit = 3 }) {
  const d = stops.data
  if (stops.loading && !d) return <Loading label="Finding stops" />
  if (stops.error && !d) return <Notice tone="error" title="Stops request failed">{stops.error}</Notice>
  if (!d) return <EmptyState title="No stop data yet">Stops appear once FogLine has a position.</EmptyState>
  if (!d.available) return <Notice tone="warn" title="Stop data unavailable">{d.meta?.error} FogLine does not show simulated stops in place of a failed live request. Switch to Demo data to see the simulated scenario.</Notice>
  const rec = new Set(d.recommendations || [])
  const list = [...d.stops].sort((a, b) => (rec.has(b.stop_id) - rec.has(a.stop_id)) || a.distance_m - b.distance_m).slice(0, limit)
  return (
    <div>
      <ul className="divide-y divide-kerb border-y border-kerb">
        {list.map((s) => { const v = verificationOf(s.verification); return (
          <li key={s.stop_id} className="flex items-center gap-3 py-2.5">
            <div className="min-w-0 flex-1"><p className="truncate font-medium">{s.name}</p><p className="text-sm text-haze">{formatDistance(s.distance_m)} away</p></div>
            {rec.has(s.stop_id) && <StatusPill tone="info">Recommended</StatusPill>}
            <StatusPill tone={TONE[v.tone]}>{v.label}</StatusPill>
          </li>) })}
        {list.length === 0 && <li className="py-4 text-sm text-haze">No stops within range.</li>}
      </ul>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2"><DataBadge meta={d.meta} /><Link className="link text-sm" to="/app/stops">See all stops</Link></div>
    </div>
  )
}
