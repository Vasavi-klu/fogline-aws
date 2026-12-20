import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useApp } from '../../state/AppContext.jsx'
import { Button, EmptyState, Notice, PageHeader, Section, Stat, StatusPill } from '../../components/ui/index.jsx'
import CorridorTape from '../../components/CorridorTape.jsx'
import VisibilityPanel from '../../components/VisibilityPanel.jsx'
import CopilotConsole from '../../components/CopilotConsole.jsx'
import StopsList from '../../components/StopsList.jsx'
import AgentTrace from '../../components/AgentTrace.jsx'
import OfflinePanel from '../../components/OfflinePanel.jsx'
import LocationPanel from '../../components/LocationPanel.jsx'
import DemoPanel from '../../components/DemoPanel.jsx'
import HeartbeatPanel from '../../components/app/HeartbeatPanel.jsx'
import { SEGMENTS } from '../../utils/geo.js'
import * as userData from '../../services/userData.js'

const fmt = (iso) => (iso ? new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '-')

export default function JourneyDetail() {
  const { id } = useParams()
  const app = useApp()
  if (app.trip.session?.trip_id === id) return <LiveJourney app={app} />
  const j = userData.getJourney(app.userId, id)
  if (!j) return (
    <>
      <PageHeader title="Journey not found" />
      <EmptyState title="This journey is not on this device" action={<Button to="/app/journeys">Back to journeys</Button>}>It may have been started on another device, or its history was cleared.</EmptyState>
    </>)
  return <PastJourney j={j} app={app} />
}

function LiveJourney({ app }) {
  const { trip, pos, weather, scan, scanCorridor, refresh, stops, assist, segment, queue, net, endJourney, demo, submitReport, geo } = app
  const nav = useNavigate()
  const [confirmEnd, setConfirmEnd] = useState(false)
  const t = trip.trip
  const reportStop = (stop_id, status) => submitReport({ report_type: 'stop', stop_id, reported_status: status, segment_id: undefined })
  const end = async () => { await endJourney(); nav('/app/journeys') }
  return (
    <>
      <PageHeader title="Live co-pilot" intro={`${segment ? `Near ${segment.name} on NH-16.` : 'Outside the NH-16 corridor.'} ${demo ? 'Demo data is on.' : 'Live data is on.'}`}
        actions={confirmEnd
          ? (<><span className="self-center text-sm">End this journey?</span><Button variant="danger" onClick={end}>Yes, end journey</Button><Button onClick={() => setConfirmEnd(false)}>Keep going</Button></>)
          : <Button variant="danger" onClick={() => setConfirmEnd(true)}>End journey</Button>} />

      {(!net.online || queue.pending.length > 0) && (
        <Notice tone={net.online ? 'info' : 'warn'} className="mb-4" title={net.online ? 'Reconnected' : 'No signal'}>
          {net.online ? `${queue.pending.length} report(s) waiting to sync. ${queue.syncing ? 'Syncing now.' : 'They will sync automatically.'}` : `The co-pilot needs the network. Reports you make are saved on this device${queue.pending.length ? ` (${queue.pending.length} waiting)` : ''} and sent when signal returns.`}
        </Notice>)}

      <dl className="mb-6 grid grid-cols-2 gap-x-6 gap-y-3 border-y border-kerb py-4 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Position source">{pos ? { gps: 'Phone GPS', manual: 'Chosen on corridor', sim: 'Simulation' }[pos.source] : 'None'}</Stat>
        <Stat label="Coordinates">{pos ? `${pos.latitude.toFixed(4)}, ${pos.longitude.toFixed(4)}` : '-'}</Stat>
        <Stat label="Contact">{t?.contact ? t.contact.name : '-'}</Stat>
        <Stat label="Family alerts">{t?.consent_family_alerts ? 'Allowed' : 'Not allowed'}</Stat>
        <Stat label="Location monitoring" tone={t?.consent_location_monitoring ? 'good' : undefined}>{t?.consent_location_monitoring ? 'On' : 'Off'}</Stat>
        <Stat label="Connection" tone={net.online ? 'good' : 'bad'}>{net.online ? 'Online' : 'Offline'}</Stat>
      </dl>

      <div className="panel mb-6 overflow-x-auto p-4"><div className="min-w-[720px]"><CorridorTape position={pos} weather={weather.data} scan={scan} selectedId={geo.source === 'manual' ? geo.manualId : null}
        onSelectSegment={(sid) => { geo.setSource('manual'); geo.setManualId(sid) }} /></div></div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <CopilotConsole app={app} />
          <VisibilityPanel weather={weather} onRefresh={refresh} onScan={() => scanCorridor(SEGMENTS)} />
          <StopsList stops={stops} position={pos} visibility={weather.data} onReport={reportStop} />
        </div>
        <div className="space-y-6">
          <AgentTrace result={assist.result} />
          <Section title="Heartbeat and dead-man's switch" id="hb"><HeartbeatPanel trip={trip} /></Section>
          <OfflinePanel app={app} />
          <details className="panel p-4"><summary className="cursor-pointer panel-title">Position source</summary><div className="mt-3"><LocationPanel app={app} /></div></details>
          {demo && <details className="panel p-4"><summary className="cursor-pointer panel-title">Demo tools</summary><div className="mt-3"><DemoPanel app={app} /></div></details>}
        </div>
      </div>
    </>
  )
}

