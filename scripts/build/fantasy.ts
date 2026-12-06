// Fantasy data: ESPN's public fantasy feed (projections, injury status,
// % rostered, weekly analyst outlooks) + nflverse stats (last season totals,
// points allowed by each defense to each position) + ESPN NFL headlines.

import type { FantasyData, FantasyPlayer, FantasyPos } from '../../src/types.ts'

type Row = Record<string, string>
const n = (v: string | undefined) => (v === undefined || v === '' || v === 'NA' ? 0 : Number(v))

const ESPN_TEAM: Record<number, string> = {
  1: 'ATL', 2: 'BUF', 3: 'CHI', 4: 'CIN', 5: 'CLE', 6: 'DAL', 7: 'DEN', 8: 'DET', 9: 'GB', 10: 'TEN',
  11: 'IND', 12: 'KC', 13: 'LV', 14: 'LA', 15: 'MIA', 16: 'MIN', 17: 'NE', 18: 'NO', 19: 'NYG', 20: 'NYJ',
  21: 'PHI', 22: 'ARI', 23: 'PIT', 24: 'LAC', 25: 'SF', 26: 'SEA', 27: 'TB', 28: 'WAS', 29: 'CAR', 30: 'JAX',
  33: 'BAL', 34: 'HOU',
}
const ESPN_POS: Record<number, FantasyPos> = { 1: 'QB', 2: 'RB', 3: 'WR', 4: 'TE', 5: 'K', 16: 'DST' }
const ESPN_ABBR_FIX: Record<string, string> = { WSH: 'WAS', LAR: 'LA' }

const roundTotals = (t?: { pts: number; games: number }) => (t ? { pts: Math.round(t.pts * 10) / 10, games: t.games } : null)

const normName = (s: string) =>
  s.toLowerCase().replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, '').replace(/[^a-z]/g, '')

interface EspnStat {
  seasonId: number
  scoringPeriodId: number
  statSourceId: number // 0 actual, 1 projected
  statSplitTypeId: number // 1 = single week
  appliedTotal: number
}
interface EspnPlayer {
  player: {
    id: number
    fullName: string
    proTeamId: number
    defaultPositionId: number
    injuryStatus?: string
    ownership?: { percentOwned: number }
    outlooks?: { outlooksByWeek?: Record<string, string> }
    stats?: EspnStat[]
  }
}

async function espnPlayers(season: number, week: number, limit = 250): Promise<EspnPlayer[]> {
  const url = `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${season}/segments/0/leaguedefaults/3?view=kona_player_info&scoringPeriodId=${week}`
  const filter = {
    players: {
      limit,
      sortPercOwned: { sortPriority: 1, sortAsc: false },
      filterSlotIds: { value: [0, 2, 4, 6, 17, 16] }, // QB RB WR TE K D/ST
    },
  }
  const res = await fetch(url, { headers: { 'X-Fantasy-Filter': JSON.stringify(filter), Accept: 'application/json' } })
  if (!res.ok) throw new Error(`ESPN fantasy HTTP ${res.status}`)
  return (await res.json()).players
}

/** Avg PPR points each defense allows per game to each position, ranked (1 = most allowed). */
function pointsAllowed(playerWeekRows: Row[], season: number): FantasyData['allowed'] {
  const total = new Map<string, number>() // `${def}|${pos}`
  const games = new Map<string, Set<string>>() // def -> game ids
  for (const r of playerWeekRows) {
    if (Number(r.season) !== season || r.season_type !== 'REG') continue
    const pos = r.position as FantasyPos
    if (!['QB', 'RB', 'WR', 'TE'].includes(pos)) continue
    const key = `${r.opponent_team}|${pos}`
    total.set(key, (total.get(key) ?? 0) + n(r.fantasy_points_ppr))
    if (!games.has(r.opponent_team)) games.set(r.opponent_team, new Set())
    games.get(r.opponent_team)!.add(r.game_id)
  }
  const out: FantasyData['allowed'] = {}
  for (const pos of ['QB', 'RB', 'WR', 'TE'] as FantasyPos[]) {
    const vals = [...games.keys()].map((def) => ({ def, pts: (total.get(`${def}|${pos}`) ?? 0) / games.get(def)!.size }))
    vals.sort((a, b) => b.pts - a.pts)
    vals.forEach((v, i) => ((out[v.def] ??= {})[pos] = { pts: Math.round(v.pts * 10) / 10, rank: i + 1 }))
  }
  return out
}

