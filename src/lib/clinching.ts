// Clinching / elimination math.
//
// Everything works in "points": 2 per win, 1 per tie, so every team's final
// total lands somewhere in [floor, ceiling] (current points .. current + 2 per
// game left). The checks below are deliberately conservative: a team only
// counts as clinched when no possible outcome can catch it *even if every tie
// in the standings went against it*. Real NFL tiebreakers sometimes clinch a
// spot earlier than this, so we may show "alive" a week before the NFL does.

import { DIVISIONS } from '../data/teams'
import type { Game, TeamStanding } from '../types'
import { conferenceRanking, isFinal, type Standings } from './standings'

export type Goal = 'topSeed' | 'division' | 'playoffs'
export type Status = 'clinched' | 'eliminated' | 'alive'

export const GOAL_LABEL: Record<Goal, string> = {
  topSeed: '#1 seed',
  division: 'division',
  playoffs: 'playoff berth',
}

interface Bounds {
  floor: number
  ceiling: number
}
type BoundsMap = Map<string, Bounds>

/** One way to clinch this week: maybe win your own game, plus losses by these teams. */
export interface ClinchPath {
  needsWin: boolean
  needLosses: string[] // team ids that must lose
}

export interface Scenario {
  goal: Goal
  paths: ClinchPath[]
  blockers: string[] // teams whose win this week hurts the clinch
}

export interface TeamClinch {
  standing: TeamStanding
  status: Record<Goal, Status>
  /** Team wins + division-rival losses needed to lock up the division. */
  divisionMagic: number | null
  week: number
  opponent: string | null // this week's opponent, null on a bye
  scenarios: Scenario[]
}

// ---------- core checks ----------

const sameConf = (a: TeamStanding, b: TeamStanding) => a.team.conference === b.team.conference
const sameDiv = (a: TeamStanding, b: TeamStanding) => sameConf(a, b) && a.team.division === b.team.division

function others(s: Standings, me: TeamStanding, filter: (o: TeamStanding) => boolean) {
  return s.list.filter((o) => o.team.id !== me.team.id && filter(o))
}

export function isClinched(goal: Goal, me: TeamStanding, s: Standings, b: BoundsMap): boolean {
  const floor = b.get(me.team.id)!.floor
  const canReach = (o: TeamStanding) => b.get(o.team.id)!.ceiling >= floor

  if (goal === 'topSeed') return others(s, me, (o) => sameConf(me, o) && canReach(o)).length === 0
  if (goal === 'division') return others(s, me, (o) => sameDiv(me, o) && canReach(o)).length === 0

  // Playoffs: win the division, or be guaranteed a top-3 spot among non-division-winners.
  // In each division at most (threats - 1) non-winners can finish at/above our floor.
  if (isClinched('division', me, s, b)) return true
  let nonWinnersAhead = 0
  for (const div of DIVISIONS) {
    const threats = others(s, me, (o) => sameConf(me, o) && o.team.division === div && canReach(o)).length
    nonWinnersAhead += Math.max(threats - 1, 0)
  }
  return nonWinnersAhead <= 2
}

function isEliminated(goal: Goal, me: TeamStanding, s: Standings, b: BoundsMap): boolean {
  const ceiling = b.get(me.team.id)!.ceiling
  const locked = (o: TeamStanding) => b.get(o.team.id)!.floor > ceiling

  if (goal === 'topSeed') return others(s, me, (o) => sameConf(me, o) && locked(o)).length > 0
  if (goal === 'division') return others(s, me, (o) => sameDiv(me, o) && locked(o)).length > 0

  if (!isEliminated('division', me, s, b)) return false
  let nonWinnersAhead = 0
  for (const div of DIVISIONS) {
    const locks = others(s, me, (o) => sameConf(me, o) && o.team.division === div && locked(o)).length
    nonWinnersAhead += Math.max(locks - 1, 0)
  }
  return nonWinnersAhead >= 3
}

function statusOf(goal: Goal, me: TeamStanding, s: Standings, b: BoundsMap): Status {
  if (isClinched(goal, me, s, b)) return 'clinched'
  if (isEliminated(goal, me, s, b)) return 'eliminated'
  return 'alive'
}

// ---------- scenario search ----------

export function initialBounds(s: Standings): BoundsMap {
  const m: BoundsMap = new Map()
  for (const t of s.list) {
    const pts = 2 * t.record.wins + t.record.ties
    m.set(t.team.id, { floor: pts, ceiling: pts + 2 * t.remaining })
  }
  return m
}

/** Copy of bounds with these (winner, loser) results applied. */
function withResults(b: BoundsMap, results: [winner: string, loser: string][]): BoundsMap {
  const m = new Map(b)
  for (const [w, l] of results) {
    const wb = m.get(w)!
    const lb = m.get(l)!
    m.set(w, { ...wb, floor: wb.floor + 2 })
    m.set(l, { ...lb, ceiling: lb.ceiling - 2 })
  }
  return m
}

function* subsets<T>(items: T[], size: number, start = 0, acc: T[] = []): Generator<T[]> {
  if (acc.length === size) {
    yield acc
    return
  }
  for (let i = start; i < items.length; i++) yield* subsets(items, size, i + 1, [...acc, items[i]])
}

