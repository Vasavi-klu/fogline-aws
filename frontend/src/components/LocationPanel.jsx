import { Crosshair, MapPin, Route } from 'lucide-react'
import { SEGMENTS } from '../utils/geo.js'

export default function LocationPanel({ app }) {
  const { geo, pos, segment } = app
  const Btn = ({ id, Icon, label }) => (
    <button type="button" className={`btn ${geo.source === id ? 'border-lamp text-lamp' : ''}`} aria-pressed={geo.source === id} onClick={() => geo.setSource(id)}><Icon size={16} aria-hidden />{label}</button>)
  return (
    <section className="panel p-4" aria-labelledby="loc-h">
      <h2 id="loc-h" className="panel-title">Location</h2>
      <div className="mt-2 flex flex-wrap gap-2"><Btn id="gps" Icon={Crosshair} label="GPS" /><Btn id="manual" Icon={MapPin} label="Pick on corridor" /><Btn id="sim" Icon={Route} label="NH-16 simulation" /></div>
      {geo.source === 'manual' && (
        <div className="mt-3"><label className="label" htmlFor="seg">Segment</label>
          <select id="seg" className="field" value={geo.manualId} onChange={(e) => geo.setManualId(e.target.value)}>
            {SEGMENTS.map((s) => <option key={s.segment_id} value={s.segment_id}>{s.name} (km {s.km_marker})</option>)}
          </select></div>)}
      {geo.source === 'sim' && <div className="mt-3 flex gap-2"><button type="button" className="btn" onClick={() => geo.stepSim(-3)}>Back 9 km</button><button type="button" className="btn" onClick={() => geo.stepSim(3)}>Forward 9 km</button></div>}
      {geo.gpsError && geo.source === 'gps' && <p className="mt-2 text-sm text-fog-moderate" role="alert">{geo.gpsError}</p>}
      {geo.source === 'gps' && !pos && !geo.gpsError && <p className="mt-2 text-sm text-haze">Waiting for a GPS fix...</p>}
      {pos && (
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
          <div><dt className="text-xs text-haze">Latitude</dt><dd className="font-mono">{pos.latitude.toFixed(5)}</dd></div>
          <div><dt className="text-xs text-haze">Longitude</dt><dd className="font-mono">{pos.longitude.toFixed(5)}</dd></div>
          <div><dt className="text-xs text-haze">Accuracy</dt><dd>{pos.accuracy_m != null ? `±${Math.round(pos.accuracy_m)} m` : 'n/a'}</dd></div>
          <div><dt className="text-xs text-haze">Matched segment</dt><dd>{segment ? segment.name : 'Outside NH-16 corridor'}</dd></div>
          <div className="col-span-2 text-xs text-haze sm:col-span-4">Source: {pos.source === 'gps' ? `browser GPS, fix at ${pos.timestamp}` : pos.source === 'manual' ? 'manual selection (not a GPS fix)' : 'SIMULATED position'}</div>
        </dl>)}
    </section>
  )
}
