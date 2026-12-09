// Season leaders for the "NFL Facts" tab: player totals by position group
// (QB, RB, WR, TE, defenders, kickers) plus team sack / kicking / penalty
// totals, all from nflverse stats_player_week + stats_team_week (regular season).
//
// Lists are trimmed to players who qualify (NFL-style per-game minimums that
// scale with weeks played) and capped so the file stays small.

import type { LeadersData, TeamExtra } from '../../src/types.ts'

type Row = Record<string, string>
const n = (v: string | undefined) => (v === undefined || v === '' || v === 'NA' ? 0 : Number(v))
const r1 = (v: number) => Math.round(v * 10) / 10

const SUM_FIELDS = [
  'completions',
  'attempts',
  'passing_yards',
  'passing_tds',
  'passing_interceptions',
  'sacks_suffered',
  'passing_epa',
  'passing_first_downs',
  'passing_40',
  'carries',
  'rushing_yards',
  'rushing_tds',
  'rushing_first_downs',
  'rushing_fumbles_lost',
  'rushing_20',
  'rushing_epa',
  'receptions',
  'targets',
  'receiving_yards',
  'receiving_tds',
  'receiving_yards_after_catch',
  'receiving_first_downs',
  'receiving_20',
  'target_share',
  'receiving_fumbles_lost',
  'def_tackles_solo',
  'def_tackle_assists',
  'def_tackles_with_assist',
  'def_tackles_for_loss',
  'def_sacks',
  'def_qb_hits',
  'def_interceptions',
  'def_pass_defended',
  'def_fumbles_forced',
  'def_tds',
  'fumble_recovery_opp',
  'def_safeties',
  'fg_made',
  'fg_att',
  'fg_missed',
  'fg_blocked',
  'fg_made_40_49',
  'fg_made_50_59',
  'fg_made_60_',
  'pat_made',
  'pat_att',
  'gwfg_made',
  'gwfg_att',
  'fantasy_points_ppr',
] as const
type Field = (typeof SUM_FIELDS)[number]

interface Acc {
  id: string
  name: string
  pos: string
  group: string
  team: string
  week: number
  headshot: string
  games: number
  fgLong: number
  s: Record<Field, number>
}

/** NFL passer rating (0–158.3). */
export function passerRating(cmp: number, att: number, yds: number, td: number, int: number) {
  if (!att) return 0
  const c = (v: number) => Math.max(0, Math.min(2.375, v))
  const a = c((cmp / att - 0.3) * 5)
  const b = c((yds / att - 3) * 0.25)
  const t = c((td / att) * 20)
  const i = c(2.375 - (int / att) * 25)
  return ((a + b + t + i) / 6) * 100
}

