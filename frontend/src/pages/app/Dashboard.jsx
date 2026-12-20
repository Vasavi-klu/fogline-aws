import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { useApp } from '../../state/AppContext.jsx'
import { Button, EmptyState, PageHeader, Section, StatusPill } from '../../components/ui/index.jsx'
import Conditions from '../../components/app/Conditions.jsx'
import StopPreview from '../../components/app/StopPreview.jsx'
import AlertHistory from '../../components/app/AlertHistory.jsx'
import CorridorTape from '../../components/CorridorTape.jsx'
import { ReportHistory } from '../../components/app/ReportsUi.jsx'
import { ageText } from '../../utils/format.js'

const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening' }

export default function Dashboard() {
  const app = useApp()
  const { user, trip, weather, stops, pos, segment, scan, refresh, alertLog, queue, contacts, demo } = app
  const active = trip.session
  const dm = trip.trip?.deadman_status
  return (
    <>
      <PageHeader title={`${greeting()}, ${(user.name || '').split(' ')[0] || 'traveller'}`}
        intro={active ? `A journey is in progress${segment ? ` near ${segment.name}` : ''}.` : 'No journey in progress. Start one when you set off, and FogLine will watch conditions with you.'}
        actions={active ? <Button variant="primary" to={`/app/journeys/${active.trip_id}`}>Open co-pilot</Button> : <Button variant="primary" to="/app/journeys/new">Start a journey</Button>} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <Section title="Conditions near you" id="cond" aside={segment ? `${segment.name}, NH-16` : 'Outside the NH-16 corridor'}>
          <Conditions weather={weather} onRefresh={refresh} position={pos} />
        </Section>
        <Section title="Journey" id="jrny">
          {active ? (
            <dl className="space-y-3 text-sm">
              <div><dt className="text-haze">Status</dt><dd className="font-medium text-mode-live">In progress</dd></div>
              <div><dt className="text-haze">Dead-man's switch</dt><dd className="font-medium">{dm ? dm.replaceAll('_', ' ') : 'starting'}</dd></div>
              <div><dt className="text-haze">Last heartbeat</dt><dd className="font-medium">{trip.hb.lastOkAt ? ageText(trip.hb.lastOkAt) : '-'}</dd></div>
              <Link className="link inline-flex items-center gap-1" to={`/app/journeys/${active.trip_id}`}>Open co-pilot <ArrowRight size={14} aria-hidden /></Link>
            </dl>
          ) : (
            <EmptyState title="Not on a journey">Choose who is waiting for you and what you agree to share, then start from the button above.</EmptyState>)}
        </Section>
      </div>

      <Section flush className="mt-6" title="NH-16 corridor" id="cor" aside={demo ? 'Simulated position' : undefined}>
        <div className="panel overflow-x-auto p-4"><div className="min-w-[720px]"><CorridorTape position={pos} weather={weather.data} scan={scan} /></div></div>
      </Section>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Section title="Safe stops nearby" id="stops"><StopPreview stops={stops} /></Section>
        <Section title="Family safety" id="fam" aside={<Link className="link" to="/app/family">Manage</Link>}>
          {contacts.length === 0 ? (
            <EmptyState title="No trusted contact yet" action={<Button to="/app/family">Add a contact</Button>}>Add someone to notify so you can use family alerts on a journey.</EmptyState>
          ) : (
            <ul className="divide-y divide-kerb border-y border-kerb">
              {contacts.slice(0, 3).map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-2 py-2.5"><span className="font-medium">{c.name}</span><span className="text-sm text-haze">{c.email}</span>
                  <span className="ml-auto"><StatusPill tone={c.subscription ? 'warn' : 'mute'}>{c.subscription ? 'Confirmation requested' : 'Not used yet'}</StatusPill></span></li>))}
            </ul>)}
        </Section>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Section title="Recent reports" id="rep" aside={<Link className="link" to="/app/reports">All reports</Link>}>
          {queue.items.length ? <ReportHistory queue={{ items: queue.items.slice(-3) }} /> : <EmptyState title="No reports yet" action={<Button to="/app/reports">Make a report</Button>}>Tell other travellers what you see on the road.</EmptyState>}
        </Section>
        <Section title="Recent alerts" id="al" aside={<Link className="link" to="/app/family">History</Link>}>
          <AlertHistory alerts={alertLog} limit={3} />
        </Section>
      </div>
    </>
  )
}
