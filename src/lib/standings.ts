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

  for (const g of games) {
    if (g.gameType !== 'REG') continue
    const home = byId.get(g.home)
    const away = byId.get(g.away)
    if (!home || !away) continue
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
    }
  }
  for (const s of byId.values()) s.winPct = pct(s.record)
  return { list: [...byId.values()], byId, h2h }
}

/**
 * Simplified NFL tiebreakers (pairwise): win% → head-to-head → division win%
 * (same division only) → conference win% → alphabetical.
 * TODO: common games, strength of victory/schedule, multi-team rules.
 */
export function compareTeams(a: TeamStanding, b: TeamStanding, s: Standings): number {
  if (a.winPct !== b.winPct) return b.winPct - a.winPct
  const h = s.h2h.get(`${a.team.id}|${b.team.id}`)
  if (h && pct(h) !== 0.5) return pct(h) > 0.5 ? -1 : 1
  if (a.team.conference === b.team.conference && a.team.division === b.team.division) {
    const d = pct(b.divRecord) - pct(a.divRecord)
    if (d) return d
  }
  const c = pct(b.confRecord) - pct(a.confRecord)
  if (c) return c
  return a.team.id.localeCompare(b.team.id)
}

export const sortStandings = (list: TeamStanding[], s: Standings) => [...list].sort((a, b) => compareTeams(a, b, s))

export function divisionStandings(s: Standings, conference: Conference, division: Division): TeamStanding[] {
  return sortStandings(
    s.list.filter((t) => t.team.conference === conference && t.team.division === division),
    s,
  )
}

/** Full conference order: 4 division winners (seeds 1-4), then everyone else (5-16). */
export function conferenceRanking(s: Standings, conference: Conference): PlayoffSeed[] {
  const winners = sortStandings(DIVISIONS.map((d) => divisionStandings(s, conference, d)[0]), s)
  const winnerIds = new Set(winners.map((w) => w.team.id))
  const rest = sortStandings(
    s.list.filter((t) => t.team.conference === conference && !winnerIds.has(t.team.id)),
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