/** Last-season PPR totals keyed by normalized name + position. */
function lastSeasonTotals(rows: Row[], season: number) {
  const m = new Map<string, { pts: number; games: number }>()
  for (const r of rows) {
    if (Number(r.season) !== season || r.season_type !== 'REG') continue
    const key = `${normName(r.player_display_name)}|${r.position}`
    const t = m.get(key) ?? { pts: 0, games: 0 }
    t.pts += n(r.fantasy_points_ppr)
    t.games++
    m.set(key, t)
  }
  return m
}

async function espnNews(): Promise<FantasyData['news']> {
  const res = await fetch('https://site.api.espn.com/apis/site/v2/sports/football/nfl/news?limit=30')
  if (!res.ok) return []
  const data = await res.json()
  type Article = {
    headline: string
    description?: string
    published: string
    links?: { web?: { href?: string } }
    categories?: { type: string; team?: { abbreviation?: string } }[]
  }
  return (data.articles as Article[]).map((a) => ({
    headline: a.headline,
    description: a.description ?? '',
    link: a.links?.web?.href ?? '',
    published: a.published,
    teams: (a.categories ?? [])
      .filter((c) => c.type === 'team' && c.team?.abbreviation)
      .map((c) => ESPN_ABBR_FIX[c.team!.abbreviation!] ?? c.team!.abbreviation!),
  }))
}

export async function buildFantasy(
  season: number,
  week: number,
  currentRows: Row[],
  lastRows: Row[],
): Promise<FantasyData> {
  const [raw, news] = await Promise.all([espnPlayers(season, week), espnNews()])
  const last = lastSeasonTotals(lastRows, season - 1)

  const players: FantasyPlayer[] = []
  for (const { player: p } of raw) {
    const pos = ESPN_POS[p.defaultPositionId]
    const team = ESPN_TEAM[p.proTeamId]
    if (!pos || !team) continue // free agents etc.
    const proj: Record<string, number> = {}
    const actual: Record<string, number> = {}
    for (const s of p.stats ?? []) {
      if (s.seasonId !== season || s.statSplitTypeId !== 1) continue
      const v = Math.round(s.appliedTotal * 10) / 10
      if (s.statSourceId === 1 && s.scoringPeriodId >= week && s.scoringPeriodId <= week + 1) proj[s.scoringPeriodId] = v
      if (s.statSourceId === 0) actual[s.scoringPeriodId] = v
    }
    const byWeek = p.outlooks?.outlooksByWeek ?? {}
    const outlookWeek = Math.max(0, ...Object.keys(byWeek).map(Number).filter((w) => w <= week + 1))
    const lastKey = `${normName(p.fullName)}|${pos}`
    players.push({
      id: p.id,
      name: p.fullName,
      team,
      pos,
      injury: p.injuryStatus && p.injuryStatus !== 'ACTIVE' ? p.injuryStatus : null,
      rostered: Math.round((p.ownership?.percentOwned ?? 0) * 10) / 10,
      proj,
      actual,
      outlook: outlookWeek ? { week: outlookWeek, text: byWeek[outlookWeek] } : null,
      lastSeason: pos === 'DST' ? null : roundTotals(last.get(lastKey)),
    })
  }

  return {
    season,
    week,
    fetchedAt: new Date().toISOString(),
    players,
    allowed: pointsAllowed(currentRows, season),
    news,
  }
}
