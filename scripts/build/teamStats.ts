// Per-team offense/defense averages and league ranks for one season,
// from nflverse stats_team_week + game scores.

import type { TeamStatLine } from '../../src/types.ts'

type Row = Record<string, string>
const n = (v: string | undefined) => (v === undefined || v === '' || v === 'NA' ? 0 : Number(v))

interface Acc {
  games: number
  pts: number
  ptsAllowed: number
  pass: number
  rush: number
  passAllowed: number
  rushAllowed: number
  giveaways: number
  takeaways: number
  sacks: number
}

export function buildTeamStats(teamWeekRows: Row[], gameRows: Row[], season: number): Record<string, TeamStatLine> {
  const acc: Record<string, Acc> = {}
  const get = (t: string) =>
    (acc[t] ??= { games: 0, pts: 0, ptsAllowed: 0, pass: 0, rush: 0, passAllowed: 0, rushAllowed: 0, giveaways: 0, takeaways: 0, sacks: 0 })

  for (const r of teamWeekRows) {
    if (Number(r.season) !== season || r.season_type !== 'REG') continue
    const me = get(r.team)
    const opp = get(r.opponent_team)
    me.games++
    me.pass += n(r.passing_yards) // gross passing yards, like most "yards per game" stats
    me.rush += n(r.rushing_yards)
    opp.passAllowed += n(r.passing_yards)
    opp.rushAllowed += n(r.rushing_yards)
    const giveaways = n(r.passing_interceptions) + n(r.fumbles_lost_total)
    me.giveaways += giveaways
    opp.takeaways += giveaways
    me.sacks += n(r.def_sacks)
  }

  for (const g of gameRows) {
    if (Number(g.season) !== season || g.game_type !== 'REG' || g.home_score === '' || g.home_score === 'NA') continue
    const hs = n(g.home_score)
    const as = n(g.away_score)
    if (acc[g.home_team]) {
      acc[g.home_team].pts += hs
      acc[g.home_team].ptsAllowed += as
    }
    if (acc[g.away_team]) {
      acc[g.away_team].pts += as
      acc[g.away_team].ptsAllowed += hs
    }
  }

  const per = (t: string, v: number) => (acc[t].games ? v / acc[t].games : 0)
  const ids = Object.keys(acc).filter((t) => acc[t].games > 0)
  const rankBy = (val: (t: string) => number, highIsGood: boolean) => {
    const sorted = [...ids].sort((a, b) => (highIsGood ? val(b) - val(a) : val(a) - val(b)))
    return (t: string) => sorted.indexOf(t) + 1
  }
  const r = {
    offense: rankBy((t) => per(t, acc[t].pass + acc[t].rush), true),
    scoring: rankBy((t) => per(t, acc[t].pts), true),
    defense: rankBy((t) => per(t, acc[t].passAllowed + acc[t].rushAllowed), false),
    scoringDefense: rankBy((t) => per(t, acc[t].ptsAllowed), false),
    passOffense: rankBy((t) => per(t, acc[t].pass), true),
    rushOffense: rankBy((t) => per(t, acc[t].rush), true),
    passDefense: rankBy((t) => per(t, acc[t].passAllowed), false),
    rushDefense: rankBy((t) => per(t, acc[t].rushAllowed), false),
  }
  const round1 = (v: number) => Math.round(v * 10) / 10

  const out: Record<string, TeamStatLine> = {}
  for (const t of ids) {
    const a = acc[t]
    out[t] = {
      games: a.games,
      ppg: round1(per(t, a.pts)),
      papg: round1(per(t, a.ptsAllowed)),
      ydsPg: round1(per(t, a.pass + a.rush)),
      passYdsPg: round1(per(t, a.pass)),
      rushYdsPg: round1(per(t, a.rush)),
      ydsAllowedPg: round1(per(t, a.passAllowed + a.rushAllowed)),
      passAllowedPg: round1(per(t, a.passAllowed)),
      rushAllowedPg: round1(per(t, a.rushAllowed)),
      turnoverDiff: a.takeaways - a.giveaways,
      sacks: a.sacks,
      rank: Object.fromEntries(Object.entries(r).map(([k, f]) => [k, f(t)])) as TeamStatLine['rank'],
    }
  }
  return out
}
