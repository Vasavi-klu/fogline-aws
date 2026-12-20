import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../../state/AppContext.jsx'
import { Button, CheckField, EmptyState, Notice, PageHeader, Section, StatusPill, TextField } from '../../components/ui/index.jsx'
import HeartbeatPanel from '../../components/app/HeartbeatPanel.jsx'
import AlertHistory from '../../components/app/AlertHistory.jsx'
import { EMAIL_RE } from '../../services/auth/errors.js'
import * as userData from '../../services/userData.js'

function ContactForm({ initial, onSave, onCancel }) {
  const [c, setC] = useState({ name: initial?.name || '', email: initial?.email || '' })
  const [er, setEr] = useState({})
  const submit = (e) => {
    e.preventDefault()
    const x = {}
    if (!c.name.trim()) x.name = 'Enter a name.'
    if (!EMAIL_RE.test(c.email)) x.email = 'Enter a valid email address.'
    setEr(x)
    if (!Object.keys(x).length) onSave({ ...initial, ...c })
  }
  return (
    <form onSubmit={submit} noValidate className="grid gap-4 border border-kerb bg-night/40 p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-start">
      <TextField id="c-name" label="Name" value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} error={er.name} />
      <TextField id="c-email" label="Email" type="email" value={c.email} onChange={(e) => setC({ ...c, email: e.target.value })} error={er.email} />
      <div className="flex gap-2 sm:mt-6"><Button type="submit" variant="primary">Save contact</Button>{onCancel && <Button type="button" onClick={onCancel}>Cancel</Button>}</div>
    </form>
  )
}

export default function Family() {
  const app = useApp()
  const { user, contacts, prefs, updatePrefs, trip, alertLog, refreshUserData } = app
  const [editing, setEditing] = useState(null) // contact id | 'new' | null
  const save = (c) => { userData.saveContact(user.id, c); refreshUserData(); setEditing(null) }
  const remove = (id) => { userData.removeContact(user.id, id); refreshUserData() }
  const server = trip.trip?.alerts
  return (
    <>
      <PageHeader title="Family safety" intro="Who gets told, what you agree to, and what has been sent." actions={<Button variant="primary" onClick={() => setEditing('new')}>Add a contact</Button>} />

      <div className="space-y-6">
        <Section title="Trusted contacts" id="contacts">
          {editing === 'new' && <div className="mb-4"><ContactForm onSave={save} onCancel={() => setEditing(null)} /></div>}
          {contacts.length === 0 && editing !== 'new' ? (
            <EmptyState title="No trusted contacts" action={<Button variant="primary" onClick={() => setEditing('new')}>Add a contact</Button>}>Add the person who should hear from FogLine when you are delayed or go silent.</EmptyState>
          ) : (
            <ul className="divide-y divide-kerb border-y border-kerb">
              {contacts.map((c) => (
                <li key={c.id} className="py-3">
                  {editing === c.id ? <ContactForm initial={c} onSave={save} onCancel={() => setEditing(null)} /> : (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                      <div className="min-w-0 flex-1"><p className="font-medium">{c.name}</p><p className="text-sm text-haze">{c.email}</p></div>
                      <StatusPill tone={c.subscription ? 'warn' : 'mute'}>{c.subscription ? `Confirmation email requested ${new Date(c.subscription.requestedAt).toLocaleDateString('en-IN')}` : 'No journey yet'}</StatusPill>
                      <Button variant="ghost" onClick={() => setEditing(c.id)} aria-label={`Edit ${c.name}`}>Edit</Button>
                      <Button variant="ghost" onClick={() => remove(c.id)} aria-label={`Remove ${c.name}`}>Remove</Button>
                    </div>)}
                </li>))}
            </ul>)}
          <Notice className="mt-4" title="About email confirmation">
            When a journey starts with family alerts allowed, AWS emails your contact a confirmation link. Until they click it nothing reaches them. FogLine cannot see whether they confirmed, so if an alert seems missing, ask them to check spam and confirm.
          </Notice>
        </Section>

        <div className="grid gap-6 lg:grid-cols-2">
          <Section title="Consent and preferences" id="prefs">
            <p className="mb-4 text-sm text-haze">Consent is asked again on every journey. These switches only pre-tick the boxes; you still confirm them before starting.</p>
            <div className="space-y-4">
              <CheckField id="pf-fam" checked={prefs.prefillFamilyConsent} onChange={(e) => updatePrefs({ prefillFamilyConsent: e.target.checked })}>Pre-tick "email my contact when I ask"</CheckField>
              <CheckField id="pf-mon" checked={prefs.prefillMonitoringConsent} onChange={(e) => updatePrefs({ prefillMonitoringConsent: e.target.checked })}>Pre-tick "send heartbeats for the dead-man's switch"</CheckField>
            </div>
            <dl className="mt-5 space-y-2 border-t border-kerb pt-4 text-sm">
              <div><dt className="text-haze">Cooldown between family updates</dt><dd className="font-medium">30 minutes (set on the server)</dd></div>
              <div><dt className="text-haze">Dead-man's switch</dt><dd className="font-medium">Alerts after 2 minutes of silence, only if conditions look foggy or cannot be checked</dd></div>
              <div><dt className="text-haze">Message content</dt><dd className="font-medium">Written by code from verified data; the AI cannot change recipients or wording</dd></div>
            </dl>
          </Section>

          <Section title="Heartbeat and dead-man's switch" id="hb"><HeartbeatPanel trip={trip} />
            {trip.session && <p className="mt-3 text-sm"><Link className="link" to={`/app/journeys/${trip.session.trip_id}`}>Open the running journey</Link></p>}</Section>
        </div>

        <Section title="Alert history" id="hist" aside="What this device has seen sent">
          {server && (server.family_delay || server.deadman) && (
            <dl className="mb-4 grid gap-3 text-sm sm:grid-cols-2">
              {[['Family delay update', server.family_delay], ['Dead-man\'s switch notice', server.deadman]].map(([k, a]) => (
                <div key={k} className="bg-tarmac p-3"><dt className="text-haze">{k} (current journey, from the server)</dt>
                  <dd className="font-medium">{a ? `${a.status}${a.cooldown_until && a.status === 'sent' ? `, cooldown until ${new Date(a.cooldown_until).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}` : ''}` : 'Nothing sent yet'}</dd></div>))}
            </dl>)}
          <AlertHistory alerts={alertLog} />
        </Section>
      </div>
    </>
  )
}
