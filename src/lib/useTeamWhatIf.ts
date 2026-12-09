import { useEffect, useRef, useState } from 'react'
import type { Game } from '../types'
import type { TeamWhatIfResult } from './teamWhatIf'

const RUNS = 2000

/** One team's what-if simulation in its own worker; re-runs (debounced) when the games or team change. */
export function useTeamWhatIf(games: Game[], team: string) {
  const [result, setResult] = useState<TeamWhatIfResult | null>(null)
  const [running, setRunning] = useState(false)
  const workerRef = useRef<Worker | null>(null)
  const reqId = useRef(0)

  useEffect(() => {
    const worker = new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<TeamWhatIfResult>) => {
      if (e.data.id !== reqId.current) return
      setResult(e.data)
      setRunning(false)
    }
    workerRef.current = worker
    return () => worker.terminate()
  }, [])

  useEffect(() => {
    const id = ++reqId.current
    const t = setTimeout(() => {
      setRunning(true)
      workerRef.current?.postMessage({ kind: 'team', id, games, team, n: RUNS })
    }, 250)
    return () => clearTimeout(t)
  }, [games, team])

  return { result: result?.team === team ? result : null, running }
}
