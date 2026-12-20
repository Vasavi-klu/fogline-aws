import { EmptyState, StatusPill } from '../ui/index.jsx'
import { formatTime } from '../../utils/format.js'

const KIND = { family_delay: 'Family delay update', deadman: "Dead-man's switch notice" }
const TONE = { sent: 'good', duplicate: 'info', suppressed_cooldown: 'warn', rejected: 'warn', failed: 'bad', in_progress: 'info' }
const STATUS = { sent: 'Sent', duplicate: 'Already processed', suppressed_cooldown: 'Held back (cooldown)', rejected: 'Not sent', failed: 'Failed, safe to retry', in_progress: 'In progress' }

export default function AlertHistory({ alerts, limit = 20, empty }) {
  const list = alerts.slice(0, limit)
  if (!list.length) return empty || <EmptyState title="No alerts yet">Alerts appear here when the co-pilot or the dead-man's switch notifies your contact.</EmptyState>
  return (
    <ul className="divide-y divide-kerb border-y border-kerb">
      {list.map((a, i) => (
        <li key={a.key || i} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
          <span className="font-medium">{KIND[a.kind] || a.kind}</span>
          <StatusPill tone={TONE[a.status] || 'mute'}>{STATUS[a.status] || a.status}</StatusPill>
          {a.mode === 'simulated' && <StatusPill tone="info">Demo</StatusPill>}
          <span className="ml-auto text-sm text-haze">{new Date(a.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</span>
          {a.reason && <span className="w-full text-xs text-haze">{String(a.reason).replaceAll('_', ' ')}</span>}
        </li>))}
    </ul>
  )
}
