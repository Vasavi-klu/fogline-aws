import { NetworkError, ApiError } from './api.js'
import * as queue from './offlineQueue.js'

/**
 * Replay pending reports in creation order. Safe to call repeatedly or concurrently-ish:
 *  - network failure  -> stop, leave everything pending (retry later)
 *  - 5xx / 429        -> attempts++, stay pending
 *  - other 4xx        -> status 'failed' (will not be retried; fix the data)
 *  - 200/201          -> 'synced' (server may report status 'rejected', e.g. stale; shown to the user)
 * Duplicate delivery is harmless: the server returns the stored result for a known event_id.
 */
let running = null
export function syncQueue(deps = {}) {
  if (running) return running
  running = doSync(deps).finally(() => { running = null })
  return running
}

async function doSync({ sendReport, store = queue } = {}) {
  const send = sendReport
  const pending = await store.listPending()
  const summary = { attempted: 0, synced: 0, rejected: 0, failed: 0, remaining: 0, stoppedOffline: false }
  for (const rec of pending) {
    summary.attempted++
    try {
      const res = await send(rec.payload)
      const rejected = res?.status === 'rejected'
      await store.update(rec.event_id, { status: 'synced', attempts: rec.attempts + 1, server: res, last_error: null,
        synced_at: new Date().toISOString() })
      summary.synced++
      if (rejected) summary.rejected++
    } catch (e) {
      if (e instanceof NetworkError) {
        await store.update(rec.event_id, { attempts: rec.attempts + 1, last_error: e.message })
        summary.stoppedOffline = true
        break
      }
      if (e instanceof ApiError && !e.retryable) {
        await store.update(rec.event_id, { status: 'failed', attempts: rec.attempts + 1, last_error: `${e.code}: ${e.message}` })
        summary.failed++
        continue
      }
      await store.update(rec.event_id, { attempts: rec.attempts + 1, last_error: e?.message || 'error' })
    }
  }
  summary.remaining = (await store.listPending()).length
  return summary
}

export const backoffMs = (attempts) => Math.min(60000, 5000 * 2 ** Math.max(0, attempts))
