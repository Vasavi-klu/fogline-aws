import { Cloud, Wifi, WifiOff } from 'lucide-react'

export default function TopBar({ page, setPage, app }) {
  const { demo, setDemo, net } = app
  const tab = (id, label) => (
    <button key={id} onClick={() => setPage(id)} aria-current={page === id ? 'page' : undefined}
      className={`px-3 py-2 text-sm border-b-2 ${page === id ? 'border-lamp text-ink' : 'border-transparent text-haze hover:text-ink'}`}>{label}</button>
  )
  return (
    <header className="border-b border-kerb bg-asphalt">
      <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2">
        <div className="flex items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-panel bg-night border border-kerb" aria-hidden>
            <span className="block h-2.5 w-2.5 rounded-full bg-lamp" />
          </span>
          <div className="leading-none">
            <div className="font-display text-2xl font-bold tracking-wide">FogLine</div>
            <div className="text-[11px] text-haze">Your intelligent co-pilot for safer journeys through winter fog</div>
          </div>
        </div>
        <nav className="flex" aria-label="Pages">{tab('dashboard', 'Dashboard')}{tab('architecture', 'Architecture')}</nav>
        <div className="ml-auto flex flex-wrap items-center gap-3">
          <div role="group" aria-label="Data source" className="flex overflow-hidden rounded-panel border border-kerb text-sm">
            <button onClick={() => setDemo(false)} aria-pressed={!demo}
              className={`px-3 py-1.5 ${!demo ? 'bg-mode-live/20 text-mode-live' : 'text-haze hover:text-ink'}`}>Live data</button>
            <button onClick={() => setDemo(true)} aria-pressed={demo}
              className={`px-3 py-1.5 ${demo ? 'bg-mode-sim/20 text-mode-sim' : 'text-haze hover:text-ink'}`}>Demo (simulated)</button>
          </div>
          <span role="status" className={`chip ${net.online ? 'border-mode-live/50 text-mode-live' : 'border-mode-off/60 text-mode-off'}`}>
            {net.online ? <Wifi size={12} aria-hidden /> : <WifiOff size={12} aria-hidden />}
            {net.online ? 'Online' : net.simulatedOffline ? 'Signal drop (simulated)' : 'Offline'}
          </span>
          <span className="hidden items-center gap-1 text-xs text-haze md:flex"><Cloud size={12} aria-hidden />ap-south-1</span>
        </div>
      </div>
      {demo && (
        <div className="border-t border-mode-sim/30 bg-mode-sim/10 px-4 py-1 text-center text-xs text-mode-sim">
          Demo mode: fog, stops and reports are SIMULATED and labelled. Family alerts are marked as demo.
        </div>
      )}
    </header>
  )
}
