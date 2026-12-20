import { RefreshCw } from 'lucide-react'
import DataBadge, { Limitations } from '../DataBadge.jsx'
import { Loading, Notice } from '../ui/index.jsx'
import { severityOf } from '../../utils/format.js'

/** Compact visibility readout used on the dashboard. Handles loading, error, unavailable and empty states. */
export default function Conditions({ weather, onRefresh, position }) {
  const w = weather.data, sev = severityOf(w?.severity)
  if (!position) return <Notice>Waiting for a position. Choose GPS, a point on the corridor, or the NH-16 simulation in a journey.</Notice>
  if (weather.loading && !w) return <Loading label="Reading visibility" />
  if (weather.error && !w) return <Notice tone="error" title="Weather request failed">{weather.error}</Notice>
  if (!w) return null
  return (
    <div>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
        <div className="flex items-baseline gap-2">
          <span className="font-display text-7xl font-semibold leading-none sm:text-8xl" style={{ color: w.available ? sev.color : '#7c8aa5' }} data-testid="vis-value">{w.available ? w.visibility_m : '--'}</span>
          <span className="font-display text-2xl text-haze">metres</span>
        </div>
        <div className="pb-1">
          <p className="text-xl font-medium" style={{ color: sev.color }}>{w.available ? sev.label : 'Visibility unavailable'}</p>
          <p className="text-sm text-haze">{w.segment_name}{w.conditions ? `, ${w.conditions.toLowerCase()}` : ''}</p>
        </div>
        <button className="btn btn-ghost ml-auto" onClick={() => onRefresh(true)} aria-label="Refresh conditions"><RefreshCw size={16} className={weather.loading ? 'animate-spin' : ''} aria-hidden />Refresh</button>
      </div>
      {!w.available && <Notice tone="warn" className="mt-3" title="No visibility value">{w.meta?.error || 'The provider returned nothing for this location.'} FogLine will not show a made-up number.</Notice>}
      {w.available && (
        <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
          <div><dt className="text-haze">Temperature</dt><dd className="font-medium">{w.temperature_c != null ? `${w.temperature_c.toFixed(1)} °C` : '-'}</dd></div>
          <div><dt className="text-haze">Humidity</dt><dd className="font-medium">{w.relative_humidity_pct != null ? `${Math.round(w.relative_humidity_pct)} %` : '-'}</dd></div>
          <div><dt className="text-haze">Dew point</dt><dd className="font-medium">{w.dew_point_c != null ? `${w.dew_point_c.toFixed(1)} °C` : '-'}</dd></div>
          <div><dt className="text-haze">Model flags fog</dt><dd className="font-medium">{w.fog_reported_by_model == null ? '-' : w.fog_reported_by_model ? 'Yes' : 'No'}</dd></div>
        </dl>)}
      <div className="mt-3"><DataBadge meta={w.meta} /><Limitations meta={w.meta} /></div>
    </div>
  )
}
