import type { Conference, Game, GameType, PlayoffSeed } from '../types'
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
