import { useEffect, useState } from 'react'
import { api } from '../services/api.js'

const FLOW = [
  ['Browser (React + Vite, Amplify Hosting)', 'GPS, voice, IndexedDB offline queue, heartbeats every 30 s'],
  ['API Gateway (HTTP API)', 'Routes /api/*, throttled; CORS enforced by the app'],
  ['Lambda: FastAPI + Strands agent', 'Validation, idempotent writes, deterministic verification, tool execution'],
  ['Amazon Bedrock', 'LLM chooses tools and writes the explanation. It cannot override verification, authorization or debouncing'],
  ['Open-Meteo / Google Places', 'Weather and place data; labelled LIVE, CACHED, SIMULATED or UNAVAILABLE'],
  ['DynamoDB: FogReports, ActiveTrips, TripAlerts', 'Conditional writes + transactions; TTL is cleanup only'],
  ['SNS', 'Family email (per-trip filtered subscription). SMS in India needs extra registration'],
  ['EventBridge rate(1 minute) -> Lambda checker', "Dead-man's switch: finds expired heartbeats, verifies fog risk, reserves the alert atomically"],
  ['CloudWatch', 'Redacted logs, error alarms for API, checker and SNS delivery'],
]

export default function Architecture() {
  const [h, setH] = useState({ loading: true })
  useEffect(() => { api.health().then((d) => setH({ data: d })).catch((e) => setH({ error: e.message })) }, [])
  return (
    <main className="mx-auto max-w-[1100px] space-y-4 px-4 py-4">
      <section className="panel p-4">
        <h2 className="panel-title">How FogLine works</h2>
        <ol className="mt-3 space-y-2">
          {FLOW.map(([t, d], i) => (
            <li key={t} className="grid grid-cols-[2.5rem_1fr] gap-3 border-l-4 border-kerb bg-tarmac p-3">
              <span className="font-display text-2xl text-haze" aria-hidden>{i + 1}</span>
              <div><div className="font-medium">{t}</div><div className="text-sm text-haze">{d}</div></div>
            </li>))}
        </ol>
      </section>
      <section className="panel p-4">
        <h2 className="panel-title">Safety rules enforced in code</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
          <li>Crowd reports older than 60 minutes, without a timestamp, or from the future are rejected using explicit timestamps (never DynamoDB TTL).</li>
          <li>One family alert per 30 minutes, reserved with a DynamoDB transaction; duplicate event IDs return the stored result.</li>
          <li>The alert text is built from verified data by code. The model cannot change recipients or wording.</li>
          <li>Simulated data is never substituted for a failed live call.</li>
        </ul>
      </section>
      <section className="panel p-4">
        <h2 className="panel-title">Deployed backend</h2>
        {h.loading && <p className="text-sm text-haze">Contacting /health ...</p>}
        {h.error && <p className="text-sm text-fog-very" role="alert">Backend unreachable: {h.error}</p>}
        {h.data && (<dl className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
          <div><dt className="text-xs text-haze">Status</dt><dd>{h.data.status} ({h.data.env})</dd></div>
          <div><dt className="text-xs text-haze">Server time</dt><dd>{h.data.time}</dd></div>
          <div><dt className="text-xs text-haze">Google Places configured</dt><dd>{String(h.data.capabilities.places_configured)}</dd></div>
          <div><dt className="text-xs text-haze">SNS topic configured</dt><dd>{String(h.data.capabilities.sns_configured)}</dd></div>
          <div><dt className="text-xs text-haze">Agent enabled</dt><dd>{String(h.data.capabilities.agent_enabled)}</dd></div>
          <div><dt className="text-xs text-haze">Bedrock model</dt><dd className="font-mono text-xs">{h.data.capabilities.bedrock_model_id}</dd></div>
        </dl>)}
      </section>
    </main>
  )
}
