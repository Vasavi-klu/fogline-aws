import { Link } from 'react-router-dom'
import { useApp } from '../../state/AppContext.jsx'
import { Button, EmptyState, Notice, PageHeader, Section, StatusPill } from '../../components/ui/index.jsx'

const fmt = (iso) => new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })

export default function Journeys() {
  const { journeys, trip } = useApp()
  const activeId = trip.session?.trip_id
  return (
    <>
      <PageHeader title="Journeys" intro="Journeys you have started on this device." actions={<Button variant="primary" to="/app/journeys/new">Start a journey</Button>} />
      <Notice className="mb-5">FogLine's server does not keep a list of journeys per account yet, so this list comes from this browser. Clearing site data removes it.</Notice>
      <Section flush>
        {journeys.length === 0 ? (
          <EmptyState title="No journeys yet" action={<Button variant="primary" to="/app/journeys/new">Start your first journey</Button>}>Your journeys, and what the co-pilot did during each, will be listed here.</EmptyState>
        ) : (
          <ul className="divide-y divide-kerb border-y border-kerb" data-testid="journey-list">
            {journeys.map((j) => {
              const live = j.id === activeId
              return (
                <li key={j.id}>
                  <Link to={`/app/journeys/${j.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-4 hover:bg-asphalt/60">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{j.start_segment ? `From ${j.start_segment}` : 'NH-16 journey'}</p>
                      <p className="text-sm text-haze">Started {fmt(j.started_at)}{j.contact_name ? `. Contact: ${j.contact_name}` : ''}</p>
                    </div>
                    {j.mode === 'simulated' && <StatusPill tone="info">Demo data</StatusPill>}
                    <StatusPill tone={live ? 'good' : j.ended_at ? 'mute' : 'warn'}>{live ? 'In progress' : j.ended_at ? 'Ended' : 'Not active in this tab'}</StatusPill>
                  </Link>
                </li>)
            })}
          </ul>)}
      </Section>
    </>
  )
}
