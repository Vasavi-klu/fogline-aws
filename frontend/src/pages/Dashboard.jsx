import CorridorTape from '../components/CorridorTape.jsx'
import VisibilityPanel from '../components/VisibilityPanel.jsx'
import CopilotConsole from '../components/CopilotConsole.jsx'
import StopsList from '../components/StopsList.jsx'
import AgentTrace from '../components/AgentTrace.jsx'
import OfflinePanel from '../components/OfflinePanel.jsx'
import FamilyPanel from '../components/FamilyPanel.jsx'
import DemoPanel from '../components/DemoPanel.jsx'
import LocationPanel from '../components/LocationPanel.jsx'
import { SEGMENTS } from '../utils/geo.js'

export default function Dashboard({ app }) {
  const { pos, weather, scan, scanCorridor, refresh, stops, assist, segment, geo, submitReport, demo } = app
  const reportStop = (stop_id, status) => submitReport({ report_type: 'stop', stop_id, reported_status: status, segment_id: undefined, note: undefined })
  return (
    <main className="mx-auto max-w-[1400px] space-y-4 px-4 py-4">
      <section className="panel p-4" aria-labelledby="cor-h">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="cor-h" className="panel-title">NH-16 corridor</h2>
          <span className="text-sm text-haze">{segment ? `Near ${segment.name}` : 'Outside the corridor'}{demo ? ' · simulated position and fog' : ''}</span>
        </div>
        <CorridorTape position={pos} weather={weather.data} scan={scan} selectedId={geo.source === 'manual' ? geo.manualId : null}
          onSelectSegment={(id) => { geo.setSource('manual'); geo.setManualId(id) }} />
      </section>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <VisibilityPanel weather={weather} onRefresh={refresh} onScan={() => scanCorridor(SEGMENTS)} />
          <CopilotConsole app={app} />
          <StopsList stops={stops} position={pos} visibility={weather.data} onReport={reportStop} />
        </div>
        <div className="space-y-4">
          <AgentTrace result={assist.result} />
          <FamilyPanel app={app} />
          <OfflinePanel app={app} />
          <LocationPanel app={app} />
          <DemoPanel app={app} />
        </div>
      </div>
    </main>
  )
}
