import type { Conference, Game, GameType, PlayoffSeed } from '../types'
import { matchupProb } from './ratings'
import { isFinal } from './standings'

export type Round = 'WC' | 'DIV' | 'CON' | 'SB'
export type BracketPicks = Record<string, string> // slot id -> winning team id

export interface Matchup {
  slot: string
  round: Round
  top?: PlayoffSeed // higher seed / home team
  bottom?: PlayoffSeed
  winner?: PlayoffSeed
  locked: boolean // decided by a real game result
}

export interface ConferenceBracket {
  wildCard: Matchup[]
  divisional: Matchup[]
  championship: Matchup
}

export interface Bracket {
  AFC: ConferenceBracket
  NFC: ConferenceBracket
  superBowl: Matchup
}

const ROUND_GAME_TYPE: Record<Round, GameType> = { WC: 'WC', DIV: 'DIV', CON: 'CON', SB: 'SB' }

function decide(
  slot: string,
  round: Round,
  a: PlayoffSeed | undefined,
  b: PlayoffSeed | undefined,
  picks: BracketPicks,
  games: Game[],
  sortBySeed = true,
): Matchup {
  const [top, bottom] = sortBySeed && a && b && b.seed < a.seed ? [b, a] : [a, b]
  if (!top || !bottom) return { slot, round, top, bottom, locked: false }

  const ids = [top.standing.team.id, bottom.standing.team.id]
  const real = games.find(
    (g) =>
      g.gameType === ROUND_GAME_TYPE[round] &&
      isFinal(g) &&
      !g.picked &&
      ids.includes(g.home) &&
      ids.includes(g.away),
  )
  const winnerId = real ? (real.homeScore! > real.awayScore! ? real.home : real.away) : picks[slot]
  const winner = [top, bottom].find((s) => s.standing.team.id === winnerId)
  return { slot, round, top, bottom, winner, locked: !!real }
}

function conferenceBracket(conf: Conference, seeds: PlayoffSeed[], picks: BracketPicks, games: Game[]): ConferenceBracket {
  const bySeed = (n: number) => seeds.find((s) => s.seed === n)
  const wildCard = (
    [
      [2, 7],
      [3, 6],
      [4, 5],
    ] as const
  ).map(([h, l], i) => decide(`${conf}-WC-${i}`, 'WC', bySeed(h), bySeed(l), picks, games))

  // Divisional round re-seeds: #1 hosts the lowest remaining seed.
  const winners = wildCard.map((m) => m.winner)
  let divisional: Matchup[]
  if (winners.every(Boolean)) {
    const [lowest, middle, highest] = (winners as PlayoffSeed[]).sort((a, b) => b.seed - a.seed)
    divisional = [
      decide(`${conf}-DIV-0`, 'DIV', bySeed(1), lowest, picks, games),
      decide(`${conf}-DIV-1`, 'DIV', highest, middle, picks, games),
    ]
  } else {
    divisional = [
      decide(`${conf}-DIV-0`, 'DIV', bySeed(1), undefined, picks, games),
      decide(`${conf}-DIV-1`, 'DIV', undefined, undefined, picks, games),
    ]
  }

  const championship = decide(`${conf}-CON`, 'CON', divisional[0].winner, divisional[1].winner, picks, games)
  return { wildCard, divisional, championship }
}

export function buildBracket(
  seeds: Record<Conference, PlayoffSeed[]>,
  picks: BracketPicks,
  games: Game[],
): Bracket {
  const AFC = conferenceBracket('AFC', seeds.AFC, picks, games)
  const NFC = conferenceBracket('NFC', seeds.NFC, picks, games)
  const superBowl = decide('SB', 'SB', AFC.championship.winner, NFC.championship.winner, picks, games, false)
  return { AFC, NFC, superBowl }
}

