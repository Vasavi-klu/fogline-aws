import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../../state/AppContext.jsx'
import { useAuth } from '../../state/AuthContext.jsx'
import { Button, CheckField, Notice, PageHeader, Section, Stat, TextField } from '../../components/ui/index.jsx'
import * as userData from '../../services/userData.js'
import * as queueStore from '../../services/offlineQueue.js'

export default function Settings() {
  const { user, prefs, updatePrefs, journeys, contacts, alertLog, queue, refreshUserData, trip } = useApp()
  const { provider, signOut } = useAuth()
  const nav = useNavigate()
  const [name, setName] = useState(prefs.travelerName || user.name)
  const [saved, setSaved] = useState(false)
  const [cleared, setCleared] = useState(null)
  const savePrefs = (patch) => { updatePrefs(patch); setSaved(true); setTimeout(() => setSaved(false), 2000) }
  const wipe = async () => {
    userData.clearUserData(user.id); await queueStore.clearAll(); await queue.refresh(); refreshUserData(); setCleared('Journey history, contacts, alert history, preferences and the offline report queue were removed from this device.')
  }
  return (
    <>
      <PageHeader title="Settings" intro="Your profile, defaults and the data FogLine keeps on this device." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Profile" id="profile">
          <dl className="mb-4 grid grid-cols-2 gap-4 text-sm"><Stat label="Account name">{user.name}</Stat><Stat label="Email">{user.email}</Stat><Stat label="Sign-in">{provider.label}</Stat></dl>
          {provider.isDemo && <Notice tone="warn" className="mb-4" title="Demo account">This account exists only in this browser. It is not protected like a real account.</Notice>}
          <form onSubmit={(e) => { e.preventDefault(); savePrefs({ travelerName: name.trim() }) }}>
            <TextField id="trav-name" label="Name shown to your contact" value={name} onChange={(e) => setName(e.target.value)} hint="Used in family emails and as the default on new journeys." />
            <Button type="submit" className="mt-3">Save name</Button>
          </form>
          {saved && <p className="mt-2 text-sm text-mode-live" role="status">Saved.</p>}
        </Section>

        <Section title="Preferences" id="prefs">
          <div className="space-y-5">
            <div><label className="label" htmlFor="pf-mode">Default data source</label>
              <select id="pf-mode" className="field" value={prefs.defaultDataMode} onChange={(e) => savePrefs({ defaultDataMode: e.target.value })}><option value="demo">Demo (simulated, always labelled)</option><option value="live">Live (real providers, may be unavailable)</option></select></div>
            <div><label className="label" htmlFor="pf-loc">Default position source</label>
              <select id="pf-loc" className="field" value={prefs.defaultLocationSource} onChange={(e) => savePrefs({ defaultLocationSource: e.target.value })}><option value="sim">NH-16 simulation</option><option value="manual">Pick on the corridor</option><option value="gps">Phone GPS</option></select></div>
            <CheckField id="pf-speak" checked={prefs.readAnswersAloud} onChange={(e) => savePrefs({ readAnswersAloud: e.target.checked })}>Read co-pilot answers aloud</CheckField>
          </div>
          <p className="mt-4 text-xs text-haze">Defaults apply the next time you log in or reload.</p>
        </Section>

        <Section title="Data on this device" id="data">
          <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4"><Stat label="Journeys">{journeys.length}</Stat><Stat label="Contacts">{contacts.length}</Stat><Stat label="Alert records">{alertLog.length}</Stat><Stat label="Offline reports">{queue.items.length}</Stat></dl>
          <p className="mt-3 text-sm text-haze">Nothing here is uploaded except the reports and journeys you send to FogLine's server. Removing it does not delete anything stored on the server.</p>
          {trip.session ? <Notice className="mt-4">End your running journey before clearing device data.</Notice> : (
            <Button variant="danger" className="mt-4" onClick={wipe}>Clear data on this device</Button>)}
          {cleared && <p className="mt-3 text-sm text-mode-live" role="status">{cleared}</p>}
        </Section>

        <Section title="Account" id="account">
          <p className="text-sm text-haze">Log out ends your session in this browser. Your journeys and contacts stay on this device for next time.</p>
          <Button className="mt-4" onClick={async () => { await signOut(); nav('/', { replace: true }) }}>Log out</Button>
        </Section>
      </div>
    </>
  )
}
