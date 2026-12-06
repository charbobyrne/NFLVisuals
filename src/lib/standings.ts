import { DIVISIONS } from '../data/teams'
import type { Conference, Division, Game, GamePicks, PlayoffSeed, Team, TeamStanding, WLT } from '../types'

export const isFinal = (g: Game) => g.homeScore !== null && g.awayScore !== null

const emptyWLT = (): WLT => ({ wins: 0, losses: 0, ties: 0 })

export function pct({ wins, losses, ties }: WLT): number {
  const n = wins + losses + ties
  return n === 0 ? 0 : (wins + ties / 2) / n
}

export const formatWLT = (r: WLT) => `${r.wins}-${r.losses}${r.ties ? `-${r.ties}` : ''}`
export const formatPct = (p: number) => p.toFixed(3).replace(/^0/, '')

/** Fill unplayed games with the user's picks (as 1-0 / 0-1 / 0-0 results). */
export function applyPicks(games: Game[], picks: GamePicks): Game[] {
  return games.map((g) => {
    const p = picks[g.id]
    if (!p || isFinal(g)) return g
    return { ...g, homeScore: p === 'home' ? 1 : 0, awayScore: p === 'away' ? 1 : 0, picked: true }
  })
}

export interface Standings {
  list: TeamStanding[]
  byId: Map<string, TeamStanding>
  /** Head-to-head record, keyed `${team}|${opponent}`. */
  h2h: Map<string, WLT>
  /** Completed games per team, for common-games and strength-of-victory tiebreakers. */
  results: Map<string, { opp: string; res: 'W' | 'L' | 'T' }[]>
  /** Every scheduled regular-season opponent (played or not), for strength of schedule. */
  schedule: Map<string, string[]>
}

function addResult(r: WLT, ours: number, theirs: number) {
  if (ours > theirs) r.wins++
  else if (ours < theirs) r.losses++
  else r.ties++
}

export function computeStandings(teams: Team[], games: Game[]): Standings {
  const byId = new Map<string, TeamStanding>()
  for (const team of teams) {
    byId.set(team.id, { team, record: emptyWLT(), divRecord: emptyWLT(), confRecord: emptyWLT(), winPct: 0, remaining: 0 })
  }
  const h2h = new Map<string, WLT>()
  const results = new Map(teams.map((t) => [t.id, [] as { opp: string; res: 'W' | 'L' | 'T' }[]]))
  const schedule = new Map(teams.map((t) => [t.id, [] as string[]]))

  for (const g of games) {
    if (g.gameType !== 'REG') continue
    const home = byId.get(g.home)
    const away = byId.get(g.away)
    if (!home || !away) continue
    schedule.get(g.home)!.push(g.away)
    schedule.get(g.away)!.push(g.home)
    if (!isFinal(g)) {
      home.remaining++
      away.remaining++
      continue
    }
    const sameConf = home.team.conference === away.team.conference
    const sameDiv = sameConf && home.team.division === away.team.division
    const sides: [TeamStanding, TeamStanding, number, number][] = [
      [home, away, g.homeScore!, g.awayScore!],
      [away, home, g.awayScore!, g.homeScore!],
    ]
    for (const [me, opp, ours, theirs] of sides) {
      addResult(me.record, ours, theirs)
      if (sameConf) addResult(me.confRecord, ours, theirs)
      if (sameDiv) addResult(me.divRecord, ours, theirs)
      const key = `${me.team.id}|${opp.team.id}`
      if (!h2h.has(key)) h2h.set(key, emptyWLT())
      addResult(h2h.get(key)!, ours, theirs)
      results.get(me.team.id)!.push({ opp: opp.team.id, res: ours > theirs ? 'W' : ours < theirs ? 'L' : 'T' })
    }
  }
  for (const s of byId.values()) s.winPct = pct(s.record)
  return { list: [...byId.values()], byId, h2h, results, schedule }
}

