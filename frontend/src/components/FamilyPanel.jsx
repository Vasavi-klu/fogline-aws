import { useEffect, useState } from 'react'
import { BellRing, HeartPulse, ShieldCheck, TimerReset } from 'lucide-react'
import { ageText, formatTime } from '../utils/format.js'

export default function FamilyPanel({ app }) {
  const { trip, demo } = app
  const [form, setForm] = useState({ traveler_name: '', contact_email: '', contact_name: 'Family', consent_family_alerts: false, consent_location_monitoring: false })
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [])
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))
  const submit = (e) => { e.preventDefault(); trip.start({ ...form, mode: demo ? 'simulated' : 'live' }) }
  const canStart = form.traveler_name && /.+@.+\..+/.test(form.contact_email) && (form.consent_family_alerts || form.consent_location_monitoring)

  const t = trip.trip, s = trip.session
  const expiryS = s?.heartbeat_expiry_s || 120
  const lastHb = trip.hb.lastOkAt || t?.last_heartbeat
  const sinceS = lastHb ? Math.max(0, Math.round((now - new Date(lastHb).getTime()) / 1000)) : null
  const left = sinceS == null ? null : Math.max(0, expiryS - sinceS)
  const dm = t?.deadman_status
  const fam = t?.alerts?.family_delay, dead = t?.alerts?.deadman
  return (
    <section className="panel p-4" aria-labelledby="fam-h">
      <h2 id="fam-h" className="panel-title">Family safety</h2>
      {!s && (
        <form onSubmit={submit} className="mt-2 space-y-3">
          <p className="text-xs text-haze">Alerts and heartbeat monitoring only run if you opt in below. Your family contact must confirm an email from AWS SNS before anything is delivered.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className="label" htmlFor="tn">Your name</label><input id="tn" className="field" value={form.traveler_name} onChange={set('traveler_name')} maxLength={60} required /></div>
            <div><label className="label" htmlFor="cn">Contact name</label><input id="cn" className="field" value={form.contact_name} onChange={set('contact_name')} maxLength={60} /></div>
            <div className="sm:col-span-2"><label className="label" htmlFor="ce">Family contact email</label><input id="ce" type="email" className="field" value={form.contact_email} onChange={set('contact_email')} required /></div>
          </div>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={form.consent_family_alerts} onChange={set('consent_family_alerts')} />I agree that FogLine may email my contact when I ask it to, at most once every 30 minutes.</label>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={form.consent_location_monitoring} onChange={set('consent_location_monitoring')} />I agree to send my location every 30 seconds while this tab is open, so my contact is told if I go silent.</label>
          <button className="btn btn-primary" disabled={!canStart}><ShieldCheck size={16} aria-hidden />Start trip</button>
          {trip.error && <p className="text-sm text-fog-very" role="alert">{trip.error}</p>}
        </form>
      )}
      {s && (
        <div className="mt-2 space-y-3">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
            <Row k="Trip" v={t?.trip_status || 'starting'} />
            <Row k="Contact" v={t ? `${t.contact.name} (${t.contact.email_masked})` : '-'} />
            <Row k="Email subscription" v={trip.subscription ? trip.subscription.replaceAll('_', ' ') : 'see SNS'} />
            <Row k="Dead-man's switch" v={dm ? dm.replaceAll('_', ' ') : '-'} tone={dm === 'alerted' ? 'bad' : dm === 'monitoring' ? 'good' : ''} />
            <Row k="Last heartbeat" v={lastHb ? `${formatTime(lastHb, { seconds: true })} (${ageText(lastHb, now)})` : '-'} />
            <Row k="Position at" v={t?.last_position_at ? formatTime(t.last_position_at, { seconds: true }) : '-'} />
          </dl>
          {dm === 'monitoring' && left != null && (
            <div>
              <div className="flex items-center gap-2 text-sm"><HeartPulse size={16} aria-hidden className={trip.hb.paused ? '' : 'text-mode-live'} />
                {trip.hb.paused ? 'Heartbeats paused (simulated loss of signal)' : 'Heartbeats sending'}: cloud alerts family if none arrives in <b data-testid="deadman-left">{left}s</b></div>
              <div className="mt-1 h-1.5 bg-tarmac" role="progressbar" aria-valuemin={0} aria-valuemax={expiryS} aria-valuenow={left}><div className="h-full" style={{ width: `${(left / expiryS) * 100}%`, background: left < 30 ? '#e5484d' : '#4cc3a4' }} /></div>
            </div>)}
          {dm === 'alerted' && <p className="border-l-4 border-fog-very bg-fog-very/10 p-2 text-sm" role="status">The cloud checker sent the fallback notification because heartbeats stopped. Send a heartbeat (resume) to re-arm monitoring.</p>}
          {dm === 'expired_no_fog_risk' && <p className="border-l-4 border-fog-shallow bg-tarmac p-2 text-sm">Heartbeats stopped but conditions were not foggy, so no alert was sent.</p>}
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <AlertRow title="Family delay alert" a={fam} now={now} />
            <AlertRow title="Dead-man fallback alert" a={dead} now={now} />
          </dl>
          <div className="flex flex-wrap gap-2">
            <button className="btn" onClick={() => trip.setPaused(!trip.hb.paused)}>{trip.hb.paused ? 'Resume heartbeats' : 'Stop heartbeats (simulate lost contact)'}</button>
            <button className="btn" onClick={trip.expireNow} title="Back-dates the last heartbeat and runs the cloud checker now"><TimerReset size={16} aria-hidden />Expire heartbeat now (test)</button>
            <button className="btn btn-danger" onClick={trip.end}>End trip</button>
          </div>
          {trip.hb.failures > 0 && <p className="text-xs text-fog-moderate">{trip.hb.failures} heartbeat(s) failed to send. Without signal the cloud checker will notice.</p>}
          <p className="text-xs text-haze">Browsers can pause timers when a tab is in the background or the screen is off. Reliable background tracking needs a native mobile app.</p>
          {trip.error && <p className="text-sm text-fog-very" role="alert">{trip.error}</p>}
        </div>
      )}
    </section>
  )
}
const Row = ({ k, v, tone }) => (<div><dt className="text-xs text-haze">{k}</dt><dd className={`font-medium ${tone === 'bad' ? 'text-fog-very' : tone === 'good' ? 'text-mode-live' : ''}`}>{v}</dd></div>)
function AlertRow({ title, a, now }) {
  const cd = a?.cooldown_until ? Math.max(0, Math.round((new Date(a.cooldown_until).getTime() - now) / 1000)) : 0
  return (
    <div className="flex items-start gap-2 bg-tarmac p-2"><BellRing size={16} className="mt-0.5 text-haze" aria-hidden />
      <div><dt className="text-xs text-haze">{title}</dt>
        <dd>{a ? `${a.status}${a.sent_at ? ` at ${formatTime(a.sent_at)}` : ''}` : 'none yet'}{cd > 0 && a?.status === 'sent' ? ` · cooldown ${Math.floor(cd / 60)}m ${cd % 60}s` : ''}</dd></div></div>)
}
