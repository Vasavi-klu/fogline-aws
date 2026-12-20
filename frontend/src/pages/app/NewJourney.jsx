import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useApp } from '../../state/AppContext.jsx'
import { Button, CheckField, Notice, PageHeader, Section, TextField } from '../../components/ui/index.jsx'
import LocationPanel from '../../components/LocationPanel.jsx'
import * as userData from '../../services/userData.js'
import { EMAIL_RE } from '../../services/auth/errors.js'

export default function NewJourney() {
  const app = useApp()
  const { user, contacts, prefs, trip, demo, setDemo, pos, startJourney } = app
  const nav = useNavigate()
  const [contactId, setContactId] = useState(contacts[0]?.id || 'new')
  const [nc, setNc] = useState({ name: '', email: '' })
  const [save, setSave] = useState(true)
  const [name, setName] = useState(prefs.travelerName || user.name || '')
  const [consentFam, setConsentFam] = useState(!!prefs.prefillFamilyConsent)
  const [consentMon, setConsentMon] = useState(!!prefs.prefillMonitoringConsent)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState({})

  const contact = useMemo(() => (contactId === 'new' ? nc : contacts.find((c) => c.id === contactId) || nc), [contactId, nc, contacts])
  if (trip.session) return (
    <>
      <PageHeader title="Start a journey" />
      <Notice tone="warn" title="A journey is already running">End it before starting another. <Link className="link" to={`/app/journeys/${trip.session.trip_id}`}>Open the running journey</Link></Notice>
    </>)

  const submit = async (e) => {
    e.preventDefault()
    const er = {}
    if (!name.trim()) er.name = 'Enter the name your contact will see.'
    if (!(consentFam || consentMon)) er.consent = 'Choose at least one: family alerts or location monitoring.'
    if (!contact.name?.trim()) er.cname = 'Enter your contact\'s name.'
    if (!EMAIL_RE.test(contact.email || '')) er.cemail = 'Enter a valid email address.'
    if (!pos) er.pos = 'No position yet. Choose a location source below.'
    setErrors(er)
    if (Object.keys(er).length) return
    setBusy(true)
    if (contactId === 'new' && save) userData.saveContact(user.id, { name: nc.name, email: nc.email })
    const id = await startJourney({ traveler_name: name.trim(), contact_email: contact.email.trim(), contact_name: contact.name.trim(),
      consent_family_alerts: consentFam, consent_location_monitoring: consentMon, mode: demo ? 'simulated' : 'live' })
    setBusy(false)
    if (id) nav(`/app/journeys/${id}`)
  }

  return (
    <>
      <PageHeader title="Start a journey" intro="Tell FogLine who is waiting for you and what you agree to share. You can end the journey at any time." />
      <form onSubmit={submit} noValidate className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <Section title="Who is waiting for you" id="who">
            <TextField id="jn-name" label="Your name in messages" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} className="mb-4" />
            {contacts.length > 0 && (
              <div className="mb-4"><label htmlFor="jn-contact" className="label">Trusted contact</label>
                <select id="jn-contact" className="field" value={contactId} onChange={(e) => setContactId(e.target.value)}>
                  {contacts.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.email})</option>)}
                  <option value="new">Someone new</option>
                </select></div>)}
            {(contactId === 'new' || contacts.length === 0) && (
              <div className="grid gap-4 sm:grid-cols-2">
                <TextField id="jn-cname" label="Contact name" value={nc.name} onChange={(e) => setNc({ ...nc, name: e.target.value })} error={errors.cname} />
                <TextField id="jn-cemail" label="Contact email" type="email" value={nc.email} onChange={(e) => setNc({ ...nc, email: e.target.value })} error={errors.cemail} />
                <div className="sm:col-span-2"><CheckField id="jn-save" checked={save} onChange={(e) => setSave(e.target.checked)}>Save as a trusted contact</CheckField></div>
              </div>)}
            <p className="mt-3 text-xs text-haze">A journey notifies one contact. Your contact must confirm an email from AWS before alerts can reach them.</p>
          </Section>
          <Section title="What you agree to" id="agree">
            <div className="space-y-4">
              <CheckField id="jn-fam" checked={consentFam} onChange={(e) => setConsentFam(e.target.checked)}>I agree that FogLine may email my contact when I ask the co-pilot to, at most once every 30 minutes.</CheckField>
              <CheckField id="jn-mon" checked={consentMon} onChange={(e) => setConsentMon(e.target.checked)}>I agree to send my position every 30 seconds while this page is open, so my contact is emailed my last verified location if I go silent in fog.</CheckField>
            </div>
            {errors.consent && <p className="mt-3 text-sm text-fog-very" role="alert">{errors.consent}</p>}
          </Section>
          <Section title="Data and position" id="data">
            <div role="group" aria-label="Data source" className="mb-4 flex w-fit overflow-hidden rounded-panel border border-kerb text-sm">
              <button type="button" aria-pressed={!demo} onClick={() => setDemo(false)} className={`px-4 py-2 ${!demo ? 'bg-mode-live/20 text-mode-live' : 'text-haze hover:text-ink'}`}>Live data</button>
              <button type="button" aria-pressed={demo} onClick={() => setDemo(true)} className={`px-4 py-2 ${demo ? 'bg-mode-sim/20 text-mode-sim' : 'text-haze hover:text-ink'}`}>Demo data</button>
            </div>
            {demo && <Notice className="mb-4">Demo data: simulated fog and stops. Emails sent during a demo journey are marked as demo.</Notice>}
            <LocationPanel app={app} />
            {errors.pos && <p className="mt-2 text-sm text-fog-very" role="alert">{errors.pos}</p>}
          </Section>
        </div>
        <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
          <Section title="What happens next" id="next">
            <ul className="list-disc space-y-2 pl-5 text-sm text-haze">
              <li>You get a co-pilot page with live conditions and verified stops.</li>
              <li>{consentMon ? 'Your phone sends a heartbeat every 30 seconds.' : 'No heartbeats are sent. The dead-man\'s switch stays off.'}</li>
              <li>{consentFam ? 'You can allow one family email per request.' : 'No emails will be sent to your contact.'}</li>
            </ul>
            {trip.error && <Notice tone="error" className="mt-4" title="Could not start the journey">{trip.error}</Notice>}
            <Button type="submit" variant="primary" size="lg" className="mt-5 w-full" loading={busy}>Start journey</Button>
          </Section>
        </aside>
      </form>
    </>
  )
}
