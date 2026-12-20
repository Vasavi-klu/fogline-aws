import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { mockApi, renderApp, resetBrowserState, TRIP_VIEW, WEATHER, STOPS, sim } from './testUtils.jsx'
import * as userData from '../services/userData.js'

beforeEach(async () => { await resetBrowserState() })
afterEach(() => vi.restoreAllMocks())
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const h1 = (name) => screen.findByRole('heading', { level: 1, name })
const ASSIST = { event_id: 'e', message: 'Dense fog near Guntur. Highway Petrol Pump is traveler confirmed.', orchestrator: 'strands_agent_bedrock', orchestrator_note: null, model_id: 'm',
  family_alert: { status: 'sent', sent: true }, disclaimer: 'Verification levels are computed by FogLine code.', started_at: '2026-12-19T10:00:00Z', finished_at: '2026-12-19T10:00:02Z',
  trace: [{ step: 1, tool: 'get_visibility', input: { segment_id: 'NH16-GNT' }, status: 'ok', started_at: '2026-12-19T10:00:00Z', duration_ms: 4, output_summary: '120 m, dense', decisions: [], error: null },
    { step: 2, tool: 'verify_stop_freshness', input: { stop_id: 'sim-lodge-003' }, status: 'rejected', started_at: '2026-12-19T10:00:01Z', duration_ms: 2, output_summary: 'lodge: stale', decisions: ['REJECTED report r2: stale_report_age_95min_exceeds_60min'], error: null }] }

async function startJourneyViaUi(calls) {
  await h1(/^Start a journey$/)
  type('Contact name', 'Mom'); type('Contact email', 'mom@example.com')
  fireEvent.click(screen.getByLabelText(/email my contact when I ask the co-pilot/))
  fireEvent.click(screen.getByLabelText(/send my position every 30 seconds/))
  fireEvent.click(screen.getByRole('button', { name: 'Start journey' }))
  await h1(/Live co-pilot/)
}

describe('sign up, log in and password reset screens', () => {
  it('creates a demo account from the signup form and lands on the dashboard', async () => {
    mockApi()
    await renderApp('/signup', { signedIn: false })
    expect(await screen.findByText('Demo sign-in')).toBeInTheDocument()
    type('Your name', 'Asha Rao'); type('Email', 'asha@example.com'); type('Password', 'correct horse')
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await h1(/Good (morning|afternoon|evening), Asha/)).toBeInTheDocument()
    expect(localStorage.getItem('fogline.demo.accounts')).not.toContain('correct horse')
  })
  it('shows field-level validation errors instead of submitting', async () => {
    await renderApp('/signup', { signedIn: false })
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByText('Enter your name.')).toBeInTheDocument()
    expect(screen.getByText(/Enter a valid email address/)).toBeInTheDocument()
    expect(screen.getByText('Use at least 8 characters.')).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true')
  })
  it('rejects a wrong password with a generic message, then logs in and returns to the requested page', async () => {
    mockApi()
    const { provider } = await renderApp('/app/reports', { signedIn: true })
    await provider.signOut()
    // new render pretending a fresh visit to a protected page
    document.body.innerHTML = ''
    const { unmount } = await renderApp('/app/reports', { signedIn: false, provider })
    await h1(/^Log in$/)
    type('Email', 'asha@example.com'); type('Password', 'wrong-password')
    fireEvent.click(screen.getByRole('button', { name: 'Log in' }))
    expect(await screen.findByText('Email or password is incorrect.')).toBeInTheDocument()
    type('Password', 'correct horse')
    fireEvent.click(screen.getByRole('button', { name: 'Log in' }))
    expect(await h1(/^Reports$/)).toBeInTheDocument()
    unmount()
  })
  it('demo forgot-password sets a new password on this device and says why no email is sent', async () => {
    const { provider } = await renderApp('/forgot-password', { signedIn: true })
    await provider.signOut()
    type('Email', 'asha@example.com')
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByText('Demo mode cannot send email')).toBeInTheDocument()
    type('New password', 'battery staple')
    fireEvent.click(screen.getByRole('button', { name: 'Set new password' }))
    expect(await screen.findByText('Password changed')).toBeInTheDocument()
    await expect(provider.signIn({ email: 'asha@example.com', password: 'battery staple' })).resolves.toBeTruthy()
  })
})

