// Injury history for fantasy players + typical time missed by injury type.
//
// Built from nflverse weekly injury reports and weekly player stats (QB/RB/WR/TE).
// An "episode" is a run of weeks a player is on the report with the same injury.
// Games missed = the team's regular-season games from the first listed week until
// the player next records stats. A player who never returns that season counts
// as season-ending (players moved to injured reserve drop off the report, so the
// stats check is what catches long absences).

import { nameKey } from '../../src/lib/names.ts'
import type { FantasyPlayer, InjuryEpisode, InjuryHistoryData, InjuryTypical } from '../../src/types.ts'

type Row = Record<string, string>

const SKILL = new Set(['QB', 'RB', 'WR', 'TE'])
const STATUSES = new Set(['Out', 'Doubtful', 'Questionable'])

/** "Right Knee" -> "Knee", "Quadricep" -> "Quad", "Rib" -> "Ribs". */
export function normalizeInjury(raw: string): string | null {
  let s = raw.trim()
  if (!s || /not injury related|illness|personal|rest/i.test(s)) return null
  s = s
    .replace(/^(right|left|r|l)\.?\s+/i, '')
    .split(/[,/]/)[0]
    .trim()
  const lower = s.toLowerCase()
  const map: Record<string, string> = {
    quadricep: 'Quad',
    quadriceps: 'Quad',
    quad: 'Quad',
    rib: 'Ribs',
    ribs: 'Ribs',
    hamstrings: 'Hamstring',
    knees: 'Knee',
  }
  return map[lower] ?? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase()
}

interface RawEpisode extends InjuryEpisode {
  key: string // nameKey
  wasOut: boolean // ruled Out in the first listed week
  pos: string
}

/** Episodes for one season. `games` are nflverse games.csv rows (any seasons). */
function seasonEpisodes(season: number, injuries: Row[], stats: Row[], games: Row[]): RawEpisode[] {
  // Team regular-season weeks with a game.
  const teamWeeks = new Map<string, number[]>()
  for (const g of games) {
    if (Number(g.season) !== season || g.game_type !== 'REG') continue
    for (const t of [g.home_team, g.away_team]) (teamWeeks.get(t) ?? teamWeeks.set(t, []).get(t)!).push(Number(g.week))
  }
  for (const w of teamWeeks.values()) w.sort((a, b) => a - b)

  // Weeks each player recorded stats.
  const played = new Map<string, Set<number>>()
  for (const r of stats) {
    if (Number(r.season) !== season || r.season_type !== 'REG') continue
    ;(played.get(r.player_id) ?? played.set(r.player_id, new Set()).get(r.player_id)!).add(Number(r.week))
  }
  const maxStatWeek = Math.max(0, ...stats.filter((r) => Number(r.season) === season && r.season_type === 'REG').map((r) => Number(r.week)))

  // Injury report rows per player, by week.
  const byPlayer = new Map<string, Row[]>()
  for (const r of injuries) {
    if (Number(r.season) !== season || r.game_type !== 'REG' || !STATUSES.has(r.report_status)) continue
    ;(byPlayer.get(r.gsis_id) ?? byPlayer.set(r.gsis_id, []).get(r.gsis_id)!).push(r)
  }

  const out: RawEpisode[] = []
  for (const [id, rows] of byPlayer) {
    rows.sort((a, b) => Number(a.week) - Number(b.week))
    let i = 0
    while (i < rows.length) {
      const first = rows[i]
      const injury = normalizeInjury(first.report_primary_injury)
      const start = Number(first.week)
      // Extend while the same injury keeps showing up.
      let j = i + 1
      while (j < rows.length && normalizeInjury(rows[j].report_primary_injury) === injury) j++
      i = j
      if (!injury) continue
      const weeks = teamWeeks.get(first.team) ?? []
      const seen = played.get(id) ?? new Set<number>()
      // Only players with a real role: they recorded stats in one of the team's last two games
      // (or this is the team's first game). Otherwise a benched or cut backup looks like a long injury.
      const before = weeks.filter((w) => w < start).slice(-2)
      if (before.length && !before.some((w) => seen.has(w))) continue
      const back = weeks.find((w) => w >= start && seen.has(w))
      // Skip episodes that are still open at the end of the data (current season, not back yet).
      if (back === undefined && weeks.some((w) => w > maxStatWeek)) continue
      const missedWeeks = weeks.filter((w) => w >= start && (back === undefined || w < back))
      // Hurt in the last week or two and the season simply ended: no way to tell how long it was.
      if (back === undefined && missedWeeks.length < 3) continue
      out.push({
        key: nameKey(first.full_name, first.position),
        season,
        week: start,
        injury,
        status: first.report_status as InjuryEpisode['status'],
        missed: missedWeeks.length,
        seasonEnding: back === undefined,
        wasOut: first.report_status === 'Out',
        pos: first.position,
      })
    }
  }
  return out
}

