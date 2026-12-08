// Confidence-pool predictions for Pick'em. Each week's games get 1..N points
// (N = games that week); the pick you're surest of gets N. Presets range from
// all favorites to lots of upsets, plus a "pool edge" order meant to separate
// you from everyone else picking the same favorites.
//
// Win chances blend the betting market (moneyline, else spread) with a simple
// season model (point margin from games before this week, home field and key
// injuries). The model is what lets an order differ from "sort by the spread".

import { INJURIES } from '../data/context'
import { TEAM_BY_ID } from '../data/teams'
import type { Game } from '../types'
import { formatML, impliedProbs, spreadText } from './matchup'
import { probFromPoints, teamRatings } from './ratings'
import { isFinal } from './standings'
import { kickoffDate } from './time'

export type PresetId = 'safe' | 'safeMed' | 'medium' | 'medHigh' | 'high' | 'pool'

export interface Preset {
  id: PresetId
  label: string
  risk: string
  blurb: string
}

export const PRESETS: Preset[] = [
  { id: 'safe', label: 'Safe', risk: 'Low risk', blurb: 'Every favorite, most likely winner gets the most points.' },
  { id: 'safeMed', label: 'Safe–Medium', risk: 'Low–medium', blurb: 'Favorites plus the single best upset, kept at low points.' },
  { id: 'medium', label: 'Favorites + upsets', risk: 'Medium', blurb: 'Favorites with 2–3 live underdogs, all at the bottom.' },
  { id: 'medHigh', label: 'Medium–High', risk: 'Medium–high', blurb: 'More upsets, and they move up into the middle points.' },
  { id: 'high', label: 'Upsets', risk: 'High risk', blurb: 'Takes every underdog with a real shot and backs them with points.' },
  {
    id: 'pool',
    label: 'Pool edge',
    risk: 'Competitive',
    blurb: 'Ordered to beat other players: mostly favorites, but stacked differently from the crowd, with a cheap contrarian pick or two.',
  },
]

const name = (id: string) => TEAM_BY_ID.get(id)?.name ?? id
const pct = (p: number) => `${Math.round(p * 100)}%`
const HOME_EDGE = 1.5
const MARKET_WEIGHT = 0.7

export interface GameRead {
  g: Game
  /** Blended chance the home team wins. */
  pHome: number
  /** Market-only chance (null = no line yet). */
  marketHome: number | null
  /** Season-model chance. */
  modelHome: number
  fav: string
  dog: string
  /** Key players out/doubtful, per team (only when the injury report covers this week). */
  out: Record<string, string[]>
}

const prob = (r: GameRead, team: string) => (team === r.g.home ? r.pHome : 1 - r.pHome)
const marketProb = (r: GameRead, team: string) => (r.marketHome == null ? null : team === r.g.home ? r.marketHome : 1 - r.marketHome)
const modelProb = (r: GameRead, team: string) => (team === r.g.home ? r.modelHome : 1 - r.modelHome)

export const started = (g: Game, now = Date.now()) => isFinal(g) || kickoffDate(g).getTime() <= now

/** Win chances for one week's games, using only results from before that week. */
export function readWeek(games: Game[], week: number): GameRead[] {
  const ratings = teamRatings(games.filter((g) => g.week < week))
  const injuriesApply = week >= INJURIES.week && week <= INJURIES.week + 1
  return games
    .filter((g) => g.gameType === 'REG' && g.week === week)
    .map((g) => {
      const out: Record<string, string[]> = { [g.home]: [], [g.away]: [] }
      let injuryPts = 0 // points of edge to the home team
      if (injuriesApply && !isFinal(g)) {
        for (const id of [g.home, g.away]) {
          const missing = (INJURIES.teams[id] ?? []).filter((i) => i.key && i.status !== 'Questionable')
          out[id] = missing.map((i) => `${i.name} (${i.pos})`)
          const hit = Math.min(
            4,
            missing.reduce((s, i) => s + (i.pos === 'QB' ? 3 : 0.6), 0),
          )
          injuryPts += id === g.home ? -hit : hit
        }
      }
      const modelHome = probFromPoints((ratings.get(g.home) ?? 0) - (ratings.get(g.away) ?? 0) + HOME_EDGE + injuryPts)
      const implied = impliedProbs(g)
      const marketHome = implied ? implied.home : g.spread != null ? probFromPoints(g.spread) : null
      // The market already prices injuries it knew about; the model's injury edge still nudges the blend.
      const pHome = marketHome == null ? modelHome : MARKET_WEIGHT * marketHome + (1 - MARKET_WEIGHT) * modelHome
      const fav = pHome >= 0.5 ? g.home : g.away
      return { g, pHome, marketHome, modelHome, fav, dog: fav === g.home ? g.away : g.home, out }
    })
}

