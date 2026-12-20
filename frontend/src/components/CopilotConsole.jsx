import { useState } from 'react'
import { Loader2, Mic, MicOff, Send, Volume2 } from 'lucide-react'

const EXAMPLE = "Visibility is very low near here. Find a safe open stop and inform my family that I'm delayed."

export default function CopilotConsole({ app }) {
  const { assist, ask, speech, allowAlert, setAllowAlert, useAgent, setUseAgent, speakAnswers, setSpeakAnswers, trip, net } = app
  const [text, setText] = useState('')
  const r = assist.result
  const submit = (e) => { e.preventDefault(); ask(text || EXAMPLE) }
  return (
    <section className="panel p-4" aria-labelledby="co-h">
      <h2 id="co-h" className="panel-title">Co-pilot</h2>
      <form onSubmit={submit} className="mt-3">
        <label htmlFor="ask" className="label">Speak or type what you need</label>
        <div className="flex gap-2">
          <textarea id="ask" rows={2} className="field resize-none" value={speech.listening ? speech.interim : text}
            onChange={(e) => setText(e.target.value)} placeholder={EXAMPLE} />
          <div className="flex flex-col gap-2">
            <button type="button" className={`btn ${speech.listening ? 'btn-danger' : ''}`} disabled={!speech.supported}
              onClick={speech.listening ? speech.stop : speech.start}
              aria-label={speech.listening ? 'Stop voice input' : 'Start voice input'}
              title={speech.supported ? 'Voice input' : 'Voice input is not supported in this browser'}>
              {speech.listening ? <MicOff size={18} aria-hidden /> : <Mic size={18} aria-hidden />}
            </button>
            <button type="submit" className="btn btn-primary" disabled={assist.loading} aria-label="Send to co-pilot">
              {assist.loading ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <Send size={18} aria-hidden />}
            </button>
          </div>
        </div>
        {!speech.supported && <p className="mt-1 text-xs text-haze">Voice input needs Chrome or Edge. Typing works everywhere.</p>}
        {speech.error && <p className="mt-1 text-xs text-fog-very" role="alert">{speech.error}</p>}
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <label className={`flex items-center gap-2 ${trip.session ? '' : 'opacity-50'}`} title={trip.session ? '' : 'Start a journey with family alerts agreed first'}>
            <input type="checkbox" checked={allowAlert && !!trip.session} disabled={!trip.session} onChange={(e) => setAllowAlert(e.target.checked)} />
            Allow one family alert for this request
          </label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={useAgent} onChange={(e) => setUseAgent(e.target.checked)} />Use Strands agent</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={speakAnswers} onChange={(e) => setSpeakAnswers(e.target.checked)} /><Volume2 size={14} aria-hidden />Read answers aloud</label>
        </div>
      </form>

      {assist.error && <p className="mt-3 border-l-4 border-fog-very bg-fog-very/10 p-3 text-sm" role="alert">{assist.error}</p>}
      {assist.loading && <p className="mt-3 text-sm text-haze" role="status">Running tools: visibility, stops, verification...</p>}
      {r && !assist.loading && (
        <div className="mt-4 border-l-4 border-lamp bg-tarmac p-3" aria-live="polite">
          <p className="text-[1.05rem] leading-relaxed" data-testid="agent-message">{r.message}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-haze">
            <span className={`chip ${r.orchestrator.startsWith('strands') ? 'border-mode-live/50 text-mode-live' : 'border-fog-moderate/60 text-fog-moderate'}`}>
              {r.orchestrator.startsWith('strands') ? 'Strands agent on Bedrock' : 'Fixed tool pipeline (no LLM)'}
            </span>
            {r.model_id && <span>{r.model_id}</span>}
            {r.family_alert && <span className={`chip ${r.family_alert.sent ? 'border-mode-live/50 text-mode-live' : 'border-kerb'}`}>Family alert: {r.family_alert.status.replace('_', ' ')}</span>}
          </div>
          {r.orchestrator_note && <p className="mt-2 text-xs text-fog-moderate">{r.orchestrator_note}</p>}
          <p className="mt-2 text-xs text-haze">{r.disclaimer}</p>
        </div>
      )}
      {!net.online && <p className="mt-3 text-xs text-fog-moderate">Offline: you can still queue reports in the Offline panel.</p>}
    </section>
  )
}
