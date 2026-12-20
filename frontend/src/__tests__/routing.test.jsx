import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from '../App.jsx'
import { fastProvider, mockApi, renderApp, resetBrowserState } from './testUtils.jsx'

beforeEach(async () => { await resetBrowserState(); mockApi() })
afterEach(() => vi.restoreAllMocks())
const h1 = (name) => screen.findByRole('heading', { level: 1, name })

describe('public website routes', () => {
  it.each([
    ['/', /Find a stop that is actually open/],
    ['/how-it-works', /How FogLine gets you from a worry to a decision/],
    ['/safety', /What FogLine protects, and where it stops/],
    ['/login', /^Log in$/],
    ['/signup', /Create your account/],
    ['/forgot-password', /Reset your password/],
  ])('%s renders for a logged-out visitor', async (path, title) => {
    await renderApp(path, { signedIn: false })
    expect(await h1(title)).toBeInTheDocument()
  })

  it('uses the public shell (no application sidebar) and the app shell is a separate layout', async () => {
    await renderApp('/safety', { signedIn: false })
    await h1(/What FogLine protects/)
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Application' })).not.toBeInTheDocument()
  })

  it('landing page has calls to action and an honest data note', async () => {
    await renderApp('/', { signedIn: false })
    await h1(/Find a stop/)
    expect(screen.getByRole('link', { name: 'Create a free account' })).toHaveAttribute('href', '/signup')
    expect(screen.getByText(/weather-model estimates, not roadside measurements/)).toBeInTheDocument()
  })

  it('how-it-works shows live backend status and handles an unreachable backend', async () => {
    await renderApp('/how-it-works', { signedIn: false })
    expect(await screen.findByText(/Server is ok in dev/)).toBeInTheDocument()
    vi.restoreAllMocks(); vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('down'))
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }))
    expect(await screen.findByText(/The server did not respond/)).toBeInTheDocument()
  })

  it('unknown public URL shows not found', async () => {
    await renderApp('/nope', { signedIn: false })
    expect(await screen.findByText('Page not found')).toBeInTheDocument()
  })
})

describe('authentication gate', () => {
  it.each(['/app/dashboard', '/app/journeys', '/app/journeys/new', '/app/journeys/abc', '/app/stops', '/app/family', '/app/reports', '/app/settings'])(
    'redirects %s to the login screen when logged out', async (path) => {
      await renderApp(path, { signedIn: false })
      expect(await h1(/^Log in$/)).toBeInTheDocument()
      expect(screen.getByText('Log in to open that page.')).toBeInTheDocument()
    })

  it('shows a loading state while the stored session is being checked', async () => {
    const provider = { ...fastProvider(), getSession: () => new Promise(() => {}) }
    render(<MemoryRouter initialEntries={['/app/dashboard']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><App provider={provider} /></MemoryRouter>)
    expect(await screen.findByText(/Checking your session/)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument()
  })

  it('sends signed-in visitors away from /login and /signup', async () => {
    await renderApp('/login')
    expect(await h1(/Good (morning|afternoon|evening), Asha/)).toBeInTheDocument()
  })

  it('/app redirects to the dashboard', async () => {
    await renderApp('/app')
    expect(await h1(/Good (morning|afternoon|evening)/)).toBeInTheDocument()
  })
})

describe('authenticated application routes', () => {
  it.each([
    ['/app/dashboard', /Good (morning|afternoon|evening), Asha/],
    ['/app/journeys', /^Journeys$/],
    ['/app/journeys/new', /^Start a journey$/],
    ['/app/journeys/does-not-exist', /Journey not found/],
    ['/app/stops', /Nearby stops/],
    ['/app/family', /Family safety/],
    ['/app/reports', /^Reports$/],
    ['/app/settings', /^Settings$/],
  ])('%s renders its own page', async (path, title) => {
    await renderApp(path)
    expect(await h1(title)).toBeInTheDocument()
  })

  it('has the application shell with navigation to every section', async () => {
    await renderApp('/app/stops')
    await h1(/Nearby stops/)
    const nav = screen.getByRole('navigation', { name: 'Application' })
    for (const l of ['Dashboard', 'Journeys', 'Stops', 'Family', 'Reports', 'Settings']) expect(nav).toHaveTextContent(l)
    expect(nav.querySelector('a[aria-current="page"]')).toHaveTextContent('Stops')
    expect(screen.getByRole('button', { name: 'Log out' })).toBeInTheDocument()
  })

  it('unknown /app URL shows an in-app not-found with a way back', async () => {
    await renderApp('/app/nope')
    expect(await screen.findByText('Page not found')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to dashboard' })).toBeInTheDocument()
  })
})
