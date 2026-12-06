// 5-season team history (lightweight) from nflverse games.csv rows.

import type { GameType, HistoryData, HistoryGame, PlayoffFinish, TeamSeason } from '../../src/types.ts'

const ROUND_ORDER: PlayoffFinish[] = [null, 'WC', 'DIV', 'CON', 'SB', 'CHAMP']
const deeper = (a: PlayoffFinish, b: PlayoffFinish) => (ROUND_ORDER.indexOf(b) > ROUND_ORDER.indexOf(a) ? b : a)

// Franchise moves inside the window are already normalized by nflverse (LV, LAC, LA).
export function buildHistory(rows: Record<string, string>[], currentSeason: number, years = 5): HistoryData {
  const seasons = Array.from({ length: years }, (_, i) => currentSeason - years + i)
  const inWindow = rows.filter((r) => seasons.includes(Number(r.season)) && r.home_score !== '' && r.home_score !== 'NA')
  const teams: Record<string, TeamSeason[]> = {}
  const get = (team: string, season: number) => {
    teams[team] ??= []
    let ts = teams[team].find((s) => s.season === season)
    if (!ts) teams[team].push((ts = { season, w: 0, l: 0, t: 0, pf: 0, pa: 0, playoffs: null }))
    return ts
  }

  const games: HistoryGame[] = []
  // Also keep this season's finished games for head-to-head context.
  for (const r of rows.filter((r) => Number(r.season) >= seasons[0] && r.home_score !== '' && r.home_score !== 'NA')) {
    games.push([Number(r.season), r.game_type as GameType, r.away_team, r.home_team, Number(r.away_score), Number(r.home_score)])
  }

  for (const r of inWindow) {
    const season = Number(r.season)
    const hs = Number(r.home_score)
    const as = Number(r.away_score)
    const home = get(r.home_team, season)
    const away = get(r.away_team, season)
    if (r.game_type === 'REG') {
      home.pf += hs
      home.pa += as
      away.pf += as
      away.pa += hs
      if (hs > as) {
        home.w++
        away.l++
      } else if (hs < as) {
        away.w++
        home.l++
      } else {
        home.t++
        away.t++
      }
    } else {
      const round = r.game_type as PlayoffFinish
      home.playoffs = deeper(home.playoffs, round)
      away.playoffs = deeper(away.playoffs, round)
      if (r.game_type === 'SB') {
        const champ = hs > as ? home : away
        champ.playoffs = 'CHAMP'
      }
    }
  }
  for (const list of Object.values(teams)) list.sort((a, b) => a.season - b.season)
  return { seasons, teams, games }
}
