import { useCallback, useEffect, useRef, useState } from 'react'

/** Browser SpeechRecognition (where supported) + speechSynthesis for reading answers aloud. */
export function useSpeech(onFinalText) {
  const Rec = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null
  const supported = !!Rec
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const [error, setError] = useState(null)
  const recRef = useRef(null)
  const cb = useRef(onFinalText); cb.current = onFinalText

  const start = useCallback(() => {
    if (!Rec) return
    setError(null); setInterim('')
    const r = new Rec()
    r.lang = 'en-IN'; r.interimResults = true; r.continuous = false
    r.onresult = (e) => {
      let text = '', final = false
      for (const res of e.results) { text += res[0].transcript; if (res.isFinal) final = true }
      setInterim(text)
      if (final) cb.current?.(text.trim())
    }
    r.onerror = (e) => setError(e.error === 'not-allowed' ? 'Microphone permission denied.' : e.error === 'no-speech' ? 'Did not hear anything.' : `Voice input error: ${e.error}`)
    r.onend = () => setListening(false)
    recRef.current = r
    try { r.start(); setListening(true) } catch { setError('Could not start voice input.') }
  }, [Rec])
  const stop = useCallback(() => recRef.current?.stop(), [])
  useEffect(() => () => recRef.current?.abort?.(), [])

  const speak = useCallback((text) => {
    if (!('speechSynthesis' in window) || !text) return
    window.speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(text); u.lang = 'en-IN'; u.rate = 0.95
    window.speechSynthesis.speak(u)
  }, [])
  return { supported, listening, interim, error, start, stop, speak }
}
