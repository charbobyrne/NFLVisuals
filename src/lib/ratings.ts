import type { Game } from '../types'
import { isFinal } from './standings'

/**
 * Team strength = average point margin in real (not picked) games, shrunk
 * toward 0 early in the season. Roughly "points better than an average team".
 */
export function teamRatings(games: Game[]): Map<string, number> {
  const sum = new Map<string, number>()
  const count = new Map<string, number>()
  for (const g of games) {
    if (g.gameType !== 'REG' || !isFinal(g) || g.picked) continue
    const margin = g.homeScore! - g.awayScore!
    sum.set(g.home, (sum.get(g.home) ?? 0) + margin)
    sum.set(g.away, (sum.get(g.away) ?? 0) - margin)
    count.set(g.home, (count.get(g.home) ?? 0) + 1)
    count.set(g.away, (count.get(g.away) ?? 0) + 1)
  }
  const ratings = new Map<string, number>()
  for (const [id, total] of sum) {
    const n = count.get(id)!
    ratings.set(id, total / (n + 4)) // shrink: 4 phantom average games
  }
  return ratings
}

const HOME_EDGE = 1.5 // points
const logistic = (x: number) => 1 / (1 + Math.exp(-x))

/** Win probability for `a` against `b` from a point edge (≈ 7-point favorite → 75%). */
export const probFromPoints = (points: number) => logistic(points / 6)

/** Chance the home team wins a regular-season game: Vegas line if we have one, else ratings. */
export function homeWinProb(g: Game, ratings: Map<string, number>): number {
  if (g.spread !== null && g.spread !== undefined) return probFromPoints(g.spread)
  return probFromPoints((ratings.get(g.home) ?? 0) - (ratings.get(g.away) ?? 0) + HOME_EDGE)
}

/** Chance `a` beats `b` in a playoff game (`a` at home unless neutral). */
export function matchupProb(a: string, b: string, ratings: Map<string, number>, neutral = false): number {
  return probFromPoints((ratings.get(a) ?? 0) - (ratings.get(b) ?? 0) + (neutral ? 0 : HOME_EDGE))
}