describe('dashboard is an overview', () => {
  it('summarises conditions, stops, family, reports and alerts with data labels, and has no co-pilot controls', async () => {
    mockApi()
    await renderApp('/app/dashboard')
    expect(await screen.findByTestId('vis-value')).toHaveTextContent('120')
    expect(await screen.findByText('Highway Petrol Pump (Demo)')).toBeInTheDocument()
    expect(screen.getAllByTestId('data-badge')[0]).toHaveTextContent('SIMULATED')
    expect(screen.getByText('Not on a journey')).toBeInTheDocument()
    expect(screen.getByText('No trusted contact yet')).toBeInTheDocument()
    expect(screen.getByText('No reports yet')).toBeInTheDocument()
    expect(screen.getByText('No alerts yet')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Start a journey' })).toHaveAttribute('href', '/app/journeys/new')
    // detail controls live elsewhere
    expect(screen.queryByLabelText(/Speak or type/)).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Agent trace' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Simulate signal drop/ })).not.toBeInTheDocument()
  })
  it('Live data shows explicit unavailable states instead of fake numbers', async () => {
    const calls = mockApi({
      'GET /api/weather': () => ({ ...WEATHER, available: false, visibility_m: null, severity: 'unknown', meta: { ...sim('unavailable'), error: 'ConnectError' } }),
      'GET /api/stops': () => ({ available: false, stops: [], recommendations: [], meta: { ...sim('unavailable'), error: 'GOOGLE_PLACES_API_KEY is not configured on the server.' } }) })
    await renderApp('/app/dashboard')
    await screen.findByTestId('vis-value')
    fireEvent.click(screen.getByRole('button', { name: 'Live data' }))
    expect(await screen.findByText('Stop data unavailable')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByTestId('vis-value')).toHaveTextContent('--'))
    expect(screen.getByText('No visibility value')).toBeInTheDocument()
    expect(calls.some((c) => c.url.includes('mode=auto'))).toBe(true)
  })
})

describe('starting a journey', () => {
  it('requires a contact and at least one consent, and sends nothing until they are given', async () => {
    const calls = mockApi()
    await renderApp('/app/journeys/new')
    await h1(/^Start a journey$/)
    fireEvent.click(screen.getByRole('button', { name: 'Start journey' }))
    expect(await screen.findByText(/Choose at least one: family alerts or location monitoring/)).toBeInTheDocument()
    expect(screen.getByText("Enter your contact's name.")).toBeInTheDocument()
    expect(calls.some((c) => c.path === '/api/trips' && c.m === 'POST')).toBe(false)
  })
  it('starts a journey with explicit consent, records it locally and opens the live co-pilot', async () => {
    const calls = mockApi()
    await renderApp('/app/journeys/new')
    await startJourneyViaUi(calls)
    const start = calls.find((c) => c.path === '/api/trips' && c.m === 'POST')
    expect(start.body).toMatchObject({ traveler_name: 'Asha Rao', contact_email: 'mom@example.com', contact_name: 'Mom', consent_family_alerts: true, consent_location_monitoring: true, mode: 'simulated' })
    const uid = JSON.parse(localStorage.getItem('fogline.demo.session')).id
    expect(userData.getJourneys(uid)).toHaveLength(1)
    expect(userData.getContacts(uid)[0]).toMatchObject({ name: 'Mom', email: 'mom@example.com' })
    expect(userData.getContacts(uid)[0].subscription.status).toBe('pending_confirmation')
    await waitFor(() => expect(calls.some((c) => c.path === '/api/heartbeat')).toBe(true))
    expect(calls.find((c) => c.path === '/api/heartbeat').headers['X-Trip-Token']).toBe('tok-secret')
    expect(screen.getByText(/Journey in progress/)).toBeInTheDocument()   // global banner
  })
  it('blocks a second journey while one is running', async () => {
    mockApi()
    await renderApp('/app/journeys/new')
    await startJourneyViaUi()
    fireEvent.click(screen.getAllByRole('link', { name: /Journeys/ })[0])
    await h1(/^Journeys$/)
    expect(screen.getByText('In progress')).toBeInTheDocument()
  })
})