// ---------------------------------------------------------------------------
// NFL tiebreaking procedures
// https://operations.nfl.com/the-rules/nfl-tie-breaking-procedures/
//
// Division (2+ clubs): head-to-head -> division record -> common games ->
//   conference record -> strength of victory -> strength of schedule.
// Wild card / seeding: first keep only the best club from each division, then
//   head-to-head (2 clubs: if they played; 3+: only a sweep) -> conference
//   record -> common games (min. 4) -> strength of victory -> strength of schedule.
// When any club drops out of a 3+-club tie, the rest restart at step 1.
// Point-based steps and the coin toss are replaced by alphabetical order.
// ---------------------------------------------------------------------------

const EPS = 1e-9
type TieKind = 'division' | 'conference'
type Step = (group: TeamStanding[], s: Standings) => number[] | null

const combinedPct = (records: WLT[]) =>
  pct(records.reduce((a, r) => ({ wins: a.wins + r.wins, losses: a.losses + r.losses, ties: a.ties + r.ties }), emptyWLT()))

function recordVs(s: Standings, id: string, opps: Set<string>): WLT {
  const r = emptyWLT()
  for (const { opp, res } of s.results.get(id) ?? []) {
    if (!opps.has(opp)) continue
    if (res === 'W') r.wins++
    else if (res === 'L') r.losses++
    else r.ties++
  }
  return r
}

/** Record in games among the tied clubs only. */
const headToHeadPct: Step = (group, s) => {
  const ids = group.map((t) => t.team.id)
  const recs = group.map((t) => recordVs(s, t.team.id, new Set(ids.filter((x) => x !== t.team.id))))
  if (recs.every((r) => r.wins + r.losses + r.ties === 0)) return null
  return recs.map(pct)
}

/** Wild card head-to-head: 2 clubs if they met; 3+ clubs only if one swept, or was swept by, all the others. */
const headToHeadSweep: Step = (group, s) => {
  if (group.length === 2) return headToHeadPct(group, s)
  const sweptAll = (t: TeamStanding, wins: boolean) =>
    group.every((o) => {
      if (o === t) return true
      const r = s.h2h.get(`${t.team.id}|${o.team.id}`)
      if (!r) return false
      return wins ? r.wins > 0 && r.losses === 0 && r.ties === 0 : r.losses > 0 && r.wins === 0 && r.ties === 0
    })
  const sweeper = group.find((t) => sweptAll(t, true))
  if (sweeper) return group.map((t) => (t === sweeper ? 1 : 0))
  const swept = group.find((t) => sweptAll(t, false))
  if (swept) return group.map((t) => (t === swept ? 0 : 1))
  return null
}

const divisionPct: Step = (group) => group.map((t) => pct(t.divRecord))
const conferencePct: Step = (group) => group.map((t) => pct(t.confRecord))

function commonGames(minGames: number): Step {
  return (group, s) => {
    const ids = new Set(group.map((t) => t.team.id))
    const oppSets = group.map((t) => new Set((s.results.get(t.team.id) ?? []).map((r) => r.opp)))
    const common = new Set([...oppSets[0]].filter((o) => !ids.has(o) && oppSets.every((set) => set.has(o))))
    if (!common.size) return null
    const recs = group.map((t) => recordVs(s, t.team.id, common))
    if (recs.some((r) => r.wins + r.losses + r.ties < minGames)) return null
    return recs.map(pct)
  }
}

/** Combined record of the teams each club has beaten. */
const strengthOfVictory: Step = (group, s) =>
  group.map((t) =>
    combinedPct((s.results.get(t.team.id) ?? []).filter((r) => r.res === 'W').map((r) => s.byId.get(r.opp)!.record)),
  )

/** Combined record of every opponent on the schedule. */
const strengthOfSchedule: Step = (group, s) =>
  group.map((t) => combinedPct((s.schedule.get(t.team.id) ?? []).map((o) => s.byId.get(o)!.record)))

