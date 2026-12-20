import { RefreshCw, ScanLine } from 'lucide-react'
import DataBadge, { Limitations } from './DataBadge.jsx'
import { severityOf, formatTime } from '../utils/format.js'

export default function VisibilityPanel({ weather, onRefresh, onScan, scanning }) {
  const w = weather.data
  const sev = severityOf(w?.severity)
  return (
    <section className="panel p-4" aria-labelledby="vis-h">
      <div className="flex items-start justify-between gap-2">
        <h2 id="vis-h" className="panel-title">Visibility at your position</h2>
        <div className="flex gap-2">
          <button className="btn" onClick={onScan} disabled={scanning} title="Sample weather at all 9 corridor waypoints"><ScanLine size={16} aria-hidden />Scan corridor</button>
          <button className="btn" onClick={() => onRefresh(true)} aria-label="Refresh weather and stops"><RefreshCw size={16} className={weather.loading ? 'animate-spin' : ''} aria-hidden /></button>
        </div>
      </div>
      {weather.error && <p className="mt-3 text-sm text-fog-very" role="alert">Weather request failed: {weather.error}</p>}
      {!w && !weather.error && <p className="mt-3 text-sm text-haze">Waiting for position...</p>}
      {w && (
        <div className="mt-3 grid gap-4 sm:grid-cols-[auto_1fr]">
          <div>
            <div className="flex items-baseline gap-2">
              <span className="font-display text-7xl font-bold leading-none" style={{ color: sev.color }} data-testid="vis-value">
                {w.available ? w.visibility_m : '--'}
              </span>
              <span className="font-display text-2xl text-haze">metres</span>
            </div>
            <div className="mt-1 text-lg font-medium" style={{ color: sev.color }}>{w.available ? sev.label : 'Visibility unavailable'}</div>
          </div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-3">
            <Item k="Conditions" v={w.conditions || '-'} />
            <Item k="Temperature" v={w.temperature_c != null ? `${w.temperature_c.toFixed(1)} °C` : '-'} />
            <Item k="Humidity" v={w.relative_humidity_pct != null ? `${Math.round(w.relative_humidity_pct)} %` : '-'} />
            <Item k="Dew point" v={w.dew_point_c != null ? `${w.dew_point_c.toFixed(1)} °C` : '-'} />
            <Item k="Segment" v={w.segment_name} />
            <Item k="Model flags fog" v={w.fog_reported_by_model == null ? '-' : w.fog_reported_by_model ? 'Yes' : 'No'} />
          </dl>
        </div>
      )}
      {w?.hourly_visibility?.length > 0 && (
        <div className="mt-4">
          <div className="mb-1 text-xs text-haze">Forecast (hourly, model estimate)</div>
          <ol className="flex gap-1 overflow-x-auto pb-1">
            {w.hourly_visibility.slice(0, 8).map((h) => (
              <li key={h.time} className="min-w-[64px] border-t-4 bg-tarmac px-2 py-1 text-center" style={{ borderColor: severityOf(h.severity).color }}>
                <div className="text-xs text-haze">{formatTime(h.time)}</div>
                <div className="font-display text-lg font-semibold">{h.visibility_m >= 1000 ? `${(h.visibility_m / 1000).toFixed(1)}k` : h.visibility_m}</div>
              </li>))}
          </ol>
        </div>
      )}
      {w && <div className="mt-3"><DataBadge meta={w.meta} /><Limitations meta={w.meta} /></div>}
    </section>
  )
}
const Item = ({ k, v }) => (<div><dt className="text-xs text-haze">{k}</dt><dd className="font-medium">{v}</dd></div>)
