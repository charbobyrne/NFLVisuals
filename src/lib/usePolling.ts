import { useCallback, useEffect, useRef, useState } from 'react'

export interface Polled<T> {
  data: T | null
  error: string | null
  updatedAt: number | null
  loading: boolean
  refresh: () => void
}

/** A request that takes longer than this is dropped and retried (iOS can leave fetches hanging after sleep). */
const REQUEST_TIMEOUT_MS = 12_000
/** How often the watchdog checks that the loop is still on schedule. */
const WATCHDOG_MS = 5_000

/**
 * Load `load()` now and again after `interval(data)` ms (null = stop).
 * Pauses while the page is hidden and refreshes as soon as it's back.
 * A watchdog keeps the loop going if a timer was frozen (phone asleep, app in
 * the background) or a request hung: either way it loads again once it's overdue.
 * Remount (change the component's key) to start over with a different source.
 */
export function usePolling<T>(load: (signal: AbortSignal) => Promise<T>, interval: (data: T | null) => number | null): Polled<T> {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [updatedAt, setUpdatedAt] = useState<number | null>(null)
  const [loading, setLoading] = useState(false)
  const [tick, setTick] = useState(0)

  // Keep the latest callbacks without restarting the loop on every render.
  const loadRef = useRef(load)
  const intervalRef = useRef(interval)
  useEffect(() => {
    loadRef.current = load
    intervalRef.current = interval
  })

  useEffect(() => {
    const ctrl = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    let latest: T | null = null
    let dueAt: number | null = null // when the next load should happen (null = stopped)
    let inFlight: { ctrl: AbortController; startedAt: number } | null = null
    let lastStart = 0
    let failed = false

    const run = async () => {
      if (ctrl.signal.aborted) return
      clearTimeout(timer)
      if (document.hidden) return // resumed when the page is visible again
      if (inFlight) {
        if (Date.now() - inFlight.startedAt < REQUEST_TIMEOUT_MS) return
        inFlight.ctrl.abort() // hung: drop it and start over
      }
      const req = new AbortController()
      const onAbort = () => req.abort()
      ctrl.signal.addEventListener('abort', onAbort)
      const timeout = setTimeout(() => req.abort(), REQUEST_TIMEOUT_MS)
      const mine = { ctrl: req, startedAt: Date.now() }
      inFlight = mine
      lastStart = mine.startedAt
      dueAt = null
      setLoading(true)
      try {
        const result = await loadRef.current(req.signal)
        if (inFlight !== mine) return // a newer request took over
        latest = result
        failed = false
        setData(result)
        setError(null)
        setUpdatedAt(Date.now())
      } catch (e) {
        if (ctrl.signal.aborted || inFlight !== mine) return
        failed = true
        setError(req.signal.aborted ? 'timed out' : (e as Error).message)
      } finally {
        clearTimeout(timeout)
        ctrl.signal.removeEventListener('abort', onAbort)
        if (inFlight === mine) {
          inFlight = null
          if (!ctrl.signal.aborted) setLoading(false)
          schedule()
        }
      }
    }
    const schedule = () => {
      clearTimeout(timer)
      if (ctrl.signal.aborted) return
      // A failed load is retried within 30s even when polling would otherwise stop.
      const every = intervalRef.current(latest)
      const ms = failed ? Math.min(every ?? 30_000, 30_000) : every
      if (ms == null) {
        dueAt = null
        return
      }
      dueAt = Date.now() + ms
      timer = setTimeout(run, ms)
    }
    // Back from the background / lock screen / offline: load now. iOS home-screen apps
    // don't always send visibilitychange, so listen for focus and pageshow too.
    const onResume = () => {
      if (!document.hidden && Date.now() - lastStart > 3_000) void run()
    }
    // Timers can be frozen or throttled; if the next load is overdue, do it now.
    const watchdog = setInterval(() => {
      if (document.hidden) return
      const now = Date.now()
      if (inFlight ? now - inFlight.startedAt > REQUEST_TIMEOUT_MS : dueAt != null && now > dueAt + 2_000) void run()
    }, WATCHDOG_MS)

    void run()
    document.addEventListener('visibilitychange', onResume)
    window.addEventListener('focus', onResume)
    window.addEventListener('pageshow', onResume)
    window.addEventListener('online', onResume)
    return () => {
      ctrl.abort()
      clearTimeout(timer)
      clearInterval(watchdog)
      document.removeEventListener('visibilitychange', onResume)
      window.removeEventListener('focus', onResume)
      window.removeEventListener('pageshow', onResume)
      window.removeEventListener('online', onResume)
    }
  }, [tick])

  const refresh = useCallback(() => setTick((t) => t + 1), [])
  return { data, error, updatedAt, loading, refresh }
}
