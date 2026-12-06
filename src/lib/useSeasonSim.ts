import { useEffect, useRef, useState } from 'react'
import type { Game } from '../types'
import type { SimResult } from './simulate'

const RUNS = 1000

/**
 * Season simulation in a Web Worker. Re-runs (debounced) whenever games/picks
 * change; a newer request makes older results get ignored.
 */
export function useSeasonSim(games: Game[], week: number) {
  const [result, setResult] = useState<SimResult | null>(null)
  const [running, setRunning] = useState(false)
  const workerRef = useRef<Worker | null>(null)
  const reqId = useRef(0)

  useEffect(() => {
    const worker = new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<SimResult>) => {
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
      workerRef.current?.postMessage({ id, games, week, n: RUNS })
    }, 400)
    return () => clearTimeout(t)
  }, [games, week])

  return { result, running }
}
