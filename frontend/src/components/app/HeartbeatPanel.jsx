import { useEffect, useState } from 'react'
import { HeartPulse, TimerReset } from 'lucide-react'
import { Button, Notice, Stat } from '../ui/index.jsx'
import { ageText, formatTime } from '../../utils/format.js'

/** Heartbeat + dead-man's switch status for the active journey. */
export default function HeartbeatPanel({ trip }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [])
  const { session, trip: t, hb } = trip
  if (!session) return <Notice>No journey is running, so nothing is being monitored. Start a journey and agree to location monitoring to enable the dead-man's switch.</Notice>
  const expiryS = session.heartbeat_expiry_s || 120
  const last = hb.lastOkAt || t?.last_heartbeat
  const since = last ? Math.max(0, Math.round((now - new Date(last).getTime()) / 1000)) : null
  const left = since == null ? null : Math.max(0, expiryS - since)
  const dm = t?.deadman_status
  const label = { monitoring: 'Monitoring', off: 'Off (no monitoring consent)', alerted: 'Alert sent', expired_no_fog_risk: 'Expired, no fog risk, no alert' }[dm] || dm || '-'
  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
        <Stat label="Dead-man's switch" tone={dm === 'alerted' ? 'bad' : dm === 'monitoring' ? 'good' : undefined}>{label}</Stat>
        <Stat label="Last heartbeat">{last ? `${formatTime(last, { seconds: true })} (${ageText(last, now)})` : '-'}</Stat>
        <Stat label="Last verified position">{t?.last_position_at ? formatTime(t.last_position_at, { seconds: true }) : '-'}</Stat>
      </dl>
      {dm === 'monitoring' && left != null && (
        <div>
          <p className="flex items-center gap-2 text-sm"><HeartPulse size={16} className={hb.paused ? 'text-haze' : 'text-mode-live'} aria-hidden />
            {hb.paused ? 'Heartbeats paused (simulating lost contact).' : 'Heartbeats sending.'} Your contact is emailed if none arrives in <b data-testid="deadman-left">{left}s</b>.</p>
          <div className="mt-1 h-1.5 bg-tarmac" role="progressbar" aria-label="Time before the dead-man's switch fires" aria-valuemin={0} aria-valuemax={expiryS} aria-valuenow={left}>
            <div className="h-full" style={{ width: `${(left / expiryS) * 100}%`, background: left < 30 ? '#e5484d' : '#4cc3a4' }} /></div>
        </div>)}
      {dm === 'alerted' && <Notice tone="warn" title="Fallback alert sent">Heartbeats stopped, so the cloud checker emailed your contact. Resume heartbeats to re-arm monitoring.</Notice>}
      {dm === 'expired_no_fog_risk' && <Notice>Heartbeats stopped but conditions were not foggy, so no alert was sent.</Notice>}
      {hb.failures > 0 && <p className="text-sm text-fog-moderate">{hb.failures} heartbeat(s) failed to send. Without signal, the cloud checker will notice.</p>}
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => trip.setPaused(!hb.paused)}>{hb.paused ? 'Resume heartbeats' : 'Stop heartbeats to test'}</Button>
        <Button onClick={trip.expireNow} title="Back-dates the last heartbeat and runs the cloud checker now"><TimerReset size={16} aria-hidden />Expire heartbeat now</Button>
      </div>
      <p className="text-xs text-haze">Browsers can pause timers when the screen is off or the tab is hidden. Reliable background tracking needs a native app.</p>
      {trip.error && <Notice tone="error">{trip.error}</Notice>}
    </div>
  )
}