function PastJourney({ j, app }) {
  const { endJourney } = app
  const [closed, setClosed] = useState(false)
  const stale = !j.ended_at && !closed
  return (
    <>
      <PageHeader title={j.start_segment ? `Journey from ${j.start_segment}` : 'NH-16 journey'} intro={`Started ${fmt(j.started_at)}${j.ended_at ? `, ended ${fmt(j.ended_at)}` : ''}.`}
        actions={<Button to="/app/journeys">All journeys</Button>} />
      {stale && (
        <Notice tone="warn" className="mb-5" title="This journey is not active in this tab">
          The secure journey token lives only in the tab that started it, so this tab cannot control it. The server stops monitoring on its own if heartbeats stop.
          <div className="mt-2"><Button onClick={() => { app.refreshUserData(); userData.updateJourney(app.userId, j.id, { ended_at: new Date().toISOString() }); setClosed(true) }}>Mark as ended on this device</Button></div>
        </Notice>)}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <Section title="Summary" id="sum">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
            <Stat label="Data">{j.mode === 'simulated' ? 'Demo (simulated)' : 'Live'}</Stat>
            <Stat label="Contact">{j.contact_name || '-'} {j.contact_email_masked ? `(${j.contact_email_masked})` : ''}</Stat>
            <Stat label="Family alerts">{j.consent_family_alerts ? 'Agreed' : 'Not agreed'}</Stat>
            <Stat label="Location monitoring">{j.consent_location_monitoring ? 'Agreed' : 'Not agreed'}</Stat>
            <Stat label="Email subscription">{j.subscription ? String(j.subscription).replaceAll('_', ' ') : '-'}</Stat>
          </dl>
        </Section>
        <Section title="Co-pilot requests" id="ev">
          {(j.events || []).length === 0 ? <EmptyState title="No co-pilot requests">Nothing was asked during this journey.</EmptyState> : (
            <ul className="divide-y divide-kerb border-y border-kerb">
              {j.events.map((e, i) => (
                <li key={i} className="py-3"><p className="font-medium">{e.text}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-haze">{fmt(e.at)}
                    <StatusPill tone={e.orchestrator?.startsWith('strands') ? 'good' : 'warn'}>{e.orchestrator?.startsWith('strands') ? 'Agent' : 'Fixed pipeline'}</StatusPill>
                    {e.alert && <StatusPill tone={e.alert === 'sent' ? 'good' : 'mute'}>Alert: {e.alert.replaceAll('_', ' ')}</StatusPill>}</p>
                  {e.tools?.length > 0 && <p className="mt-1 text-xs text-haze">Tools run: {e.tools.join(', ')}</p>}</li>))}
            </ul>)}
        </Section>
      </div>
    </>
  )
}
