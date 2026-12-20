import { CloudOff, RefreshCw, Trash2, WifiOff } from 'lucide-react'
import { ageText, isoMinutesAgo } from '../utils/format.js'

const STATE = { pending: ['Pending sync', 'text-fog-moderate'], synced: ['Synced', 'text-mode-live'], failed: ['Failed', 'text-fog-very'] }

export default function OfflinePanel({ app }) {
  const { net, queue, submitReport, reportNote, segment } = app
  const sevOptions = [30, 80, 150, 300]
  return (
    <section className="panel p-4" aria-labelledby="off-h">
      <h2 id="off-h" className="panel-title">Offline reports</h2>
      <p className="mt-1 text-xs text-haze">Reports are stored in IndexedDB with a unique ID, then replayed after signal returns. The server ignores duplicates. Browsers do not guarantee syncing while the page is closed.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className={`btn ${net.simulatedOffline ? 'btn-danger' : ''}`} onClick={net.toggleSimulated} aria-pressed={net.simulatedOffline}>
          {net.simulatedOffline ? <><RefreshCw size={16} aria-hidden />Simulate reconnect</> : <><WifiOff size={16} aria-hidden />Simulate signal drop</>}
        </button>
        <button className="btn" onClick={() => queue.sync()} disabled={!net.online || queue.syncing || queue.pending.length === 0}>
          <RefreshCw size={16} className={queue.syncing ? 'animate-spin' : ''} aria-hidden />Sync now
        </button>
      </div>
      <div className="mt-3">
        <div className="label">Report fog density here ({segment?.name || 'off corridor'})</div>
        <div className="flex flex-wrap gap-2">
          {sevOptions.map((v) => <button key={v} className="btn" onClick={() => submitReport({ visibility_m: v, note: `Roadside estimate ${v} m` })}>{v} m</button>)}
        </div>
      </div>
      {reportNote && <p className={`mt-2 text-sm ${reportNote.kind === 'error' ? 'text-fog-very' : reportNote.kind === 'queued' ? 'text-fog-moderate' : 'text-mode-live'}`} role="status">{reportNote.text}</p>}

      <div className="mt-4 flex items-center justify-between">
        <div className="text-sm"><span className="font-semibold" data-testid="pending-count">{queue.pending.length}</span> pending · {queue.items.length} on device</div>
        {queue.items.some((i) => i.status !== 'pending') && <button className="btn text-xs" onClick={queue.clearFinished}><Trash2 size={14} aria-hidden />Clear finished</button>}
      </div>
      {queue.lastSync && <p className="mt-1 text-xs text-haze">Last sync: {queue.lastSync.synced} sent{queue.lastSync.rejected ? `, ${queue.lastSync.rejected} rejected by server` : ''}{queue.lastSync.stoppedOffline ? ', stopped (no signal)' : ''}.</p>}
      <ul className="mt-2 divide-y divide-kerb border-y border-kerb">
        {queue.items.length === 0 && <li className="flex items-center gap-2 p-3 text-sm text-haze"><CloudOff size={14} aria-hidden />Nothing queued.</li>}
        {queue.items.slice().reverse().slice(0, 8).map((i) => {
          const [label, cls] = STATE[i.status] || STATE.pending
          const rejected = i.server?.status === 'rejected'
          return (
            <li key={i.event_id} className="p-2 text-sm">
              <div className="flex flex-wrap items-center gap-x-3">
                <span className={`text-xs font-semibold ${rejected ? 'text-fog-very' : cls}`}>{rejected ? 'Synced, rejected' : label}</span>
                <span>{i.payload.report_type === 'stop' ? `Stop ${i.payload.reported_status}` : `Fog ${i.payload.visibility_m} m`}</span>
                <span className="font-mono text-xs text-haze">{i.event_id.slice(0, 8)}</span>
                <span className="text-xs text-haze">observed {ageText(i.payload.reported_at)} · tries {i.attempts}</span>
              </div>
              {rejected && <div className="text-xs text-fog-very">Server rejected: {i.server.rejection_reason?.replaceAll('_', ' ')}</div>}
              {i.last_error && i.status !== 'synced' && <div className="text-xs text-haze">{i.last_error}</div>}
            </li>)
        })}
      </ul>
    </section>
  )
}
