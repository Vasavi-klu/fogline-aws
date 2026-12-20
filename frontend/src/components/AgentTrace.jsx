import { formatTime } from '../utils/format.js'

const STATUS = { ok: 'text-mode-live', error: 'text-fog-very', rejected: 'text-fog-moderate', running: 'text-haze' }

/** Renders ONLY what the server recorded while the tools actually ran. */
export default function AgentTrace({ result }) {
  const trace = result?.trace || []
  return (
    <section className="panel p-4" aria-labelledby="tr-h">
      <h2 id="tr-h" className="panel-title">Agent trace</h2>
      {!result && <p className="mt-2 text-sm text-haze">Ask the co-pilot something. Each tool call it makes appears here, as recorded by the backend.</p>}
      {result && (
        <>
          <p className="mt-1 text-xs text-haze">{result.orchestrator} · {trace.length} tool call(s) · {formatTime(result.started_at, { seconds: true })} to {formatTime(result.finished_at, { seconds: true })}</p>
          <ol className="mt-3 space-y-3 border-l border-kerb pl-4">
            {trace.map((t) => (
              <li key={t.step} className="relative">
                <span className="absolute -left-[22px] top-1.5 h-2.5 w-2.5 rounded-full border border-kerb bg-asphalt" aria-hidden />
                <div className="flex flex-wrap items-baseline gap-x-3">
                  <span className="font-mono text-sm font-semibold">{t.tool}</span>
                  <span className={`text-xs font-semibold ${STATUS[t.status] || ''}`}>{t.status}</span>
                  <span className="text-xs text-haze">{formatTime(t.started_at, { seconds: true })} · {t.duration_ms} ms</span>
                </div>
                <pre className="mt-1 overflow-x-auto bg-night/60 p-2 font-mono text-xs text-haze">{JSON.stringify(t.input)}</pre>
                {t.output_summary && <div className="mt-1 text-sm">{t.output_summary}</div>}
                {t.decisions.map((d, i) => (
                  <div key={i} className={`mt-1 text-xs ${d.startsWith('REJECTED') || d.startsWith('blocked') ? 'text-fog-moderate' : 'text-haze'}`}>↳ {d}</div>))}
                {t.error && <div className="mt-1 text-xs text-fog-very">Error: {t.error}</div>}
              </li>))}
          </ol>
          {trace.length === 0 && <p className="mt-2 text-sm text-fog-moderate">The model answered without calling tools; nothing in that answer was tool-verified.</p>}
        </>
      )}
    </section>
  )
}
