import { FlaskConical, Play, Pause } from 'lucide-react'
import { isoMinutesAgo } from '../utils/format.js'
import { SEGMENTS } from '../utils/geo.js'

export default function DemoPanel({ app }) {
  const { demo, setDemo, geo, net, submitReport, trip } = app
  const startDemo = () => { setDemo(true); geo.setSource('sim'); geo.setSimRunning(true) }
  return (
    <section className="panel p-4" aria-labelledby="demo-h">
      <h2 id="demo-h" className="panel-title flex items-center gap-2"><FlaskConical size={18} className="text-mode-sim" aria-hidden />Demo scenarios</h2>
      <p className="mt-1 text-xs text-haze">Everything triggered here is labelled simulated. Backend logic (freshness, debouncing, queueing, heartbeat checker) is the real code.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="btn btn-primary" onClick={startDemo}><Play size={16} aria-hidden />Start NH-16 demo drive</button>
        <button className="btn" onClick={() => geo.setSimRunning(!geo.simRunning)} disabled={geo.source !== 'sim'}>{geo.simRunning ? <><Pause size={16} aria-hidden />Pause drive</> : 'Resume drive'}</button>
      </div>
      <ol className="mt-4 space-y-3 text-sm">
        <li><b>1. Simulated fog.</b> Demo mode returns 120 m dense fog. Press "Scan corridor" to colour the NH-16 tape.</li>
        <li><b>2. Verified stop and stale report.</b> In the stops list, the demo petrol pump is traveler-confirmed (12 min old report); the lodge's 95-minute-old report is rejected as stale.</li>
        <li><b>3. Co-pilot.</b> Start a journey first (you are on its page now), then ask: "find a safe open stop and inform my family I'm delayed". Ask again to see the 30-minute debounce.</li>
        <li><b>4. Network loss.</b> <button className="btn ml-1 py-1 text-xs" onClick={net.toggleSimulated}>{net.simulatedOffline ? 'Simulate reconnect' : 'Simulate signal drop'}</button> then tap a fog report; reconnect to watch it sync.
          <button className="btn ml-1 py-1 text-xs" onClick={() => submitReport({ report_type: 'stop', stop_id: 'sim-lodge-003', reported_status: 'open', reported_at: isoMinutesAgo(75), note: 'Queued 75 min ago (demo)', segment_id: undefined }, { forceQueue: true })}>Queue a 75-min-old report</button> to see the server reject it as stale.</li>
        <li><b>5. Heartbeat expiry.</b> In the heartbeat panel, press "Stop heartbeats to test". After 120 s the EventBridge-scheduled Lambda emails the contact. </li>
      </ol>
      <div className="mt-3 text-xs text-haze">Corridor: {SEGMENTS.length} waypoints, Visakhapatnam to Nellore.</div>
    </section>
  )
}
