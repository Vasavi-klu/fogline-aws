import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { ClipboardList, LayoutDashboard, LogOut, MapPin, Radio, Route, Settings, Users, Wifi, WifiOff } from 'lucide-react'
import Brand from '../components/Brand.jsx'
import { AppProvider, useApp } from '../state/AppContext.jsx'
import { useAuth } from '../state/AuthContext.jsx'

export const NAV = [
  { to: '/app/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/app/journeys', label: 'Journeys', icon: Route },
  { to: '/app/stops', label: 'Stops', icon: MapPin },
  { to: '/app/family', label: 'Family', icon: Users },
  { to: '/app/reports', label: 'Reports', icon: ClipboardList },
  { to: '/app/settings', label: 'Settings', icon: Settings },
]

function StatusStrip() {
  const { demo, setDemo, net, user } = useApp()
  const { signOut, provider } = useAuth()
  const navigate = useNavigate()
  const out = async () => { await signOut(); navigate('/', { replace: true }) }
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-kerb bg-asphalt/80 px-4 py-2 lg:px-8">
      <div className="lg:hidden"><Brand to="/app/dashboard" /></div>
      <div role="group" aria-label="Data source" className="ml-auto flex overflow-hidden rounded-panel border border-kerb text-sm lg:ml-0">
        <button onClick={() => setDemo(false)} aria-pressed={!demo} className={`px-3 py-1.5 ${!demo ? 'bg-mode-live/20 text-mode-live' : 'text-haze hover:text-ink'}`}>Live data</button>
        <button onClick={() => setDemo(true)} aria-pressed={demo} className={`px-3 py-1.5 ${demo ? 'bg-mode-sim/20 text-mode-sim' : 'text-haze hover:text-ink'}`}>Demo data</button>
      </div>
      <span role="status" className={`chip ${net.online ? 'border-mode-live/50 text-mode-live' : 'border-mode-off/60 text-mode-off'}`}>
        {net.online ? <Wifi size={12} aria-hidden /> : <WifiOff size={12} aria-hidden />}
        {net.online ? 'Online' : net.simulatedOffline ? 'Signal drop (simulated)' : 'Offline'}
      </span>
      <div className="ml-auto flex items-center gap-2 text-sm">
        <span className="hidden text-haze sm:inline" title={provider?.isDemo ? 'Demo account, stored on this device only' : undefined}>{user.name}{provider?.isDemo ? ' (demo)' : ''}</span>
        <button className="btn btn-ghost py-1" onClick={out} aria-label="Log out"><LogOut size={16} aria-hidden /><span className="hidden sm:inline">Log out</span></button>
      </div>
    </div>
  )
}

function JourneyBanner() {
  const { trip, segment, demo } = useApp()
  if (!trip.session) return null
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-lamp/40 bg-lamp/10 px-4 py-2 text-sm lg:px-8">
      <Radio size={14} className="text-lamp" aria-hidden />
      <span>Journey in progress{segment ? ` near ${segment.name}` : ''}{demo ? ' (demo data)' : ''}.</span>
      <Link className="link" to={`/app/journeys/${trip.session.trip_id}`}>Open co-pilot</Link>
    </div>
  )
}

function Shell() {
  const { demo } = useApp()
  const item = ({ isActive }) => `flex items-center gap-3 rounded-panel px-3 py-2 text-sm ${isActive ? 'bg-tarmac text-ink' : 'text-haze hover:bg-tarmac/60 hover:text-ink'}`
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[232px_minmax(0,1fr)]">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:bg-lamp focus:p-2 focus:text-night">Skip to content</a>
      <aside className="sticky top-0 hidden h-screen flex-col border-r border-kerb bg-asphalt p-4 lg:flex">
        <Brand to="/app/dashboard" tagline />
        <nav aria-label="Application" className="mt-8 flex flex-col gap-1">
          {NAV.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} className={item}><Icon size={18} aria-hidden />{label}</NavLink>)}
        </nav>
        <p className="mt-auto text-xs text-haze">Decision aid only. In dense fog slow down and stop only at a safe pull-off.</p>
      </aside>
      <div className="flex min-w-0 flex-col pb-20 lg:pb-0">
        <StatusStrip />
        {demo && <p className="border-b border-mode-sim/30 bg-mode-sim/10 px-4 py-1 text-center text-xs text-mode-sim lg:px-8">Demo data is on: fog, stops and reports are simulated and labelled. Family emails are marked as demo.</p>}
        <JourneyBanner />
        <main id="main" className="mx-auto w-full max-w-[1240px] flex-1 px-4 py-6 lg:px-8 lg:py-8"><Outlet /></main>
      </div>
      <nav aria-label="Application (mobile)" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-6 border-t border-kerb bg-asphalt pb-[env(safe-area-inset-bottom)] lg:hidden">
        {NAV.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} className={({ isActive }) => `flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[11px] ${isActive ? 'text-lamp' : 'text-haze'}`}>
            <Icon size={20} aria-hidden />{label}
          </NavLink>))}
      </nav>
    </div>
  )
}

export default function AppLayout() {
  const { user } = useAuth()
  return <AppProvider key={user.id}><Shell /></AppProvider>
}
