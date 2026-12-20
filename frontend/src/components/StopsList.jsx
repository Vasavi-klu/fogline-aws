import { useState } from 'react'
import { CheckCircle2, ChevronDown, CircleHelp, Clock, XCircle } from 'lucide-react'
import DataBadge, { Limitations } from './DataBadge.jsx'
import LocalMap from './LocalMap.jsx'
import { ageText, formatDistance, verificationOf } from '../utils/format.js'

const TONE_CLS = { good: 'text-mode-live border-mode-live/60', ok: 'text-mode-cached border-mode-cached/60',
  warn: 'text-fog-moderate border-fog-moderate/60', bad: 'text-fog-very border-fog-very/60', mute: 'text-haze border-kerb' }
const ICON = { good: CheckCircle2, ok: CheckCircle2, warn: Clock, bad: XCircle, mute: CircleHelp }
const CAT = { petrol_pump: 'Petrol pump', restaurant: 'Food', shelter: 'Shelter', rest_stop: 'Rest stop', other: 'Other' }

export default function StopsList({ stops, position, visibility, onReport }) {
  const [open, setOpen] = useState(null)
  const d = stops.data
  const list = d?.stops || []
  const recs = new Set(d?.recommendations || [])
  return (
    <section className="panel p-4" aria-labelledby="st-h">
      <h2 id="st-h" className="panel-title">Nearby stops and verification</h2>
      {stops.error && <p className="mt-3 text-sm text-fog-very" role="alert">Stops request failed: {stops.error}</p>}
      {d && !d.available && (
        <div className="mt-3 border-l-4 border-fog-very bg-fog-very/10 p-3 text-sm" role="alert">
          <strong>No stop data available.</strong> {d.meta?.error}
          <div className="mt-1 text-xs text-haze">FogLine does not substitute simulated stops for a failed live request. Switch to Demo mode to see the simulated scenario.</div>
        </div>
      )}
      {d?.available && (
        <>
          <div className="mt-2"><DataBadge meta={d.meta} /><Limitations meta={d.meta} /></div>
          <div className="mt-3 grid gap-4 lg:grid-cols-[1fr_minmax(0,300px)]">
            <ul className="divide-y divide-kerb border-y border-kerb">
              {list.map((s) => {
                const v = verificationOf(s.verification); const Icon = ICON[v.tone]
                const isOpen = open === s.stop_id
                return (
                  <li key={s.stop_id} className={recs.has(s.stop_id) ? 'bg-lamp/5' : ''}>
                    <button className="flex w-full items-center gap-3 px-2 py-2 text-left" onClick={() => setOpen(isOpen ? null : s.stop_id)} aria-expanded={isOpen}>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate font-medium">{s.name}</span>
                          {recs.has(s.stop_id) && <span className="chip border-lamp text-lamp">Recommended</span>}
                        </div>
                        <div className="text-xs text-haze">{CAT[s.category] || s.category} · {formatDistance(s.distance_m)} · {s.meta.source}</div>
                      </div>
                      <span className={`chip ${TONE_CLS[v.tone]}`}><Icon size={12} aria-hidden />{v.label}</span>
                      <ChevronDown size={16} className={isOpen ? 'rotate-180' : ''} aria-hidden />
                    </button>
                    {isOpen && (
                      <div className="space-y-2 px-2 pb-3 text-sm">
                        <p className="text-haze">{v.hint}</p>
                        <ul className="list-disc space-y-0.5 pl-5">{s.verification_reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
                        <div className="text-xs text-haze">Provider status: {s.business_status || 'n/a'} · open now: {s.open_now == null ? 'n/a' : String(s.open_now)} · confidence: {s.meta.confidence} · fetched {ageText(s.meta.fetched_at)}</div>
                        {s.accepted_reports.map((r) => (
                          <div key={r.report_id} className="border-l-2 border-mode-live pl-2 text-xs">Accepted: traveler said <b>{r.reported_status}</b>, {ageText(r.reported_at)}{r.note ? ` - "${r.note}"` : ''}</div>))}
                        {s.rejected_reports.map((r) => (
                          <div key={r.report_id} className="border-l-2 border-fog-very pl-2 text-xs text-fog-very">Rejected: {r.rejection_reason?.replaceAll('_', ' ')} (reported {ageText(r.reported_at)})</div>))}
                        <div className="flex gap-2 pt-1">
                          <button className="btn text-xs" onClick={() => onReport(s.stop_id, 'open')}>Report open</button>
                          <button className="btn text-xs" onClick={() => onReport(s.stop_id, 'closed')}>Report closed</button>
                        </div>
                      </div>)}
                  </li>)
              })}
              {list.length === 0 && <li className="p-3 text-sm text-haze">No stops found within range.</li>}
            </ul>
            <div><LocalMap position={position} stops={list} visibility={visibility} onPick={setOpen} pickedId={open} /></div>
          </div>
          <p className="mt-2 text-xs text-haze">Provider opening hours are not proof that a place is physically open. Reports older than {d.freshness_threshold_minutes || 60} minutes are rejected.</p>
        </>
      )}
      {!d && !stops.error && <p className="mt-3 text-sm text-haze">Waiting for position...</p>}
    </section>
  )
}
