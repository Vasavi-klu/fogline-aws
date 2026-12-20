import { useCallback, useEffect, useRef, useState } from 'react'
import { setNetworkGate } from '../services/api.js'

/** Effective connectivity = browser online AND not in a simulated signal drop. */
export function useNetwork(onReconnect) {
  const [browserOnline, setBrowserOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine)
  const [simulatedOffline, setSimulatedOffline] = useState(false)
  const online = browserOnline && !simulatedOffline
  const prev = useRef(online)
  const cb = useRef(onReconnect)
  cb.current = onReconnect

  useEffect(() => { setNetworkGate(() => online) }, [online])
  useEffect(() => {
    const up = () => setBrowserOnline(true), down = () => setBrowserOnline(false)
    window.addEventListener('online', up); window.addEventListener('offline', down)
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down) }
  }, [])
  useEffect(() => {
    if (!prev.current && online) cb.current?.()
    prev.current = online
  }, [online])

  const toggleSimulated = useCallback(() => setSimulatedOffline((v) => !v), [])
  return { online, browserOnline, simulatedOffline, setSimulatedOffline, toggleSimulated }
}