export function buildLeaders(playerRows: Row[], teamRows: Row[], season: number): LeadersData {
  const acc = new Map<string, Acc>()
  let maxWeek = 0
  for (const r of playerRows) {
    if (Number(r.season) !== season || r.season_type !== 'REG' || !r.player_id) continue
    const week = n(r.week)
    maxWeek = Math.max(maxWeek, week)
    let a = acc.get(r.player_id)
    if (!a) {
      a = {
        id: r.player_id,
        name: r.player_display_name || r.player_name,
        pos: r.position,
        group: r.position_group,
        team: r.team,
        week,
        headshot: r.headshot_url,
        games: 0,
        fgLong: 0,
        s: Object.fromEntries(SUM_FIELDS.map((f) => [f, 0])) as Record<Field, number>,
      }
      acc.set(r.player_id, a)
    }
    if (week >= a.week) {
      a.week = week
      a.team = r.team
      if (r.position) a.pos = r.position
      if (r.position_group) a.group = r.position_group
    }
    a.games++
    a.fgLong = Math.max(a.fgLong, n(r.fg_long))
    for (const f of SUM_FIELDS) a.s[f] += n(r[f])
  }

  // Team games played so far, for qualifying minimums.
  const tg = Math.max(1, maxWeek - 1) // roughly one bye by now
  const players = [...acc.values()]
  const base = (a: Acc) => ({ id: a.id, name: a.name, team: a.team, pos: a.pos, g: a.games, img: a.headshot })
  const top = <T>(list: T[], key: (x: T) => number, cap: number) => list.sort((x, y) => key(y) - key(x)).slice(0, cap)

  const qbs = top(
    players
      .filter((a) => a.group === 'QB' && a.s.attempts >= Math.max(20, 14 * tg))
      .map((a) => {
        const s = a.s
        return {
          ...base(a),
          rating: r1(passerRating(s.completions, s.attempts, s.passing_yards, s.passing_tds, s.passing_interceptions)),
          cmp: s.completions,
          att: s.attempts,
          pct: r1((s.completions / s.attempts) * 100),
          yds: s.passing_yards,
          ypg: r1(s.passing_yards / a.games),
          ypa: r1(s.passing_yards / s.attempts),
          td: s.passing_tds,
          int: s.passing_interceptions,
          sk: s.sacks_suffered,
          long40: s.passing_40,
          epa: r1(s.passing_epa),
          rushYds: s.rushing_yards,
          rushTd: s.rushing_tds,
          fpts: r1(s.fantasy_points_ppr),
        }
      }),
    (q) => q.rating,
    40,
  )

  const rbs = top(
    players
      .filter((a) => (a.group === 'RB' || a.pos === 'RB') && a.s.carries >= Math.max(10, 4 * tg))
      .map((a) => {
        const s = a.s
        return {
          ...base(a),
          car: s.carries,
          yds: s.rushing_yards,
          ypg: r1(s.rushing_yards / a.games),
          ypc: r1(s.rushing_yards / s.carries),
          td: s.rushing_tds,
          fd: s.rushing_first_downs,
          long20: s.rushing_20,
          rec: s.receptions,
          recYds: s.receiving_yards,
          recTd: s.receiving_tds,
          scrim: s.rushing_yards + s.receiving_yards,
          fum: s.rushing_fumbles_lost + s.receiving_fumbles_lost,
          fpts: r1(s.fantasy_points_ppr),
        }
      }),
    (x) => x.yds,
    50,
  )

  const receivers = (group: string, minPerGame: number, cap: number) =>
    top(
      players
        .filter((a) => a.group === group && a.s.targets >= Math.max(5, minPerGame * tg))
        .map((a) => {
          const s = a.s
          return {
            ...base(a),
            rec: s.receptions,
            tgt: s.targets,
            catchPct: r1((s.receptions / s.targets) * 100),
            yds: s.receiving_yards,
            ypg: r1(s.receiving_yards / a.games),
            ypr: s.receptions ? r1(s.receiving_yards / s.receptions) : 0,
            td: s.receiving_tds,
            yac: s.receiving_yards_after_catch,
            fd: s.receiving_first_downs,
            long20: s.receiving_20,
            tgtShare: r1((s.target_share / a.games) * 100),
            fpts: r1(s.fantasy_points_ppr),
          }
        }),
      (x) => x.yds,
      cap,
    )

  const defenders = top(
    players
      .filter((a) => ['DL', 'LB', 'DB'].includes(a.group))
      .map((a) => {
        const s = a.s
        const tkl = s.def_tackles_solo + s.def_tackle_assists
        return {
          ...base(a),
          tkl,
          solo: s.def_tackles_solo,
          tfl: s.def_tackles_for_loss,
          sacks: s.def_sacks,
          qbHits: s.def_qb_hits,
          int: s.def_interceptions,
          pd: s.def_pass_defended,
          ff: s.def_fumbles_forced,
          fr: s.fumble_recovery_opp,
          td: s.def_tds,
          // Rough "splash" score used for the default order only.
          impact: r1(
            tkl +
              s.def_tackles_for_loss * 2 +
              s.def_sacks * 6 +
              s.def_qb_hits +
              s.def_interceptions * 8 +
              s.def_pass_defended * 2 +
              s.def_fumbles_forced * 5 +
              s.def_tds * 8,
          ),
        }
      }),
    (x) => x.impact,
    150,
  )

  const kickers = top(
    players
      .filter((a) => a.s.fg_att + a.s.pat_att >= 5 && (a.pos === 'K' || a.s.fg_att >= 3))
      .map((a) => {
        const s = a.s
        return {
          ...base(a),
          fgm: s.fg_made,
          fga: s.fg_att,
          fgMiss: s.fg_missed,
          fgPct: s.fg_att ? r1((s.fg_made / s.fg_att) * 100) : 0,
          long: a.fgLong,
          m40: s.fg_made_40_49,
          m50: s.fg_made_50_59 + s.fg_made_60_,
          xpm: s.pat_made,
          xpa: s.pat_att,
          xpMiss: s.pat_att - s.pat_made,
          gw: s.gwfg_made,
          pts: s.fg_made * 3 + s.pat_made,
        }
      }),
    (x) => x.fgm,
    45,
  )

  // Team totals: sacks, takeaways / giveaways, kicking, penalties.
  const teams: Record<string, TeamExtra> = {}
  const team = (t: string) =>
    (teams[t] ??= {
      games: 0,
      sacks: 0,
      sacksAllowed: 0,
      ints: 0,
      fumRec: 0,
      takeaways: 0,
      giveaways: 0,
      defTds: 0,
      fgMade: 0,
      fgAtt: 0,
      fgMissed: 0,
      fgLong: 0,
      xpMade: 0,
      xpAtt: 0,
      penalties: 0,
      penaltyYds: 0,
    })
  for (const r of teamRows) {
    if (Number(r.season) !== season || r.season_type !== 'REG') continue
    const me = team(r.team)
    const opp = team(r.opponent_team)
    const give = n(r.passing_interceptions) + n(r.fumbles_lost_total)
    me.games++
    me.sacks += n(r.def_sacks)
    me.sacksAllowed += n(r.sacks_suffered)
    me.ints += n(r.def_interceptions)
    me.fumRec += n(r.fumble_recovery_opp)
    me.giveaways += give
    opp.takeaways += give
    me.defTds += n(r.def_tds)
    me.fgMade += n(r.fg_made)
    me.fgAtt += n(r.fg_att)
    me.fgMissed += n(r.fg_missed)
    me.fgLong = Math.max(me.fgLong, n(r.fg_long))
    me.xpMade += n(r.pat_made)
    me.xpAtt += n(r.pat_att)
    me.penalties += n(r.penalties)
    me.penaltyYds += n(r.penalty_yards)
  }
  for (const t of Object.values(teams)) t.sacks = r1(t.sacks)

  // Strip headshots below the top few of each list to keep the file small.
  const trimImg = <T extends { img?: string }>(list: T[], keep = 12) => list.map((x, i) => (i < keep ? x : { ...x, img: undefined }))

  return {
    season,
    throughWeek: maxWeek,
    qb: trimImg(qbs),
    rb: trimImg(rbs),
    wr: trimImg(receivers('WR', 2.5, 60)),
    te: trimImg(receivers('TE', 1.5, 35)),
    def: trimImg(defenders, 20),
    k: trimImg(kickers, 0),
    teams,
  }
}