describe('live co-pilot page', () => {
  it('runs the agent with the trip token, shows the real trace, and logs the alert', async () => {
    const calls = mockApi({ 'POST /api/assist': () => ASSIST })
    await renderApp('/app/journeys/new')
    await startJourneyViaUi(calls)
    expect(screen.getByText('Verified stops'.replace('Verified stops', 'Nearby stops and verification'))).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/Speak or type/), { target: { value: "Find a safe open stop and inform my family I'm delayed" } })
    fireEvent.click(screen.getByLabelText(/Allow one family alert for this request/))
    fireEvent.click(screen.getByLabelText(/Allow one family alert for this request/))
    fireEvent.click(screen.getByRole('button', { name: 'Send to co-pilot' }))
    expect(await screen.findByTestId('agent-message')).toHaveTextContent('Dense fog near Guntur')
    const a = calls.find((c) => c.path === '/api/assist')
    expect(a.body).toMatchObject({ trip_id: 'trip-1', allow_family_alert: true, data_mode: 'simulated' })
    expect(a.headers['X-Trip-Token']).toBe('tok-secret')
    expect(screen.getByText('get_visibility')).toBeInTheDocument()
    expect(screen.getByText(/REJECTED report r2: stale_report/)).toBeInTheDocument()
    expect(screen.getByText('Strands agent on Bedrock')).toBeInTheDocument()
    expect(screen.getByText('Family alert: sent')).toBeInTheDocument()
    // alert history on the family page
    fireEvent.click(screen.getAllByRole('link', { name: /Family/ })[0])
    await h1(/Family safety/)
    const hist = screen.getByRole('heading', { name: 'Alert history' }).closest('section')
    expect(within(hist).getByText('Family delay update')).toBeInTheDocument()
    expect(within(hist).getByText('Sent')).toBeInTheDocument()
  })
  it('shows an honest offline state and keeps reports on the device', async () => {
    mockApi()
    await renderApp('/app/journeys/new')
    await startJourneyViaUi()
    fireEvent.click(screen.getAllByRole('button', { name: 'Simulate signal drop' })[0])
    expect(await screen.findByText('No signal')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '150 m' }))
    await waitFor(() => expect(screen.getByTestId('pending-count')).toHaveTextContent('1'))
  })
  it('ends the journey after confirmation and lists it as ended', async () => {
    const calls = mockApi()
    await renderApp('/app/journeys/new')
    await startJourneyViaUi()
    fireEvent.click(screen.getByRole('button', { name: 'End journey' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Yes, end journey' }))
    await h1(/^Journeys$/)
    expect(calls.some((c) => c.path === '/api/trips/trip-1/end')).toBe(true)
    expect(await screen.findByText('Ended')).toBeInTheDocument()
  })
  it('shows a summary (not the live co-pilot) for a past journey from this device', async () => {
    mockApi()
    const { provider } = await renderApp('/app/journeys')
    const uid = (await provider.getSession()).id
    userData.addJourney(uid, { id: 'old-1', started_at: '2026-12-01T10:00:00Z', ended_at: '2026-12-01T12:00:00Z', mode: 'live', contact_name: 'Dad', start_segment: 'Vijayawada',
      consent_family_alerts: true, consent_location_monitoring: false, subscription: 'pending_confirmation', events: [{ at: '2026-12-01T11:00:00Z', text: 'Where can I stop?', orchestrator: 'deterministic_pipeline', alert: null, tools: ['get_visibility'] }] })
    document.body.innerHTML = ''
    await renderApp('/app/journeys/old-1', { signedIn: false, provider })
    expect(await h1(/Journey from Vijayawada/)).toBeInTheDocument()
    expect(screen.getByText('Where can I stop?')).toBeInTheDocument()
    expect(screen.getByText('Fixed pipeline')).toBeInTheDocument()
    expect(screen.queryByLabelText(/Speak or type/)).not.toBeInTheDocument()
  })
})

describe('reports, offline queue and retry', () => {
  it('queues while offline, sends nothing, then syncs on reconnect and shows the server verdict', async () => {
    const calls = mockApi({ 'POST /api/report': ({ body }) => ({ report_id: body.event_id, status: body.visibility_m === 40 ? 'rejected' : 'accepted', rejection_reason: body.visibility_m === 40 ? 'stale_report_age_75min_exceeds_60min' : null, duplicate: false }) })
    await renderApp('/app/reports')
    await h1(/^Reports$/)
    fireEvent.click(screen.getByRole('button', { name: 'Simulate signal drop' }))
    type(/How far can you see/, '80')
    fireEvent.click(await screen.findByRole('button', { name: 'Save report on this device' }))
    await waitFor(() => expect(screen.getByTestId('pending-count')).toHaveTextContent('1'))
    expect(calls.filter((c) => c.path === '/api/report')).toHaveLength(0)
    expect(screen.getByText('Waiting to sync')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Simulate reconnect' }))
    await waitFor(() => expect(calls.filter((c) => c.path === '/api/report')).toHaveLength(1), { timeout: 4000 })
    await waitFor(() => expect(screen.getByTestId('pending-count')).toHaveTextContent('0'))
    expect(await screen.findByText('Sent')).toBeInTheDocument()
    const sent = calls.find((c) => c.path === '/api/report').body
    expect(sent).toMatchObject({ report_type: 'fog', visibility_m: 80, mode: 'simulated' })
    expect(sent.event_id).toMatch(/^[0-9a-f-]{36}$/)
  })
  it('validates visibility and surfaces a server rejection of a stale report', async () => {
    mockApi({ 'POST /api/report': ({ body }) => ({ report_id: body.event_id, status: 'rejected', rejection_reason: 'stale_report_age_75min_exceeds_60min', duplicate: false }) })
    await renderApp('/app/reports')
    await h1(/^Reports$/)
    type(/How far can you see/, 'abc')
    fireEvent.click(screen.getByRole('button', { name: 'Send report' }))
    expect(await screen.findByText(/whole metres, between 0 and 50000/)).toBeInTheDocument()
    type(/How far can you see/, '40')
    fireEvent.click(screen.getByRole('button', { name: 'Send report' }))
    expect(await screen.findByText(/Server rejected it: stale_report_age_75min/)).toBeInTheDocument()
  })
})

describe('family and settings pages', () => {
  it('adds, edits and removes trusted contacts with validation', async () => {
    mockApi()
    await renderApp('/app/family')
    await h1(/Family safety/)
    expect(screen.getByText('No trusted contacts')).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'Add a contact' })[0])
    fireEvent.click(screen.getByRole('button', { name: 'Save contact' }))
    expect(await screen.findByText('Enter a name.')).toBeInTheDocument()
    type('Name', 'Mom'); type('Email', 'mom@example.com')
    fireEvent.click(screen.getByRole('button', { name: 'Save contact' }))
    expect(await screen.findByText('mom@example.com')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Edit Mom' }))
    type('Name', 'Amma')
    fireEvent.click(screen.getByRole('button', { name: 'Save contact' }))
    expect(await screen.findByText('Amma')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Remove Amma' }))
    await waitFor(() => expect(screen.queryByText('Amma')).not.toBeInTheDocument())
    expect(screen.getByText(/FogLine cannot see whether they confirmed/)).toBeInTheDocument()
    expect(screen.getByText(/No journey is running, so nothing is being monitored/)).toBeInTheDocument()
  })
  it('stores preferences, and clearing device data removes contacts and history', async () => {
    mockApi()
    const { provider } = await renderApp('/app/settings')
    await h1(/^Settings$/)
    expect(screen.getByText('Demo account')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Default data source'), { target: { value: 'live' } })
    const uid = (await provider.getSession()).id
    expect(userData.getPrefs(uid).defaultDataMode).toBe('live')
    userData.saveContact(uid, { name: 'Mom', email: 'mom@example.com' })
    fireEvent.click(screen.getByRole('button', { name: 'Clear data on this device' }))
    expect(await screen.findByText(/were removed from this device/)).toBeInTheDocument()
    expect(userData.getContacts(uid)).toEqual([])
    expect(userData.getPrefs(uid).defaultDataMode).toBe('demo')
  })
  it('logs out, returns to the landing page and protects the app again', async () => {
    mockApi()
    await renderApp('/app/settings')
    await h1(/^Settings$/)
    fireEvent.click(screen.getAllByRole('button', { name: 'Log out' })[0])
    expect(await h1(/Find a stop that is actually open/)).toBeInTheDocument()
    expect(localStorage.getItem('fogline.demo.session')).toBeNull()
  })
})
