import { useCallback, useEffect, useRef, useState } from 'react'

export interface Polled<T> {
  data: T | null
  error: string | null
  updatedAt: number | null
  loading: boolean
  refresh: () => void
}

/**
 * Load `load()` now and again after `interval(data)` ms (null = stop).
 * Pauses while the browser tab is hidden and refreshes as soon as it's visible.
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

    const run = async () => {
      if (document.hidden) return // resumed by the visibility listener
      setLoading(true)
      try {
        latest = await loadRef.current(ctrl.signal)
        setData(latest)
        setError(null)
        setUpdatedAt(Date.now())
      } catch (e) {
        if (ctrl.signal.aborted) return
        setError((e as Error).message)
      } finally {
        if (!ctrl.signal.aborted) setLoading(false)
      }
      schedule()
    }
    const schedule = () => {
      clearTimeout(timer)
      const ms = intervalRef.current(latest)
      if (ms != null && !ctrl.signal.aborted) timer = setTimeout(run, ms)
    }
    const onVisible = () => {
      if (!document.hidden) {
        clearTimeout(timer)
        void run()
      }
    }

    void run()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      ctrl.abort()
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [tick])

  const refresh = useCallback(() => setTick((t) => t + 1), [])
  return { data, error, updatedAt, loading, refresh }
}
