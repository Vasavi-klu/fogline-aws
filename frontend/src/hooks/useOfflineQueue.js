import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../services/api.js'
import * as queue from '../services/offlineQueue.js'
import { syncQueue, backoffMs } from '../services/sync.js'

export function useOfflineQueue(online) {
  const [items, setItems] = useState([])
  const [syncing, setSyncing] = useState(false)
  const [lastSync, setLastSync] = useState(null)
  const timer = useRef(null)

  const refresh = useCallback(async () => {
    try { setItems(await queue.listAll()) } catch { /* IndexedDB unavailable (private mode) */ }
  }, [])

  const sync = useCallback(async () => {
    setSyncing(true)
    try {
      const summary = await syncQueue({ sendReport: api.report })
      setLastSync({ ...summary, at: new Date().toISOString() })
      return summary
    } finally { setSyncing(false); refresh() }
  }, [refresh])

  const enqueue = useCallback(async (payload) => { await queue.enqueue(payload); await refresh() }, [refresh])
  const clearFinished = useCallback(async () => { await queue.clearFinished(); await refresh() }, [refresh])

  useEffect(() => { refresh() }, [refresh])

  // automatic retry with exponential backoff while online and something is pending
  const pending = items.filter((i) => i.status === 'pending')
  const maxAttempts = pending.reduce((m, i) => Math.max(m, i.attempts), 0)
  useEffect(() => {
    clearTimeout(timer.current)
    if (online && pending.length && !syncing) timer.current = setTimeout(sync, backoffMs(maxAttempts))
    return () => clearTimeout(timer.current)
  }, [online, pending.length, maxAttempts, syncing, sync])

  return { items, pending, syncing, lastSync, enqueue, sync, refresh, clearFinished }
}
