import { useState } from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { Menu, X } from 'lucide-react'
import Brand from '../components/Brand.jsx'
import { Button } from '../components/ui/index.jsx'
import { useAuth } from '../state/AuthContext.jsx'

const links = [['/how-it-works', 'How it works'], ['/safety', 'Safety']]

export default function PublicLayout() {
  const [open, setOpen] = useState(false)
  const { status, provider } = useAuth()
  const authed = status === 'authenticated'
  const nav = ({ isActive }) => `px-3 py-2 text-sm ${isActive ? 'text-ink' : 'text-haze hover:text-ink'}`
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:bg-lamp focus:p-2 focus:text-night">Skip to content</a>
      <header className="sticky top-0 z-40 border-b border-kerb/70 bg-night/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-4 px-4">
          <Brand />
          <nav className="ml-6 hidden md:flex" aria-label="Main">{links.map(([to, l]) => <NavLink key={to} to={to} className={nav}>{l}</NavLink>)}</nav>
          <div className="ml-auto hidden items-center gap-2 md:flex">
            {authed ? <Button to="/app/dashboard" variant="primary">Open app</Button> : (<><Button to="/login" variant="ghost">Log in</Button><Button to="/signup" variant="primary">Create account</Button></>)}
          </div>
          <button className="btn btn-ghost ml-auto md:hidden" aria-expanded={open} aria-controls="mobile-nav" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen(!open)}>{open ? <X size={20} /> : <Menu size={20} />}</button>
        </div>
        {open && (
          <nav id="mobile-nav" aria-label="Mobile" className="border-t border-kerb px-4 py-3 md:hidden">
            <ul className="flex flex-col gap-1">
              {links.map(([to, l]) => <li key={to}><NavLink to={to} onClick={() => setOpen(false)} className={(s) => `block py-2 ${nav(s)}`}>{l}</NavLink></li>)}
              {authed ? <li><Button to="/app/dashboard" variant="primary" className="mt-2 w-full">Open app</Button></li> : (<><li><Button to="/login" className="mt-2 w-full">Log in</Button></li><li><Button to="/signup" variant="primary" className="w-full">Create account</Button></li></>)}
            </ul>
          </nav>)}
      </header>
      <div id="main" className="flex-1"><Outlet /></div>
      <footer className="border-t border-kerb bg-asphalt">
        <div className="mx-auto grid max-w-[1200px] gap-8 px-4 py-10 md:grid-cols-[1.4fr_1fr_1fr]">
          <div>
            <Brand tagline />
            <p className="mt-4 max-w-[46ch] text-sm text-haze">FogLine is a decision aid, not a safety-certified system. In dense fog slow down, use hazard lights, and stop only at a safe pull-off.</p>
          </div>
          <nav aria-label="Product"><p className="mb-2 font-medium">Product</p><ul className="space-y-1 text-sm text-haze"><li><Link className="hover:text-ink" to="/how-it-works">How it works</Link></li><li><Link className="hover:text-ink" to="/safety">Safety and limits</Link></li></ul></nav>
          <nav aria-label="Account"><p className="mb-2 font-medium">Account</p><ul className="space-y-1 text-sm text-haze"><li><Link className="hover:text-ink" to="/login">Log in</Link></li><li><Link className="hover:text-ink" to="/signup">Create account</Link></li></ul></nav>
        </div>
        {provider?.isDemo && <p className="border-t border-kerb px-4 py-3 text-center text-xs text-haze">This build uses demo sign-in: accounts exist only in this browser and are not secure.</p>}
      </footer>
    </div>
  )
}
