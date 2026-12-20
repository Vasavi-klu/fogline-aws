import { useMemo, useState } from 'react'
import { useApp } from '../../state/AppContext.jsx'
import { PageHeader, Notice, Section, CheckField } from '../../components/ui/index.jsx'
import StopsList from '../../components/StopsList.jsx'
import LocationPanel from '../../components/LocationPanel.jsx'
import { RefreshCw } from 'lucide-react'

const CATS = [['all', 'All'], ['petrol_pump', 'Petrol pumps'], ['restaurant', 'Food'], ['shelter', 'Shelter'], ['rest_stop', 'Rest stops']]

export default function Stops() {
  const app = useApp()
  const { stops, weather, pos, refresh, submitReport, net } = app
  const [cat, setCat] = useState('all')
  const [hideBad, setHideBad] = useState(false)
  const filtered = useMemo(() => {
    const d = stops.data
    if (!d?.available) return stops
    const list = d.stops.filter((s) => (cat === 'all' || s.category === cat) && !(hideBad && ['closed', 'stale', 'unknown'].includes(s.verification)))
    return { ...stops, data: { ...d, stops: list } }
  }, [stops, cat, hideBad])
  const report = (stop_id, status) => submitReport({ report_type: 'stop', stop_id, reported_status: status, segment_id: undefined })
  return (
    <>
      <PageHeader title="Nearby stops" intro="Petrol pumps, food and shelter near your position, each labelled by how it was verified."
        actions={<button className="btn" onClick={() => refresh(true)}><RefreshCw size={16} className={stops.loading ? 'animate-spin' : ''} aria-hidden />Refresh</button>} />
      {!net.online && <Notice tone="warn" className="mb-4" title="Offline">Showing the last stops loaded. Reports you make are saved and sent when signal returns.</Notice>}
      <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-3">
        <div role="group" aria-label="Category" className="flex flex-wrap gap-2">
          {CATS.map(([k, l]) => <button key={k} aria-pressed={cat === k} onClick={() => setCat(k)} className={`btn py-1.5 ${cat === k ? 'border-lamp text-lamp' : ''}`}>{l}</button>)}
        </div>
        <CheckField id="hide-bad" checked={hideBad} onChange={(e) => setHideBad(e.target.checked)}>Hide closed, stale and unknown</CheckField>
      </div>
      <StopsList stops={filtered} position={pos} visibility={weather.data} onReport={report} />
      <details className="panel mt-6 p-4"><summary className="cursor-pointer panel-title">Change position</summary><div className="mt-3"><LocationPanel app={app} /></div></details>
    </>
  )
}
