import { Link } from 'react-router-dom'
import { RefreshCw, Trash2, WifiOff } from 'lucide-react'
import { useApp } from '../../state/AppContext.jsx'
import { Button, Notice, PageHeader, Section } from '../../components/ui/index.jsx'
import { ReportForm, ReportHistory } from '../../components/app/ReportsUi.jsx'

export default function Reports() {
  const app = useApp()
  const { queue, net } = app
  return (
    <>
      <PageHeader title="Reports" intro="Tell other travellers what you see. Reports work offline and sync when signal returns." />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <Section title="New report" id="new"><ReportForm app={app} /></Section>
        <Section title="Connection and sync" id="sync">
          <p className="text-sm text-haze">Reports are stored on this device with a unique ID, then sent in order. The server ignores duplicates, so retrying is safe. Browsers do not guarantee syncing while the page is closed.</p>
          <dl className="mt-4 grid grid-cols-3 gap-4 text-sm">
            <div><dt className="text-haze">Connection</dt><dd className={`font-medium ${net.online ? 'text-mode-live' : 'text-fog-very'}`}>{net.online ? 'Online' : 'Offline'}</dd></div>
            <div><dt className="text-haze">Waiting</dt><dd className="font-medium" data-testid="pending-count">{queue.pending.length}</dd></div>
            <div><dt className="text-haze">On device</dt><dd className="font-medium">{queue.items.length}</dd></div>
          </dl>
          {queue.lastSync && <p className="mt-3 text-sm text-haze">Last sync: {queue.lastSync.synced} sent{queue.lastSync.rejected ? `, ${queue.lastSync.rejected} rejected by the server` : ''}{queue.lastSync.stoppedOffline ? ', stopped (no signal)' : ''}.</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={net.toggleSimulated} aria-pressed={net.simulatedOffline} variant={net.simulatedOffline ? 'danger' : 'default'}>
              {net.simulatedOffline ? <><RefreshCw size={16} aria-hidden />Simulate reconnect</> : <><WifiOff size={16} aria-hidden />Simulate signal drop</>}
            </Button>
            <Button onClick={() => queue.sync()} disabled={!net.online || queue.syncing || queue.pending.length === 0} loading={queue.syncing}>Sync now</Button>
          </div>
          {net.simulatedOffline && <Notice tone="warn" className="mt-4">Signal drop is simulated. Nothing leaves this device until you reconnect.</Notice>}
        </Section>
      </div>
      <Section title="History" id="hist" className="mt-6" aside={queue.items.some((i) => i.status !== 'pending') && <button className="btn btn-ghost py-1" onClick={queue.clearFinished}><Trash2 size={14} aria-hidden />Clear finished</button>}>
        <ReportHistory queue={queue} />
        <p className="mt-3 text-xs text-haze">Only reports made on this device are listed. Reports from other travellers appear as accepted or rejected evidence on <Link className="link" to="/app/stops">stops</Link>.</p>
      </Section>
    </>
  )
}