export interface PredPick {
  gameId: string
  team: string
  points: number
  /** Chance this pick wins when it was made. */
  p: number
  upset: boolean
}

interface Plan {
  upsets: Set<string> // game ids where we take the underdog
  boost: number // how far an upset's sort key is lifted (moves it up the points)
  key?: (r: GameRead, team: string) => number
}

/** How the crowd plays a game: share taking the favorite, and the points they'd give it. */
function field(reads: GameRead[]) {
  const byMarket = [...reads].sort((a, b) => marketFav(b) - marketFav(a))
  const pts = new Map(byMarket.map((r, i) => [r.g.id, reads.length - i]))
  return (r: GameRead) => ({
    share: Math.min(0.97, Math.max(0.5, 0.5 + 1.7 * (marketFav(r) - 0.5))),
    points: pts.get(r.g.id)!,
  })
}
const marketFav = (r: GameRead) => Math.max(r.marketHome ?? r.pHome, 1 - (r.marketHome ?? r.pHome))

function plan(preset: PresetId, reads: GameRead[]): Plan {
  const n = reads.length
  const upsetScore = (r: GameRead) => {
    const m = marketProb(r, r.dog)
    return prob(r, r.dog) + 0.6 * (m == null ? 0 : modelProb(r, r.dog) - m)
  }
  const pickUpsets = (count: number, minDog: number) =>
    new Set(
      reads
        .filter((r) => prob(r, r.dog) >= minDog)
        .sort((a, b) => upsetScore(b) - upsetScore(a))
        .slice(0, count)
        .map((r) => r.g.id),
    )
  switch (preset) {
    case 'safe':
      return { upsets: new Set(), boost: 0 }
    case 'safeMed':
      return { upsets: pickUpsets(1, 0.4), boost: 0 }
    case 'medium':
      return { upsets: pickUpsets(Math.max(2, Math.round(n / 6)), 0.37), boost: 0 }
    case 'medHigh':
      return { upsets: pickUpsets(Math.max(3, Math.round(n / 4)), 0.34), boost: 0.07 }
    case 'high':
      return { upsets: pickUpsets(Math.max(4, Math.round(n / 2.5)), 0.3), boost: 0.15 }
    case 'pool': {
      // Contrarian picks where the crowd piles onto a favorite that isn't much of one:
      // when they hit, you gain on most of the pool at once.
      const crowd = field(reads)
      const upsets = new Set(
        reads
          .filter((r) => prob(r, r.dog) >= 0.42 && crowd(r).share >= 0.62)
          .sort((a, b) => prob(b, b.dog) * crowd(b).share - prob(a, a.dog) * crowd(a).share)
          .slice(0, Math.max(1, Math.round(n / 8)))
          .map((r) => r.g.id),
      )
      // Order by our own blend (not the spread everyone sorts by), and park the
      // contrarian picks around a third of the way up instead of at 1.
      return {
        upsets,
        boost: 0,
        key: (r, team) => (upsets.has(r.g.id) ? 0.6 : prob(r, team) + 0.25 * (modelProb(r, team) - (marketProb(r, team) ?? prob(r, team)))),
      }
    }
  }
}

/** One preset's picks for these games, using the given point values (default N..1). */
export function buildPicks(preset: PresetId, reads: GameRead[], points?: number[]): PredPick[] {
  const pl = plan(preset, reads)
  const pts = (points ?? reads.map((_, i) => reads.length - i)).slice().sort((a, b) => b - a)
  const rows = reads.map((r) => {
    const upset = pl.upsets.has(r.g.id)
    const team = upset ? r.dog : r.fav
    const p = prob(r, team)
    const key = pl.key ? pl.key(r, team) : p + (upset ? pl.boost : 0)
    return { r, team, p, upset, key }
  })
  rows.sort((a, b) => b.key - a.key || b.p - a.p || a.r.g.id.localeCompare(b.r.g.id))
  return rows.map((x, i) => ({ gameId: x.r.g.id, team: x.team, points: pts[i], p: x.p, upset: x.upset }))
}

