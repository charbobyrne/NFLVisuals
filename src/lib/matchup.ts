// Plain-English matchup context built from team stats, 5-year history and
// head-to-head results. Used by the Pick'em and Fantasy tabs.

import { HISTORY, TEAM_STATS } from '../data/context'
import { TEAM_BY_ID } from '../data/teams'
import type { Game, TeamStatLine } from '../types'

export function ordinal(n: number) {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return n + (s[(v - 20) % 10] || s[v] || s[0])
}

const name = (id: string) => TEAM_BY_ID.get(id)?.name ?? id
export const teamStats = (id: string): TeamStatLine | undefined => TEAM_STATS.current.teams[id]
export const lastSeasonStats = (id: string): TeamStatLine | undefined => TEAM_STATS.last.teams[id]

const best = (rank: number, what: string) =>
  rank === 1 ? `the best ${what} in the league` : rank <= 3 ? `the ${ordinal(rank)}-best ${what}` : null
const worst = (rank: number, what: string) => (rank >= 30 ? `a bottom-3 ${what} (${ordinal(rank)})` : null)

/** One-line profile: "#3 offense (372 yds/g) · #12 defense". */
export function profileLine(id: string) {
  const s = teamStats(id)
  if (!s) return ''
  return `#${s.rank.offense} offense (${s.ydsPg} yds/g, ${s.ppg} ppg) · #${s.rank.defense} defense (${s.ydsAllowedPg} yds/g, ${s.papg} pts allowed)`
}

/** Standout facts for one team. */
function standouts(id: string): string[] {
  const s = teamStats(id)
  if (!s) return []
  const facts = [
    best(s.rank.defense, 'defense (yards allowed)'),
    best(s.rank.scoringDefense, 'scoring defense'),
    best(s.rank.offense, 'offense (yards)'),
    best(s.rank.scoring, 'scoring offense'),
    worst(s.rank.defense, 'defense'),
    worst(s.rank.offense, 'offense'),
    s.turnoverDiff >= 8 ? `a +${s.turnoverDiff} turnover differential` : null,
    s.turnoverDiff <= -8 ? `a ${s.turnoverDiff} turnover differential` : null,
  ].filter(Boolean) as string[]
  return facts.map((f) => `${name(id)} have ${f}`)
}

/** Where one side's strength meets the other side's weakness. */
function edges(off: string, def: string): string[] {
  const o = teamStats(off)
  const d = teamStats(def)
  if (!o || !d) return []
  const out: string[] = []
  if (o.rank.passOffense <= 8 && d.rank.passDefense >= 22)
    out.push(`${name(off)}' #${o.rank.passOffense} passing attack vs ${name(def)}' #${d.rank.passDefense} pass defense`)
  if (o.rank.rushOffense <= 8 && d.rank.rushDefense >= 22)
    out.push(`${name(off)}' #${o.rank.rushOffense} run game vs ${name(def)}' #${d.rank.rushDefense} run defense`)
  if (o.rank.passOffense >= 25 && d.rank.passDefense <= 5)
    out.push(`${name(def)}' #${d.rank.passDefense} pass defense should limit ${name(off)}' #${o.rank.passOffense} passing game`)
  if (o.rank.rushOffense >= 25 && d.rank.rushDefense <= 5)
    out.push(`${name(def)}' #${d.rank.rushDefense} run defense vs ${name(off)}' #${o.rank.rushOffense} rushing attack`)
  return out
}

/** All the "good to know" bullets for a game. */
export function matchupNotes(away: string, home: string): string[] {
  return [...standouts(away), ...standouts(home), ...edges(away, home), ...edges(home, away)]
}

export interface FiveYear {
  w: number
  l: number
  t: number
  playoffs: number
  titles: number
  bestFinish: string
}

const FINISH_LABEL = { WC: 'Wild Card', DIV: 'Divisional', CON: 'Conf. Championship', SB: 'Super Bowl loss', CHAMP: 'Won Super Bowl' }

export function fiveYear(id: string): FiveYear | null {
  const seasons = HISTORY.teams[id]
  if (!seasons) return null
  const order = ['WC', 'DIV', 'CON', 'SB', 'CHAMP']
  const deepest = seasons.reduce<string | null>(
    (a, s) => (s.playoffs && (!a || order.indexOf(s.playoffs) > order.indexOf(a)) ? s.playoffs : a),
    null,
  )
  return {
    w: seasons.reduce((a, s) => a + s.w, 0),
    l: seasons.reduce((a, s) => a + s.l, 0),
    t: seasons.reduce((a, s) => a + s.t, 0),
    playoffs: seasons.filter((s) => s.playoffs).length,
    titles: seasons.filter((s) => s.playoffs === 'CHAMP').length,
    bestFinish: deepest ? FINISH_LABEL[deepest as keyof typeof FINISH_LABEL] : 'No playoffs',
  }
}

export interface HeadToHead {
  aWins: number
  bWins: number
  ties: number
  last: { season: number; aScore: number; bScore: number } | null
}

/** Head-to-head since the start of the 5-year window (incl. this season and playoffs). */
export function headToHead(a: string, b: string): HeadToHead {
  const r: HeadToHead = { aWins: 0, bWins: 0, ties: 0, last: null }
  for (const [season, , away, home, as, hs] of HISTORY.games) {
    if (!((away === a && home === b) || (away === b && home === a))) continue
    const aScore = away === a ? as : hs
    const bScore = away === a ? hs : as
    if (aScore > bScore) r.aWins++
    else if (bScore > aScore) r.bWins++
    else r.ties++
    r.last = { season, aScore, bScore }
  }
  return r
}

/** Implied win probabilities from moneylines (vig removed). */
export function impliedProbs(g: Game): { home: number; away: number } | null {
  if (g.homeMoneyline == null || g.awayMoneyline == null) return null
  const p = (ml: number) => (ml < 0 ? -ml / (-ml + 100) : 100 / (ml + 100))
  const h = p(g.homeMoneyline)
  const a = p(g.awayMoneyline)
  return { home: h / (h + a), away: a / (h + a) }
}

/** Favored team id from the spread (or moneyline), null for a pick'em. */
export function favorite(g: Game): string | null {
  if (g.spread) return g.spread > 0 ? g.home : g.away
  const p = impliedProbs(g)
  if (p && p.home !== p.away) return p.home > p.away ? g.home : g.away
  return null
}

/** "BUF -3.5", "Pick’em" or "No line". */
export function spreadText(g: Game) {
  if (g.spread == null) return 'No line'
  if (g.spread === 0) return 'Pick’em'
  const fav = g.spread > 0 ? g.home : g.away
  return `${fav} -${Math.abs(g.spread)}`
}

export const formatML = (ml: number | null | undefined) => (ml == null ? '—' : ml > 0 ? `+${ml}` : String(ml))