/** Picks where the higher seed wins every undecided game. */
export function chalkPicks(seeds: Record<Conference, PlayoffSeed[]>, games: Game[]): BracketPicks {
  const picks: BracketPicks = {}
  // Each pass fills one more round; four passes covers WC → SB.
  for (let i = 0; i < 4; i++) {
    const b = buildBracket(seeds, picks, games)
    const all = [b.AFC, b.NFC].flatMap((c) => [...c.wildCard, ...c.divisional, c.championship])
    for (const m of [...all, b.superBowl]) {
      if (m.top && m.bottom && !m.winner) {
        const fav = m.round === 'SB' ? (m.top.standing.winPct >= m.bottom.standing.winPct ? m.top : m.bottom) : m.top
        picks[m.slot] = fav.standing.team.id
      }
    }
  }
  return picks
}

// ---------- playoff simulation ----------

const allMatchups = (b: Bracket) => [
  ...[b.AFC, b.NFC].flatMap((c) => [...c.wildCard, ...c.divisional, c.championship]),
  b.superBowl,
]

/** One random playoff run: winners chosen by team strength (higher seed at home, Super Bowl neutral). */
export function simulatePlayoffs(
  seeds: Record<Conference, PlayoffSeed[]>,
  ratings: Map<string, number>,
  games: Game[],
  rng: () => number = Math.random,
): BracketPicks {
  const picks: BracketPicks = {}
  for (let round = 0; round < 4; round++) {
    for (const m of allMatchups(buildBracket(seeds, picks, games))) {
      if (!m.top || !m.bottom || m.winner) continue
      const a = m.top.standing.team.id
      const b = m.bottom.standing.team.id
      picks[m.slot] = rng() < matchupProb(a, b, ratings, m.round === 'SB') ? a : b
    }
  }
  return picks
}

export interface PlayoffOdds {
  teamId: string
  conference: Conference
  seed: number
  divisional: number // reached the divisional round
  confGame: number // reached the conference championship
  superBowl: number // reached the Super Bowl
  champion: number
}

/** Run the playoffs `n` times and count how far each team gets. */
export function playoffOdds(
  seeds: Record<Conference, PlayoffSeed[]>,
  ratings: Map<string, number>,
  games: Game[],
  n = 1000,
): PlayoffOdds[] {
  const odds = new Map<string, PlayoffOdds>()
  for (const conf of ['AFC', 'NFC'] as const) {
    for (const s of seeds[conf]) {
      odds.set(s.standing.team.id, {
        teamId: s.standing.team.id, conference: conf, seed: s.seed,
        divisional: 0, confGame: 0, superBowl: 0, champion: 0,
      })
    }
  }
  for (let i = 0; i < n; i++) {
    const b = buildBracket(seeds, simulatePlayoffs(seeds, ratings, games), games)
    for (const c of [b.AFC, b.NFC]) {
      for (const m of c.divisional) for (const s of [m.top, m.bottom]) if (s) odds.get(s.standing.team.id)!.divisional++
      for (const s of [c.championship.top, c.championship.bottom]) if (s) odds.get(s.standing.team.id)!.confGame++
    }
    for (const s of [b.superBowl.top, b.superBowl.bottom]) if (s) odds.get(s.standing.team.id)!.superBowl++
    if (b.superBowl.winner) odds.get(b.superBowl.winner.standing.team.id)!.champion++
  }
  return [...odds.values()]
    .map((o) => ({ ...o, divisional: o.divisional / n, confGame: o.confGame / n, superBowl: o.superBowl / n, champion: o.champion / n }))
    .sort((a, b) => b.champion - a.champion)
}

// ---------- editing helpers (Interactive Bracket) ----------

export const ROUND_ORDER: Round[] = ['WC', 'DIV', 'CON', 'SB']
export type AdvanceTarget = Round | 'CHAMP'

