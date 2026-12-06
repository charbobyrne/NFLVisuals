// Latest weekly injury report per team (nflverse injuries), flagging players
// who have actually contributed this season (from nflverse player stats).

import type { InjuryData, InjuryEntry } from '../../src/types.ts'

type Row = Record<string, string>
const n = (v: string | undefined) => (v === undefined || v === '' || v === 'NA' ? 0 : Number(v))

/** gsis ids of players with a meaningful role this season. */
export function keyPlayers(playerWeekRows: Row[], season: number): Set<string> {
  const tot = new Map<string, { pos: string; att: number; ppr: number; tackles: number; sacks: number; ints: number; pd: number }>()
  for (const r of playerWeekRows) {
    if (Number(r.season) !== season || r.season_type !== 'REG') continue
    const t = tot.get(r.player_id) ?? { pos: r.position, att: 0, ppr: 0, tackles: 0, sacks: 0, ints: 0, pd: 0 }
    t.att += n(r.attempts)
    t.ppr += n(r.fantasy_points_ppr)
    t.tackles += n(r.def_tackles_solo) + n(r.def_tackle_assists)
    t.sacks += n(r.def_sacks)
    t.ints += n(r.def_interceptions)
    t.pd += n(r.def_pass_defended)
    tot.set(r.player_id, t)
  }
  const key = new Set<string>()
  for (const [id, t] of tot) {
    if (t.pos === 'QB' ? t.att >= 60 : t.ppr >= 40 || t.tackles >= 30 || t.sacks >= 3 || t.ints >= 2 || t.pd >= 6) key.add(id)
  }
  return key
}

const STATUSES = new Set(['Out', 'Doubtful', 'Questionable'])
const ORDER = { Out: 0, Doubtful: 1, Questionable: 2 }

export function buildInjuries(injuryRows: Row[], key: Set<string>, season: number, maxWeek: number): InjuryData {
  const rows = injuryRows.filter((r) => Number(r.season) === season && r.game_type === 'REG' && Number(r.week) <= maxWeek)
  const week = Math.max(0, ...rows.map((r) => Number(r.week)))
  const teams: Record<string, InjuryEntry[]> = {}
  for (const r of rows) {
    if (Number(r.week) !== week || !STATUSES.has(r.report_status)) continue
    ;(teams[r.team] ??= []).push({
      name: r.full_name,
      pos: r.position,
      status: r.report_status as InjuryEntry['status'],
      injury: [r.report_primary_injury, r.report_secondary_injury].filter(Boolean).join(', '),
      key: key.has(r.gsis_id),
    })
  }
  for (const list of Object.values(teams)) {
    list.sort((a, b) => Number(b.key) - Number(a.key) || ORDER[a.status] - ORDER[b.status] || a.name.localeCompare(b.name))
  }
  return { season, week, teams }
}
