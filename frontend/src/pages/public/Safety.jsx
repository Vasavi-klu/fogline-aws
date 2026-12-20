import { Button } from '../../components/ui/index.jsx'

const does = [
  ['Consent comes first', 'No family email and no location monitoring happen unless you tick the boxes when starting a journey. You can end a journey at any time.'],
  ['One update, not a flood', 'Family alerts are limited to one per 30 minutes per journey, and a repeated request returns the earlier result instead of sending again.'],
  ['Honest data labels', 'Every number is marked Live, Cached, Simulated or Unavailable, with its source and time. A failed live request is never quietly replaced with demo data.'],
  ['Stale reports are rejected out loud', 'Reports older than 60 minutes, without a timestamp, or from the future are rejected, and the reason is shown.'],
  ['Code decides, the model explains', 'Verification, authorisation, ranking and the text of family emails are computed by code. The agent trace shows only tool calls that really ran.'],
  ['Works without signal', 'Reports made offline wait on your device and are sent after reconnecting. Retrying is safe.'],
]
const limits = [
  ['Visibility is an estimate', 'Open-Meteo gives a weather-model value for a grid cell. Fog banks along the road can be much denser.'],
  ['Open hours are not proof', 'A listing that says open can still be shut, unlit or unreachable in fog.'],
  ['A phone in a browser is not a tracker', 'Browsers pause pages when the screen is off or the tab is in the background, so a heartbeat can stop for harmless reasons and trigger a "lost contact" email. Reliable background tracking needs a native app.'],
  ['Email needs confirmation', 'Your contact must confirm a subscription email from AWS before any alert reaches them. Check spam. SMS in India needs extra registration and is not enabled.'],
  ['No delivery guarantee', 'Email and SMS cannot be promised exactly once. A rare duplicate is possible.'],
  ['Sign-in is for the app, not the API', 'Demo accounts live in your browser only. Even with Amazon Cognito connected later, the server still protects each journey with its own token.'],
]
const List = ({ items }) => (
  <dl className="divide-y divide-kerb border-y border-kerb">
    {items.map(([k, v]) => <div key={k} className="grid gap-1 py-4 sm:grid-cols-[15rem_1fr] sm:gap-8"><dt className="font-medium">{k}</dt><dd className="text-haze">{v}</dd></div>)}
  </dl>
)

export default function Safety() {
  return (
    <div className="mx-auto max-w-[1200px] px-4 py-16">
      <h1 className="max-w-[16ch] font-display text-5xl font-medium leading-tight sm:text-6xl">What FogLine protects, and where it stops</h1>
      <p className="mt-4 max-w-[60ch] text-lg text-haze">FogLine is a decision aid. It does not replace slowing down, hazard lights, or stopping only at a safe pull-off.</p>
      <h2 className="mt-14 font-display text-3xl font-medium">What it does</h2>
      <div className="mt-4"><List items={does} /></div>
      <h2 className="mt-14 font-display text-3xl font-medium">What it cannot do</h2>
      <div className="mt-4"><List items={limits} /></div>
      <div className="mt-12 flex gap-3"><Button variant="primary" size="lg" to="/signup">Create account</Button><Button size="lg" to="/how-it-works">How it works</Button></div>
    </div>
  )
}
