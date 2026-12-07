// nflverse odds data vs ESPN's line: who each source has favored.

import { useEffect, useState } from 'react'
import { fetchSummary, lineFavorite } from './espnLive'
import { favorite } from './matchup'
import type { Game } from '../types'

/** True when nflverse and ESPN name different favorites. */
export function sourcesDisagree(g: Game, espnLine: string | null | undefined): boolean {
  const a = favorite(g)
  const b = lineFavorite(espnLine)
  return !!(a && b && a !== b)
}

/** ESPN's line for a game, from its game summary (kept after the game ends). */
export function useEspnLine(espnId: string | undefined, enabled: boolean): string | null {
  const [line, setLine] = useState<string | null>(null)
  useEffect(() => {
    if (!espnId || !enabled) return
    const ctrl = new AbortController()
    fetchSummary(espnId, ctrl.signal)
      .then((s) => setLine(s.line))
      .catch(() => {})
    return () => ctrl.abort()
  }, [espnId, enabled])
  return line
}
