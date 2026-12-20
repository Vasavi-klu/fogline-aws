import { useEffect, useState } from 'react'
import { Button } from '../../components/ui/index.jsx'
import { api } from '../../services/api.js'

const steps = [
  ['You start a journey', 'Pick a trusted contact, say what you agree to, and choose where your position comes from: phone GPS, a point on the corridor, or the built-in NH-16 simulation.'],
  ['FogLine checks conditions', 'It reads model visibility for your stretch of NH-16 from Open-Meteo, in metres, and says plainly that this is an estimate for a grid cell.'],
  ['It verifies nearby stops', 'Petrol pumps, restaurants and shelters come from Google Places. Each gets a verification level. Reports about a stop are accepted only if they are under 60 minutes old, have a timestamp, and do not contradict the provider.'],
  ['The co-pilot answers', 'Speak or type. A Strands agent on Amazon Bedrock chooses which tools to call. You see the real tool calls it made, including the reports it rejected and why.'],
  ['Your family hears once', 'If you allowed it for this request, one email goes to your contact. A 30-minute cooldown stops repeats, and a retry of the same request never sends twice.'],
  ['It keeps watching', 'While a journey runs, your phone sends a heartbeat every 30 seconds. If it goes silent for two minutes in foggy conditions, a cloud job emails your contact your last verified location. It never says anything about an accident.'],
]

const stack = [
  ['Browser', 'React app with GPS, voice input and an on-device (IndexedDB) report queue'],
  ['API Gateway and Lambda', 'FastAPI service that validates every request and runs the agent'],
  ['Amazon Bedrock', 'The model behind the agent. It cannot override verification, consent or the cooldown'],
  ['DynamoDB', 'Reports, journeys and alert state, written with conditional transactions'],
  ['SNS', 'Email to your contact, who must confirm the subscription first'],
  ['EventBridge and Lambda', 'Every minute, finds journeys whose heartbeat expired'],
]

export default function HowItWorks() {
  const [health, setHealth] = useState({ state: 'idle' })
  const check = () => { setHealth({ state: 'loading' }); api.health().then((d) => setHealth({ state: 'ok', d })).catch((e) => setHealth({ state: 'error', msg: e.message })) }
  useEffect(() => { check() }, [])
  return (
    <div className="mx-auto max-w-[1200px] px-4 py-16">
      <h1 className="max-w-[18ch] font-display text-5xl font-medium leading-tight sm:text-6xl">How FogLine gets you from a worry to a decision</h1>
      <p className="mt-4 max-w-[60ch] text-lg text-haze">Six steps, in the order they happen on a journey.</p>
      <ol className="mt-12 divide-y divide-kerb border-y border-kerb">
        {steps.map(([t, d], i) => (
          <li key={t} className="grid gap-2 py-6 sm:grid-cols-[4rem_1fr_1.4fr] sm:gap-8">
            <span className="font-display text-4xl text-lamp" aria-hidden>{i + 1}</span>
            <h2 className="font-display text-2xl font-medium">{t}</h2>
            <p className="text-haze">{d}</p>
          </li>))}
      </ol>

      <h2 className="mt-20 font-display text-4xl font-medium">What runs where</h2>
      <dl className="mt-6 divide-y divide-kerb border-y border-kerb">
        {stack.map(([k, v]) => <div key={k} className="grid gap-1 py-3 sm:grid-cols-[14rem_1fr] sm:gap-6"><dt className="font-medium">{k}</dt><dd className="text-haze">{v}</dd></div>)}
      </dl>

      <div className="mt-8 border-l-4 border-kerb bg-asphalt p-4 text-sm" aria-live="polite">
        <p className="font-medium">Backend status</p>
        {health.state === 'loading' && <p className="text-haze">Contacting the server...</p>}
        {health.state === 'error' && <p className="text-fog-moderate">The server did not respond ({health.msg}). This page still describes how the system works.</p>}
        {health.state === 'ok' && <p className="text-haze">Server is {health.d.status} in {health.d.env}. Google Places: {health.d.capabilities.places_configured ? 'configured' : 'not configured'}. Email topic: {health.d.capabilities.sns_configured ? 'configured' : 'not configured'}. Agent: {health.d.capabilities.agent_enabled ? 'enabled' : 'off'}.</p>}
        <button className="link mt-2" onClick={check}>Check again</button>
      </div>
      <div className="mt-12 flex gap-3"><Button variant="primary" size="lg" to="/signup">Create account</Button><Button size="lg" to="/safety">Safety and limits</Button></div>
    </div>
  )
}