const MAX_HELP = 3 // most other-team losses we'll search for
const MAX_CANDIDATES = 12

function findPaths(
  goal: Goal,
  me: TeamStanding,
  s: Standings,
  base: BoundsMap,
  weekGames: Game[],
  myGame: Game | undefined,
): ClinchPath[] {
  const myId = me.team.id
  const oppId = myGame ? (myGame.home === myId ? myGame.away : myGame.home) : null
  const gameOf = new Map<string, Game>()
  for (const g of weekGames) {
    gameOf.set(g.home, g)
    gameOf.set(g.away, g)
  }
  const opponentOf = (id: string) => {
    const g = gameOf.get(id)!
    return g.home === id ? g.away : g.home
  }

  const paths: ClinchPath[] = []
  const isSuperset = (needsWin: boolean, losses: string[]) =>
    paths.some((p) => (!p.needsWin || needsWin) && p.needLosses.every((id) => losses.includes(id)))

  // Without our own win first (a path that works even if we lose is strictly better).
  const ownOutcomes: { needsWin: boolean; bounds: BoundsMap }[] = []
  if (myGame && oppId) {
    ownOutcomes.push({ needsWin: false, bounds: withResults(base, [[oppId, myId]]) })
    ownOutcomes.push({ needsWin: true, bounds: withResults(base, [[myId, oppId]]) })
  } else {
    ownOutcomes.push({ needsWin: false, bounds: base })
  }

  for (const { needsWin, bounds } of ownOutcomes) {
    const floor = bounds.get(myId)!.floor
    // Only teams that can still reach us and play this week can help by losing.
    const candidates = s.list
      .filter(
        (o) =>
          o.team.id !== myId &&
          o.team.id !== oppId &&
          gameOf.has(o.team.id) &&
          (goal === 'division' ? sameDiv(me, o) : sameConf(me, o)) &&
          bounds.get(o.team.id)!.ceiling >= floor,
      )
      .sort((a, b) => bounds.get(b.team.id)!.ceiling - bounds.get(a.team.id)!.ceiling)
      .slice(0, MAX_CANDIDATES)
      .map((o) => o.team.id)

    for (let size = 0; size <= MAX_HELP; size++) {
      for (const losers of subsets(candidates, size)) {
        // Two helpers in the same game can't both lose.
        if (new Set(losers.map((id) => gameOf.get(id)!.id)).size !== losers.length) continue
        if (isSuperset(needsWin, losers)) continue
        const b = withResults(bounds, losers.map((id) => [opponentOf(id), id]))
        if (isClinched(goal, me, s, b)) paths.push({ needsWin, needLosses: [...losers] })
      }
    }
  }
  return paths.slice(0, 4)
}

export function computeClinching(s: Standings, games: Game[], week: number): Map<string, TeamClinch> {
  const base = initialBounds(s)
  const weekGames = games.filter((g) => g.gameType === 'REG' && g.week === week && !isFinal(g))
  const result = new Map<string, TeamClinch>()

  for (const me of s.list) {
    const id = me.team.id
    const myGame = weekGames.find((g) => g.home === id || g.away === id)
    const opponent = myGame ? (myGame.home === id ? myGame.away : myGame.home) : null
    const status = {
      topSeed: statusOf('topSeed', me, s, base),
      division: statusOf('division', me, s, base),
      playoffs: statusOf('playoffs', me, s, base),
    }

    let divisionMagic: number | null = null
    if (status.division === 'alive') {
      const floor = base.get(id)!.floor
      const worst = Math.max(...others(s, me, (o) => sameDiv(me, o)).map((o) => base.get(o.team.id)!.ceiling))
      divisionMagic = Math.max(Math.floor((worst - floor) / 2) + 1, 0)
    }

    const scenarios: Scenario[] = []
    for (const goal of ['topSeed', 'division', 'playoffs'] as Goal[]) {
      if (status[goal] !== 'alive') continue
      const paths = findPaths(goal, me, s, base, weekGames, myGame)
      if (!paths.length) continue
      const blockers = new Set<string>()
      if (opponent && paths.some((p) => p.needsWin)) blockers.add(opponent)
      for (const p of paths) p.needLosses.forEach((t) => blockers.add(t))
      scenarios.push({ goal, paths, blockers: [...blockers] })
    }

    result.set(id, { standing: me, status, divisionMagic, week, opponent, scenarios })
  }
  return result
}

/** Standings-table marker: z = #1 seed, y = division, x = playoffs, e = eliminated. */
export function clinchMarker(c: TeamClinch | undefined): string {
  if (!c) return ''
  if (c.status.topSeed === 'clinched') return 'z'
  if (c.status.division === 'clinched') return 'y'
  if (c.status.playoffs === 'clinched') return 'x'
  if (c.status.playoffs === 'eliminated') return 'e'
  return ''
}

/** Conference teams in seed order, for display. */
export const rankedClinch = (s: Standings, clinch: Map<string, TeamClinch>, conf: 'AFC' | 'NFC') =>
  conferenceRanking(s, conf).map((seed) => ({ seed, clinch: clinch.get(seed.standing.team.id)! }))
