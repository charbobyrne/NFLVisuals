// One team's what-if: plays out the rest of the season and the playoffs many
// times (same method as simulate.ts) and keeps everything about that team:
// seeds, the record it takes to get in, how each of its games and every other
// open game moves its odds, how far it goes in the playoffs and against whom.
// Runs in the worker (sim.worker.ts).

import { TEAMS } from '../data/teams'
import type { Game } from '../types'
import { buildBracket, simulatePlayoffs, type Matchup } from './bracket'
import { homeWinProb, teamRatings } from './ratings'
import { computeStandings, isFinal, playoffSeeds } from './standings'

export interface TeamWhatIfRequest {
  kind: 'team'
  id: number
  games: Game[] // real results + every pick and locked what-if result
  team: string
  n: number
}

/** Odds counted three ways for a slice of the runs. */
export interface Tally {
  n: number
  playoffs: number
  division: number
  topSeed: number
}

export interface TeamWhatIfResult {
  kind: 'team'
  id: number
  team: string
  n: number
  all: Tally
  champion: number
  /** seeds[0] = missed, seeds[k] = finished as the #k seed (counts). */
  seeds: number[]
  /** Runs that reached each stage: made it, divisional round (won or bye), conference title game, Super Bowl, won it. */
  rounds: { made: number; divisional: number; conference: number; superBowl: number; champion: number }
  /** By final record ("11-6", "10-6-1"). */
  byRecord: Record<string, Tally & { wins: number }>
  /** Open games: the team's odds when the home team wins and when the away team wins. */
  games: Record<string, { pHome: number; home: Tally; away: Tally }>
  /** First playoff opponent (wild card, or divisional for a #1 seed): counts. */
  firstOpp: Record<string, number>
  /** By seed: runs, conference title games, Super Bowl trips and titles from that seed. */
  bySeed: Record<number, { n: number; conference: number; superBowl: number; champion: number }>
}

const played = (g: Game, homeWins: boolean): Game => ({ ...g, homeScore: homeWins ? 1 : 0, awayScore: homeWins ? 0 : 1, picked: true })
const tally = (): Tally => ({ n: 0, playoffs: 0, division: 0, topSeed: 0 })
const has = (m: Matchup, team: string) => m.top?.standing.team.id === team || m.bottom?.standing.team.id === team

export function runTeamWhatIf({ id, games, team, n }: TeamWhatIfRequest, rng: () => number = Math.random): TeamWhatIfResult {
  const ratings = teamRatings(games)
  const open = games.map((g, i) => (g.gameType === 'REG' && !isFinal(g) ? i : -1)).filter((i) => i >= 0)
  const probs = open.map((i) => homeWinProb(games[i], ratings))
  const res: TeamWhatIfResult = {
    kind: 'team',
    id,
    team,
    n,
    all: tally(),
    champion: 0,
    seeds: Array(8).fill(0),
    rounds: { made: 0, divisional: 0, conference: 0, superBowl: 0, champion: 0 },
    byRecord: {},
    games: Object.fromEntries(open.map((i, k) => [games[i].id, { pHome: probs[k], home: tally(), away: tally() }])),
    firstOpp: {},
    bySeed: {},
  }
  const conf = TEAMS.find((t) => t.id === team)?.conference ?? 'AFC'
  const add = (t: Tally, made: boolean, div: boolean, top: boolean) => {
    t.n++
    if (made) t.playoffs++
    if (div) t.division++
    if (top) t.topSeed++
  }

  for (let run = 0; run < n; run++) {
    const homeWon = open.map((_, k) => rng() < probs[k])
    const final = games.slice()
    open.forEach((i, k) => (final[i] = played(games[i], homeWon[k])))
    const s = computeStandings(TEAMS, final)
    const seeds = { AFC: playoffSeeds(s, 'AFC'), NFC: playoffSeeds(s, 'NFC') }
    const mine = seeds[conf].find((x) => x.standing.team.id === team)
    const seed = mine?.seed ?? 0
    const made = !!mine
    const div = !!mine?.divisionWinner
    const top = seed === 1
    add(res.all, made, div, top)
    res.seeds[seed]++
    const rec = s.byId.get(team)!.record
    const key = `${rec.wins}-${rec.losses}${rec.ties ? `-${rec.ties}` : ''}`
    const r = (res.byRecord[key] ??= { ...tally(), wins: rec.wins + rec.ties / 2 })
    add(r, made, div, top)
    open.forEach((i, k) => add(homeWon[k] ? res.games[games[i].id].home : res.games[games[i].id].away, made, div, top))

    if (!made) continue
    res.rounds.made++
    const b = buildBracket(seeds, simulatePlayoffs(seeds, ratings, final, rng), final)
    const cb = b[conf]
    const first = seed === 1 ? cb.divisional.find((m) => has(m, team)) : cb.wildCard.find((m) => has(m, team))
    const opp = first && (first.top?.standing.team.id === team ? first.bottom : first.top)
    if (opp) res.firstOpp[opp.standing.team.id] = (res.firstOpp[opp.standing.team.id] ?? 0) + 1
    const bs = (res.bySeed[seed] ??= { n: 0, conference: 0, superBowl: 0, champion: 0 })
    bs.n++
    if (cb.divisional.some((m) => has(m, team))) res.rounds.divisional++
    if (has(cb.championship, team)) {
      res.rounds.conference++
      bs.conference++
    }
    if (has(b.superBowl, team)) {
      res.rounds.superBowl++
      bs.superBowl++
    }
    if (b.superBowl.winner?.standing.team.id === team) {
      res.rounds.champion++
      res.champion++
      bs.champion++
    }
  }
  return res
}
