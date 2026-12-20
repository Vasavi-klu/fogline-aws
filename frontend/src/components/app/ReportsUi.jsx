import { useState } from 'react'
import { CloudOff } from 'lucide-react'
import { Button, EmptyState, Notice, StatusPill, TextField } from '../ui/index.jsx'
import { ageText } from '../../utils/format.js'

const STATE = { pending: ['Waiting to sync', 'warn'], synced: ['Sent', 'good'], failed: ['Failed', 'bad'] }

export function ReportForm({ app }) {
  const { submitReport, segment, stops, net, reportNote } = app
  const [kind, setKind] = useState('fog')
  const [vis, setVis] = useState('150')
  const [stopId, setStopId] = useState('')
  const [status, setStatus] = useState('open')
  const [note, setNote] = useState('')
  const [err, setErr] = useState(null)
  const list = stops.data?.stops || []
  const send = async (e) => {
    e.preventDefault(); setErr(null)
    if (kind === 'fog') {
      const v = Number(vis)
      if (!Number.isInteger(v) || v < 0 || v > 50000) return setErr('Enter visibility in whole metres, between 0 and 50000.')
      await submitReport({ report_type: 'fog', visibility_m: v, note: note || undefined })
    } else {
      if (!stopId) return setErr('Choose a stop first.')
      await submitReport({ report_type: 'stop', stop_id: stopId, reported_status: status, segment_id: undefined, note: note || undefined })
    }
    setNote('')
  }
  return (
    <form onSubmit={send} className="space-y-4" noValidate>
      <div role="group" aria-label="Report type" className="flex w-fit overflow-hidden rounded-panel border border-kerb text-sm">
        {[['fog', 'Fog density'], ['stop', 'Stop status']].map(([k, l]) => <button type="button" key={k} aria-pressed={kind === k} onClick={() => setKind(k)} className={`px-4 py-2 ${kind === k ? 'bg-tarmac text-ink' : 'text-haze hover:text-ink'}`}>{l}</button>)}
      </div>
      {kind === 'fog' ? (
        <TextField id="rep-vis" label={`How far can you see near ${segment?.name || 'here'}? (metres)`} inputMode="numeric" value={vis} onChange={(e) => setVis(e.target.value)} hint="Your own roadside estimate. It is stored as a traveller report, separate from model data." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label htmlFor="rep-stop" className="label">Stop</label>
            <select id="rep-stop" className="field" value={stopId} onChange={(e) => setStopId(e.target.value)}>
              <option value="">{list.length ? 'Choose a stop' : 'No stops loaded yet'}</option>
              {list.map((s) => <option key={s.stop_id} value={s.stop_id}>{s.name}</option>)}
            </select></div>
          <div><label htmlFor="rep-status" className="label">It is</label>
            <select id="rep-status" className="field" value={status} onChange={(e) => setStatus(e.target.value)}><option value="open">Open</option><option value="closed">Closed</option></select></div>
        </div>)}
      <TextField id="rep-note" label="Note (optional)" maxLength={280} value={note} onChange={(e) => setNote(e.target.value)} />
      {err && <Notice tone="error">{err}</Notice>}
      {reportNote && <Notice tone={reportNote.kind === 'error' ? 'error' : reportNote.kind === 'queued' ? 'warn' : 'good'}>{reportNote.text}</Notice>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary">{net.online ? 'Send report' : 'Save report on this device'}</Button>
        {!net.online && <span className="text-sm text-fog-moderate">Offline: it will send when signal returns.</span>}
      </div>
    </form>
  )
}

export function ReportHistory({ queue }) {
  const items = queue.items.slice().reverse()
  if (!items.length) return <EmptyState title="No reports yet"><span className="inline-flex items-center gap-1"><CloudOff size={14} aria-hidden /></span> Reports you make appear here with their sync status and the server's verdict.</EmptyState>
  return (
    <ul className="divide-y divide-kerb border-y border-kerb" data-testid="report-history">
      {items.map((i) => {
        const rejected = i.server?.status === 'rejected'
        const [label, tone] = rejected ? ['Sent, rejected', 'bad'] : STATE[i.status] || STATE.pending
        const p = i.payload
        return (
          <li key={i.event_id} className="py-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-medium">{p.report_type === 'stop' ? `Stop reported ${p.reported_status}` : `Fog at ${p.visibility_m} m`}</span>
              <StatusPill tone={tone}>{label}</StatusPill>
              {p.mode === 'simulated' && <StatusPill tone="info">Demo</StatusPill>}
              <span className="ml-auto text-sm text-haze">observed {ageText(p.reported_at)}</span>
            </div>
            {p.note && <p className="mt-1 text-sm text-haze">{p.note}</p>}
            {rejected && <p className="mt-1 text-sm text-fog-very">Server rejected it: {i.server.rejection_reason?.replaceAll('_', ' ')}.</p>}
            {i.status === 'pending' && <p className="mt-1 text-sm text-haze">Tried {i.attempts} time(s){i.last_error ? `. Last error: ${i.last_error}` : ''}.</p>}
            {i.status === 'failed' && <p className="mt-1 text-sm text-fog-very">{i.last_error}. This report will not be retried.</p>}
            <p className="mt-1 text-xs text-haze">Report ID {i.event_id.slice(0, 8)}. Retrying never creates a duplicate.</p>
          </li>)
      })}
    </ul>
  )
}