const STEPS: Record<TieKind, Step[]> = {
  division: [headToHeadPct, divisionPct, commonGames(0), conferencePct, strengthOfVictory, strengthOfSchedule],
  conference: [headToHeadSweep, conferencePct, commonGames(4), strengthOfVictory, strengthOfSchedule],
}

/** The club that wins a tie among clubs with the same win percentage. */
function breakTie(group: TeamStanding[], kind: TieKind, s: Standings): TeamStanding {
  if (group.length === 1) return group[0]

  if (kind === 'conference') {
    // Only the highest-ranked club from each division continues.
    const byDiv = new Map<string, TeamStanding[]>()
    for (const t of group) byDiv.set(t.team.division, [...(byDiv.get(t.team.division) ?? []), t])
    if (byDiv.size < group.length) {
      return breakTie([...byDiv.values()].map((g) => rankTeams(g, 'division', s)[0]), kind, s)
    }
  }

  for (const step of STEPS[kind]) {
    const vals = step(group, s)
    if (!vals) continue
    const max = Math.max(...vals)
    const best = group.filter((_, i) => vals[i] > max - EPS)
    if (best.length === 1) return best[0]
    if (best.length < group.length) return breakTie(best, kind, s) // restart with the clubs still tied
  }
  return [...group].sort((a, b) => a.team.id.localeCompare(b.team.id))[0] // coin-toss stand-in
}

/** Order clubs by win% with NFL tiebreakers, re-running the tiebreak after each club is placed. */
export function rankTeams(list: TeamStanding[], kind: TieKind, s: Standings): TeamStanding[] {
  const out: TeamStanding[] = []
  let rest = [...list]
  while (rest.length) {
    const top = Math.max(...rest.map((t) => t.winPct))
    const winner = breakTie(
      rest.filter((t) => t.winPct > top - EPS),
      kind,
      s,
    )
    out.push(winner)
    rest = rest.filter((t) => t !== winner)
  }
  return out
}

export function divisionStandings(s: Standings, conference: Conference, division: Division): TeamStanding[] {
  return rankTeams(
    s.list.filter((t) => t.team.conference === conference && t.team.division === division),
    'division',
    s,
  )
}

/** Full conference order: 4 division winners (seeds 1-4), then everyone else (5-16). */
export function conferenceRanking(s: Standings, conference: Conference): PlayoffSeed[] {
  const winners = rankTeams(
    DIVISIONS.map((d) => divisionStandings(s, conference, d)[0]),
    'conference',
    s,
  )
  const winnerIds = new Set(winners.map((w) => w.team.id))
  const rest = rankTeams(
    s.list.filter((t) => t.team.conference === conference && !winnerIds.has(t.team.id)),
    'conference',
    s,
  )
  return [
    ...winners.map((standing, i) => ({ seed: i + 1, standing, divisionWinner: true })),
    ...rest.map((standing, i) => ({ seed: i + 5, standing, divisionWinner: false })),
  ]
}

/** 7 playoff seeds per conference. */
export const playoffSeeds = (s: Standings, conference: Conference) => conferenceRanking(s, conference).slice(0, 7)

const regWeeks = (games: Game[]) =>
  [...new Set(games.filter((g) => g.gameType === 'REG').map((g) => g.week))].sort((a, b) => a - b)

/** Highest regular-season week where every game is final. */
export function lastCompletedWeek(games: Game[]): number {
  let last = 0
  for (const w of regWeeks(games)) {
    if (games.filter((g) => g.gameType === 'REG' && g.week === w).every(isFinal)) last = w
    else break
  }
  return last
}

/** First regular-season week with an unplayed game (or the final week if all are done). */
export function currentWeek(games: Game[]): number {
  const weeks = regWeeks(games)
  return weeks.find((w) => games.some((g) => g.gameType === 'REG' && g.week === w && !isFinal(g))) ?? weeks.at(-1) ?? 1
}

export const regularSeasonWeeks = regWeeks