/** Drop picks that no longer apply (their team isn't in that matchup any more). */
export function prunePicks(seeds: Record<Conference, PlayoffSeed[]>, picks: BracketPicks, games: Game[]): BracketPicks {
  const kept: BracketPicks = {}
  // Rebuild round by round so a dropped early pick also clears what depended on it.
  for (let i = 0; i < 4; i++) {
    for (const m of allMatchups(buildBracket(seeds, kept, games))) {
      const p = picks[m.slot]
      if (!m.locked && p && [m.top, m.bottom].some((s) => s?.standing.team.id === p)) kept[m.slot] = p
    }
  }
  return kept
}

export interface AdvanceResult {
  picks: BracketPicks
  /** False when the team stopped short of the target (a real result blocked it). */
  complete: boolean
  /** Other open games that were filled in (via `fill`) so later rounds could form. */
  autoFilled: number
}

/**
 * Move `teamId` forward until it plays in round `target` (or wins it all for
 * 'CHAMP'), picking it to win every game on the way. The Divisional round
 * re-seeds, so it can't form until every Wild Card game in that conference has
 * a winner; open games blocking the way are decided by `fill` (e.g. the favorite).
 * Returns null when the team can't move at all.
 */
export function advanceTeam(
  seeds: Record<Conference, PlayoffSeed[]>,
  picks: BracketPicks,
  games: Game[],
  teamId: string,
  target: AdvanceTarget,
  fill?: (m: Matchup) => string,
): AdvanceResult | null {
  const goal = target === 'CHAMP' ? 4 : ROUND_ORDER.indexOf(target)
  let next = { ...picks }
  let moved = false
  let autoFilled = 0
  const done = (complete: boolean) => ({ picks: prunePicks(seeds, next, games), complete, autoFilled })
  for (let step = 0; step < 12; step++) {
    const b = buildBracket(seeds, next, games)
    const all = allMatchups(b)
    const mine = all.filter((m) => m.top?.standing.team.id === teamId || m.bottom?.standing.team.id === teamId)
    if (!mine.length) return null
    const furthest = mine.reduce((a, m) => (ROUND_ORDER.indexOf(m.round) > ROUND_ORDER.indexOf(a.round) ? m : a))
    const at = ROUND_ORDER.indexOf(furthest.round)
    const wonIt = furthest.winner?.standing.team.id === teamId
    if (at >= goal || (wonIt && at + 1 >= goal)) return done(true)
    const waiting = wonIt || !furthest.top || !furthest.bottom
    if (waiting) {
      // The next game isn't set yet (re-seeding / opponent TBD): decide the other open
      // games it depends on: this conference's earlier rounds, plus the other
      // conference when heading to the Super Bowl.
      const conf = furthest.slot.slice(0, 3)
      const blocking = (m: Matchup) =>
        m.round !== 'SB' &&
        ROUND_ORDER.indexOf(m.round) < goal &&
        (m.slot.startsWith(conf) || goal >= 3) &&
        m.top?.standing.team.id !== teamId &&
        m.bottom?.standing.team.id !== teamId
      const open = all.filter((m) => blocking(m) && m.top && m.bottom && !m.winner && !m.locked)
      if (!open.length || !fill) return moved || autoFilled ? done(false) : null
      for (const m of open) next = { ...next, [m.slot]: fill(m) }
      autoFilled += open.length
      continue
    }
    if (furthest.locked) return moved ? done(false) : null
    next = { ...next, [furthest.slot]: teamId }
    moved = true
  }
  return done(true)
}

/** Picks where the stronger team (by rating, with home field) wins every undecided game. */
export function favoritePicks(seeds: Record<Conference, PlayoffSeed[]>, ratings: Map<string, number>, games: Game[]): BracketPicks {
  const picks: BracketPicks = {}
  for (let round = 0; round < 4; round++) {
    for (const m of allMatchups(buildBracket(seeds, picks, games))) {
      if (!m.top || !m.bottom || m.winner) continue
      const a = m.top.standing.team.id
      const b = m.bottom.standing.team.id
      picks[m.slot] = matchupProb(a, b, ratings, m.round === 'SB') >= 0.5 ? a : b
    }
  }
  return picks
}
