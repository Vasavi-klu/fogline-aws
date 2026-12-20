import { Button } from '../../components/ui/index.jsx'
import FogHighwayScene from '../../components/FogHighwayScene.jsx'
import CorridorTape from '../../components/CorridorTape.jsx'
import { VERIFICATION } from '../../utils/format.js'
import { useAuth } from '../../state/AuthContext.jsx'

const problems = [
  ['A stop that looks open may not be', 'Opening hours on a map are not proof. FogLine labels every stop by how it was verified, and throws away traveller reports older than 60 minutes.'],
  ['Family calls pile up while you drive', 'Ask once. FogLine sends one calm email to the person you chose, then holds back for 30 minutes so nobody is flooded.'],
  ['Signal disappears when you need it most', 'Reports you make offline are kept on your phone and sent when coverage returns. Duplicates are ignored.'],
]

export default function Landing() {
  const { status } = useAuth()
  const authed = status === 'authenticated'
  return (
    <>
      <section className="relative isolate flex min-h-[78vh] items-end overflow-hidden">
        <FogHighwayScene />
        <div className="absolute inset-0 bg-gradient-to-t from-night via-night/55 to-night/10" aria-hidden />
        <div className="relative mx-auto w-full max-w-[1200px] px-4 pb-14 pt-32 sm:pb-20">
          <h1 className="max-w-[16ch] font-display text-5xl font-medium leading-[1.02] tracking-wide sm:text-7xl">Find a stop that is actually open. Tell your family once.</h1>
          <p className="mt-5 max-w-[56ch] text-lg text-[#c7d2e3]">FogLine is a voice-first co-pilot for fog on NH-16. It reads visibility, checks how trustworthy each nearby stop is, and keeps working when the network does not.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button size="lg" variant="primary" to={authed ? '/app/journeys/new' : '/signup'}>{authed ? 'Start a journey' : 'Create a free account'}</Button>
            <Button size="lg" to="/how-it-works">See how it works</Button>
          </div>
          <p className="mt-4 text-sm text-haze">Visibility figures are weather-model estimates, not roadside measurements.</p>
        </div>
      </section>

      <section className="mx-auto max-w-[1200px] px-4 py-20">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.4fr]">
          <div>
            <h2 className="font-display text-4xl font-medium leading-tight sm:text-5xl">What goes wrong on a foggy night drive</h2>
            <p className="mt-4 max-w-[44ch] text-haze">Three problems, each with something FogLine does about it. None of it needs you to look at a screen for long.</p>
          </div>
          <ul className="divide-y divide-kerb border-y border-kerb">
            {problems.map(([t, d]) => (
              <li key={t} className="grid gap-1 py-6 sm:grid-cols-[1fr_1.2fr] sm:gap-8">
                <h3 className="font-display text-2xl font-medium">{t}</h3>
                <p className="text-haze">{d}</p>
              </li>))}
          </ul>
        </div>
      </section>

      <section className="border-y border-kerb bg-asphalt">
        <div className="mx-auto max-w-[1200px] px-4 py-16">
          <h2 className="font-display text-4xl font-medium leading-tight">Built around the NH-16 corridor</h2>
          <p className="mt-3 max-w-[60ch] text-haze">From Visakhapatnam to Nellore. In the app, each milestone shows model visibility where it has been sampled, and your position moves along the road.</p>
          <div className="mt-8 overflow-x-auto"><div className="min-w-[760px]"><CorridorTape position={null} weather={null} scan={null} /></div></div>
        </div>
      </section>

      <section className="mx-auto max-w-[1200px] px-4 py-20">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.4fr]">
          <div>
            <h2 className="font-display text-4xl font-medium leading-tight">Every stop says how it was verified</h2>
            <p className="mt-4 max-w-[44ch] text-haze">These levels are decided by code from timestamps and provider data. The language model can explain them, never change them.</p>
          </div>
          <dl className="divide-y divide-kerb border-y border-kerb">
            {Object.values(VERIFICATION).map((v) => (
              <div key={v.label} className="grid gap-1 py-4 sm:grid-cols-[13rem_1fr] sm:gap-6"><dt className="font-medium">{v.label}</dt><dd className="text-haze">{v.hint}</dd></div>))}
          </dl>
        </div>
      </section>

      <section className="border-t border-kerb bg-asphalt">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-6 px-4 py-14">
          <div><h2 className="font-display text-4xl font-medium">Try it with simulated fog in two minutes</h2><p className="mt-2 max-w-[56ch] text-haze">Demo data is always labelled. Switch to live data when your server is connected.</p></div>
          <div className="flex gap-3"><Button size="lg" variant="primary" to={authed ? '/app/dashboard' : '/signup'}>{authed ? 'Open dashboard' : 'Create account'}</Button><Button size="lg" to="/safety">Read the safety notes</Button></div>
        </div>
      </section>
    </>
  )
}