const quantile = (sorted: number[], q: number) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] : 0)

function summarize(eps: RawEpisode[]): InjuryTypical {
  const missed = eps.map((e) => e.missed).sort((a, b) => a - b)
  const withMissed = missed.filter((m) => m > 0)
  return {
    n: eps.length,
    playedThrough: eps.filter((e) => e.missed === 0).length / eps.length,
    median: quantile(missed, 0.5),
    medianIfMissed: quantile(withMissed, 0.5),
    p75IfMissed: quantile(withMissed, 0.75),
    seasonEnding: eps.filter((e) => e.seasonEnding).length / eps.length,
  }
}

export function buildInjuryHistory(
  seasons: number[],
  injuriesBySeason: Map<number, Row[]>,
  statsBySeason: Map<number, Row[]>,
  games: Row[],
  players: FantasyPlayer[],
  injuredNow: { name: string; pos: string }[], // key players on this week's report (any position)
): InjuryHistoryData {
  const episodes = seasons.flatMap((s) => seasonEpisodes(s, injuriesBySeason.get(s) ?? [], statsBySeason.get(s) ?? [], games))

  // Typical outcomes per injury type (types with enough cases to mean something).
  const byType = new Map<string, RawEpisode[]>()
  for (const e of episodes) if (SKILL.has(e.pos)) (byType.get(e.injury) ?? byType.set(e.injury, []).get(e.injury)!).push(e)
  const typical: Record<string, { all: InjuryTypical; out: InjuryTypical | null }> = {}
  for (const [type, list] of byType) {
    if (list.length < 15) continue
    const out = list.filter((e) => e.wasOut)
    typical[type] = { all: summarize(list), out: out.length >= 8 ? summarize(out) : null }
  }

  // Prior injuries for each fantasy player, newest first.
  const wanted = new Map(players.filter((p) => SKILL.has(p.pos)).map((p) => [nameKey(p.name, p.pos), p.id]))
  const history: Record<string, InjuryEpisode[]> = {}
  for (const e of episodes) {
    const id = wanted.get(e.key)
    if (id === undefined) continue
    ;(history[id] ??= []).push({
      season: e.season,
      week: e.week,
      injury: e.injury,
      status: e.status,
      missed: e.missed,
      seasonEnding: e.seasonEnding,
    })
  }
  // Everyone else on this week's report, by name + position.
  const others = new Set(injuredNow.map((p) => nameKey(p.name, p.pos)).filter((k) => !wanted.has(k)))
  const byName: Record<string, InjuryEpisode[]> = {}
  for (const e of episodes) {
    if (!others.has(e.key)) continue
    ;(byName[e.key] ??= []).push({
      season: e.season,
      week: e.week,
      injury: e.injury,
      status: e.status,
      missed: e.missed,
      seasonEnding: e.seasonEnding,
    })
  }
  for (const list of [...Object.values(history), ...Object.values(byName)]) list.sort((a, b) => b.season - a.season || b.week - a.week)

  return { seasons: [seasons[0], seasons.at(-1)!], typical, players: history, byName }
}