/** A few plain-English reasons for one pick. */
export function pickNotes(preset: PresetId, pick: PredPick, read: GameRead, all: GameRead[]): string[] {
  const { g } = read
  const n = all.length
  const team = pick.team
  const opp = team === g.home ? g.away : g.home
  const notes: string[] = []
  const ml = team === g.home ? g.homeMoneyline : g.awayMoneyline
  const pNow = prob(read, team)
  notes.push(
    read.marketHome == null
      ? `${pct(pNow)} to win · no betting line yet, so this leans on season point margins`
      : `${pct(pNow)} to win · ${spreadText(g)}${ml != null ? ` · ML ${formatML(ml)}` : ''}`,
  )
  const rank = n - pick.points + 1
  if (pick.upset && preset === 'pool')
    notes.push(
      `Contrarian: about ${pct(field(all)(read).share)} of players will take ${name(read.fav)}. If ${name(team)} win, you gain on most of the pool`,
    )
  else if (pick.upset && pick.points > n / 3)
    notes.push(`Upset backed with ${pick.points} pts: ${name(team)} win this often enough to swing the week`)
  else if (pick.upset) notes.push(`Upset kept at low points: worth a shot, cheap if it misses`)
  else if (rank <= 3) notes.push(`One of the safest picks of the week`)
  else if (pick.p < 0.58) notes.push(`Close to a coin flip, so it gets few points`)
  const m = marketProb(read, team)
  const model = modelProb(read, team)
  if (m != null && Math.abs(model - m) >= 0.06)
    notes.push(`Season results rate ${name(team)} ${model > m ? 'better' : 'worse'} than the line does (${pct(model)} vs ${pct(m)})`)
  if (read.out[opp]?.length) notes.push(`${name(opp)} without ${read.out[opp].slice(0, 2).join(', ')}`)
  if (read.out[team]?.length) notes.push(`${name(team)} missing ${read.out[team].slice(0, 2).join(', ')}`)
  if (preset === 'pool' && !pick.upset) {
    const f = field(all)(read)
    if (Math.abs(f.points - pick.points) >= 2)
      notes.push(`Most players will put this around ${f.points} pts; you have it at ${pick.points}`)
  }
  if (g.divGame && !pick.upset && pick.p < 0.75) notes.push(`Division game: these often play closer than the line`)
  return notes.slice(0, 4)
}

export type PickStatus = 'won' | 'lost' | 'tie' | 'live' | 'pending'

export function pickStatus(g: Game, team: string, now = Date.now()): PickStatus {
  if (isFinal(g)) {
    if (g.homeScore === g.awayScore) return 'tie'
    const winner = g.homeScore! > g.awayScore! ? g.home : g.away
    return winner === team ? 'won' : 'lost'
  }
  return started(g, now) ? 'live' : 'pending'
}

export interface WeekScore {
  earned: number
  lost: number
  open: number // points still to be decided
  max: number // 1 + 2 + ... + N
  right: number
  wrong: number
}

export function scoreWeek(picks: PredPick[], byId: Map<string, Game>): WeekScore {
  const s: WeekScore = { earned: 0, lost: 0, open: 0, max: 0, right: 0, wrong: 0 }
  for (const p of picks) {
    const g = byId.get(p.gameId)
    if (!g) continue
    s.max += p.points
    const st = pickStatus(g, p.team)
    if (st === 'won') {
      s.earned += p.points
      s.right++
    } else if (st === 'lost' || st === 'tie') {
      s.lost += p.points
      s.wrong++
    } else s.open += p.points
  }
  return s
}

export interface Move {
  gameId: string
  from: number
  to: number
  team: string // suggested side now
  switchSide: boolean
  reason: string
}

/**
 * Games that haven't kicked off, re-ordered with today's lines among the points
 * those same games hold, so started games stay where they are. Returns only the
 * games worth moving (side flips, or 2+ points of change).
 */
export function suggestMoves(preset: PresetId, locked: PredPick[], reads: GameRead[], now = Date.now()): Move[] {
  const open = reads.filter((r) => !started(r.g, now))
  const lockedBy = new Map(locked.map((p) => [p.gameId, p]))
  const mine = open.filter((r) => lockedBy.has(r.g.id))
  if (mine.length < 2) return []
  const fresh = buildPicks(
    preset,
    mine,
    mine.map((r) => lockedBy.get(r.g.id)!.points),
  )
  const moves: Move[] = []
  for (const f of fresh) {
    const was = lockedBy.get(f.gameId)!
    const r = mine.find((x) => x.g.id === f.gameId)!
    const switchSide = f.team !== was.team
    if (!switchSide && Math.abs(f.points - was.points) < 2) continue
    const pNow = prob(r, was.team)
    const reason =
      Math.abs(pNow - was.p) >= 0.03
        ? `${name(was.team)} now ${pct(pNow)} to win (was ${pct(was.p)} when locked)`
        : f.points > was.points
          ? `${pct(pNow)} to win now rates above the games around it`
          : `${pct(pNow)} to win: other games now rate higher`
    moves.push({ gameId: f.gameId, from: was.points, to: f.points, team: f.team, switchSide, reason })
  }
  return moves
}
