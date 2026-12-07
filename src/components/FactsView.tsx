import { ordinal } from '../lib/matchup'
import { useState, type ReactNode } from 'react'
import { LEADERS, TEAM_STATS } from '../data/context'
import { TEAM_BY_ID } from '../data/teams'
import { isFinal } from '../lib/standings'
import type { DefLeader, Game, KLeader, QbLeader, RbLeader, RecLeader, TeamExtra, TeamStatLine } from '../types'
import { SortableTable, type Column } from './SortableTable'
import { TeamChip } from './TeamChip'
import { TeamLogo } from './TeamLogo'

type Section = 'quick' | 'offense' | 'defense' | 'qb' | 'rb' | 'wr' | 'te' | 'def' | 'k' | 'special'

const SECTIONS: { id: Section; label: string }[] = [
  { id: 'quick', label: 'Quick facts' },
  { id: 'offense', label: 'Team offense' },
  { id: 'defense', label: 'Team defense' },
  { id: 'qb', label: 'Quarterbacks' },
  { id: 'rb', label: 'Running backs' },
  { id: 'wr', label: 'Wide receivers' },
  { id: 'te', label: 'Tight ends' },
  { id: 'def', label: 'Defensive players' },
  { id: 'k', label: 'Kickers' },
  { id: 'special', label: 'Sacks, kicking & penalties' },
]

interface TeamRow {
  id: string
  s: TeamStatLine
  x: TeamExtra
}

const TEAM_ROWS: TeamRow[] = Object.entries(TEAM_STATS.current.teams).map(([id, s]) => ({
  id,
  s,
  x: LEADERS.teams[id],
}))

const pct = (made: number, att: number) => (att ? Math.round((made / att) * 1000) / 10 : 0)
const signed = (v: number) => (v > 0 ? `+${v}` : String(v))

// ---------- shared cells ----------

interface Who {
  name: string
  team: string
  pos: string
  img?: string
}

function PlayerCell({ p }: { p: Who }) {
  return (
    <span className="fx-player">
      {p.img ? <img src={p.img} alt="" className="fx-head" loading="lazy" /> : <TeamLogo team={p.team} size={22} />}
      <span className="fx-pname">{p.name}</span>
      <TeamChip teamId={p.team} size={14} className="fx-chip" />
    </span>
  )
}

const playerCol = <T extends Who>(): Column<T> => ({
  key: 'name',
  label: 'Player',
  value: (r) => r.name,
  render: (r) => <PlayerCell p={r} />,
  className: 'left',
})
const gamesCol = <T extends { g: number }>(): Column<T> => ({ key: 'g', label: 'G', title: 'Games played', value: (r) => r.g })
const teamCol: Column<TeamRow> = {
  key: 'team',
  label: 'Team',
  value: (r) => TEAM_BY_ID.get(r.id)?.name ?? r.id,
  render: (r) => <TeamChip teamId={r.id} label="name" size={20} />,
  className: 'left',
}
const search = (r: Who) => `${r.name} ${r.team} ${TEAM_BY_ID.get(r.team)?.fullName ?? ''}`

// ---------- column sets ----------

const QB_COLS: Column<QbLeader>[] = [
  playerCol(),
  gamesCol(),
  { key: 'rating', label: 'Rating', title: 'NFL passer rating (max 158.3); default ranking', value: (r) => r.rating },
  { key: 'cmp', label: 'Cmp/Att', title: 'Completions / attempts', value: (r) => r.cmp, render: (r) => `${r.cmp}/${r.att}` },
  { key: 'pct', label: 'Cmp%', value: (r) => r.pct },
  { key: 'yds', label: 'Yds', title: 'Passing yards', value: (r) => r.yds },
  { key: 'ypg', label: 'Yds/G', value: (r) => r.ypg },
  { key: 'ypa', label: 'Y/A', title: 'Yards per pass attempt', value: (r) => r.ypa },
  { key: 'td', label: 'TD', value: (r) => r.td },
  { key: 'int', label: 'INT', value: (r) => r.int, asc: true },
  { key: 'tdint', label: 'TD:INT', value: (r) => (r.int ? r.td / r.int : r.td), render: (r) => `${r.td}:${r.int}` },
  { key: 'sk', label: 'Sacked', value: (r) => r.sk, asc: true },
  { key: 'long40', label: '40+', title: 'Completions of 40+ yards', value: (r) => r.long40 },
  { key: 'epa', label: 'EPA', title: 'Expected points added on passes: total value added above an average play', value: (r) => r.epa },
  { key: 'rushYds', label: 'Rush Yds', value: (r) => r.rushYds },
  { key: 'rushTd', label: 'Rush TD', value: (r) => r.rushTd },
]

const RB_COLS: Column<RbLeader>[] = [
  playerCol(),
  gamesCol(),
  { key: 'yds', label: 'Rush Yds', title: 'Rushing yards; default ranking', value: (r) => r.yds },
  { key: 'car', label: 'Car', title: 'Carries', value: (r) => r.car },
  { key: 'ypc', label: 'Y/C', title: 'Yards per carry', value: (r) => r.ypc },
  { key: 'ypg', label: 'Yds/G', value: (r) => r.ypg },
  { key: 'td', label: 'TD', title: 'Rushing touchdowns', value: (r) => r.td },
  { key: 'fd', label: '1st', title: 'Rushing first downs', value: (r) => r.fd },
  { key: 'long20', label: '20+', title: 'Runs of 20+ yards', value: (r) => r.long20 },
  { key: 'rec', label: 'Rec', value: (r) => r.rec },
  { key: 'recYds', label: 'Rec Yds', value: (r) => r.recYds },
  { key: 'scrim', label: 'Scrim Yds', title: 'Rushing + receiving yards', value: (r) => r.scrim },
  { key: 'tot', label: 'Tot TD', value: (r) => r.td + r.recTd },
  { key: 'fum', label: 'Fum', title: 'Fumbles lost', value: (r) => r.fum, asc: true },
  { key: 'fpts', label: 'PPR', title: 'Fantasy points (PPR)', value: (r) => r.fpts },
]

const REC_COLS: Column<RecLeader>[] = [
  playerCol(),
  gamesCol(),
  { key: 'yds', label: 'Rec Yds', title: 'Receiving yards; default ranking', value: (r) => r.yds },
  { key: 'rec', label: 'Rec', title: 'Receptions', value: (r) => r.rec },
  { key: 'tgt', label: 'Tgt', title: 'Targets', value: (r) => r.tgt },
  { key: 'catchPct', label: 'Catch%', value: (r) => r.catchPct },
  { key: 'ypr', label: 'Y/R', title: 'Yards per reception', value: (r) => r.ypr },
  { key: 'ypg', label: 'Yds/G', value: (r) => r.ypg },
  { key: 'td', label: 'TD', value: (r) => r.td },
  { key: 'yac', label: 'YAC', title: 'Yards after catch', value: (r) => r.yac },
  { key: 'fd', label: '1st', title: 'Receiving first downs', value: (r) => r.fd },
  { key: 'long20', label: '20+', title: 'Catches of 20+ yards', value: (r) => r.long20 },
  { key: 'tgtShare', label: 'Tgt%', title: "Share of the team's targets", value: (r) => r.tgtShare },
  { key: 'fpts', label: 'PPR', title: 'Fantasy points (PPR)', value: (r) => r.fpts },
]

const DEF_COLS: Column<DefLeader>[] = [
  playerCol(),
  { key: 'pos', label: 'Pos', value: (r) => r.pos },
  gamesCol(),
  {
    key: 'impact',
    label: 'Impact',
    title: 'Default ranking: tackles + 2×TFL + 6×sacks + QB hits + 8×INT + 2×passes defended + 5×forced fumbles + 8×TD',
    value: (r) => r.impact,
  },
  { key: 'tkl', label: 'Tkl', title: 'Combined tackles', value: (r) => r.tkl },
  { key: 'solo', label: 'Solo', value: (r) => r.solo },
  { key: 'tfl', label: 'TFL', title: 'Tackles for loss', value: (r) => r.tfl },
  { key: 'sacks', label: 'Sacks', value: (r) => r.sacks },
  { key: 'qbHits', label: 'QB Hits', value: (r) => r.qbHits },
  { key: 'int', label: 'INT', value: (r) => r.int },
  { key: 'pd', label: 'PD', title: 'Passes defended', value: (r) => r.pd },
  { key: 'ff', label: 'FF', title: 'Forced fumbles', value: (r) => r.ff },
  { key: 'fr', label: 'FR', title: 'Fumble recoveries', value: (r) => r.fr },
  { key: 'td', label: 'TD', title: 'Defensive touchdowns', value: (r) => r.td },
]

const K_COLS: Column<KLeader>[] = [
  playerCol(),
  gamesCol(),
  { key: 'fgm', label: 'FGM', title: 'Field goals made; default ranking', value: (r) => r.fgm },
  { key: 'fga', label: 'FGA', value: (r) => r.fga },
  { key: 'fgPct', label: 'FG%', value: (r) => r.fgPct },
  { key: 'fgMiss', label: 'Missed FG', value: (r) => r.fgMiss, asc: true },
  { key: 'long', label: 'Long', value: (r) => r.long },
  { key: 'm40', label: '40-49', title: 'Made from 40-49 yards', value: (r) => r.m40 },
  { key: 'm50', label: '50+', title: 'Made from 50+ yards', value: (r) => r.m50 },
  { key: 'xp', label: 'XP', title: 'Extra points made/attempted', value: (r) => pct(r.xpm, r.xpa), render: (r) => `${r.xpm}/${r.xpa}` },
  { key: 'xpMiss', label: 'Missed XP', value: (r) => r.xpMiss, asc: true },
  { key: 'gw', label: 'GW FG', title: 'Game-winning field goals', value: (r) => r.gw },
  { key: 'pts', label: 'Pts', title: 'Points scored (3×FG + XP)', value: (r) => r.pts },
]

const OFF_COLS: Column<TeamRow>[] = [
  teamCol,
  { key: 'yds', label: 'Yds/G', title: 'Total yards per game; default ranking', value: (r) => r.s.ydsPg },
  { key: 'ppg', label: 'Pts/G', value: (r) => r.s.ppg },
  { key: 'pass', label: 'Pass Yds/G', value: (r) => r.s.passYdsPg },
  { key: 'rush', label: 'Rush Yds/G', value: (r) => r.s.rushYdsPg },
  { key: 'give', label: 'Giveaways', value: (r) => r.x?.giveaways ?? 0, asc: true },
  { key: 'skA', label: 'Sacks Allowed', value: (r) => r.x?.sacksAllowed ?? 0, asc: true },
  { key: 'to', label: 'TO Diff', title: 'Turnover differential', value: (r) => r.s.turnoverDiff, render: (r) => signed(r.s.turnoverDiff) },
  { key: 'pr', label: 'Pass Rk', value: (r) => r.s.rank.passOffense, asc: true },
  { key: 'rr', label: 'Rush Rk', value: (r) => r.s.rank.rushOffense, asc: true },
]

const DEF_TEAM_COLS: Column<TeamRow>[] = [
  teamCol,
  { key: 'yds', label: 'Yds/G Allowed', title: 'Total yards allowed per game; default ranking', value: (r) => r.s.ydsAllowedPg, asc: true },
  { key: 'pa', label: 'Pts/G Allowed', value: (r) => r.s.papg, asc: true },
  { key: 'pass', label: 'Pass Yds/G', value: (r) => r.s.passAllowedPg, asc: true },
  { key: 'rush', label: 'Rush Yds/G', value: (r) => r.s.rushAllowedPg, asc: true },
  { key: 'sacks', label: 'Sacks', value: (r) => r.x?.sacks ?? 0 },
  { key: 'ints', label: 'INT', value: (r) => r.x?.ints ?? 0 },
  { key: 'take', label: 'Takeaways', value: (r) => r.x?.takeaways ?? 0 },
  { key: 'dtd', label: 'Def TD', value: (r) => r.x?.defTds ?? 0 },
  { key: 'pr', label: 'Pass D Rk', value: (r) => r.s.rank.passDefense, asc: true },
  { key: 'rr', label: 'Run D Rk', value: (r) => r.s.rank.rushDefense, asc: true },
]

const SPECIAL_COLS: Column<TeamRow>[] = [
  teamCol,
  { key: 'sacks', label: 'Sacks', title: 'Sacks by the defense; default ranking', value: (r) => r.x?.sacks ?? 0 },
  { key: 'skA', label: 'Sacks Allowed', value: (r) => r.x?.sacksAllowed ?? 0, asc: true },
  { key: 'fgm', label: 'FGM', value: (r) => r.x?.fgMade ?? 0 },
  { key: 'fga', label: 'FGA', value: (r) => r.x?.fgAtt ?? 0 },
  { key: 'fgp', label: 'FG%', value: (r) => pct(r.x?.fgMade ?? 0, r.x?.fgAtt ?? 0) },
  { key: 'fgmiss', label: 'Missed FG', value: (r) => r.x?.fgMissed ?? 0, asc: true },
  { key: 'long', label: 'Long FG', value: (r) => r.x?.fgLong ?? 0 },
  { key: 'xp', label: 'XP', value: (r) => pct(r.x?.xpMade ?? 0, r.x?.xpAtt ?? 0), render: (r) => `${r.x?.xpMade ?? 0}/${r.x?.xpAtt ?? 0}` },
  { key: 'pen', label: 'Penalties', value: (r) => r.x?.penalties ?? 0, asc: true },
  { key: 'penY', label: 'Pen Yds', value: (r) => r.x?.penaltyYds ?? 0, asc: true },
]

// ---------- quick facts ----------

interface BoardRow {
  key: string
  who: ReactNode
  value: number
  text: string
}

interface Board {
  title: string
  note?: string
  rows: BoardRow[]
  /** Bars shrink as values grow (e.g. points allowed). */
  lowIsGood?: boolean
}

function Leaderboard({ b }: { b: Board }) {
  if (!b.rows.length) return null
  const vals = b.rows.map((r) => r.value)
  const best = b.lowIsGood ? Math.min(...vals) : Math.max(...vals)
  const width = (v: number) => (b.lowIsGood ? (best / (v || 1)) * 100 : best ? (v / best) * 100 : 0)
  return (
    <div className="qf-board">
      <div className="qf-board-head">
        <span>{b.title}</span>
        {b.note && <span className="muted small">{b.note}</span>}
      </div>
      {b.rows.map((r, i) => (
        <div key={r.key} className={`qf-row ${i === 0 ? 'lead' : ''}`}>
          <span className="qf-rank">{i + 1}</span>
          <span className="qf-who">{r.who}</span>
          <span className="qf-val">{r.text}</span>
          <span className="qf-bar">
            <span style={{ width: `${Math.max(4, width(r.value))}%` }} />
          </span>
        </div>
      ))}
    </div>
  )
}

const N = 5

function players<T extends Who & { id: string }>(list: T[], val: (r: T) => number, fmt: (r: T) => string, n = N): BoardRow[] {
  return [...list]
    .sort((a, b) => val(b) - val(a))
    .slice(0, n)
    .map((p) => ({ key: p.id, who: <PlayerCell p={p} />, value: val(p), text: fmt(p) }))
}

function teams(val: (r: TeamRow) => number, fmt: (r: TeamRow) => string, low = false, n = N): BoardRow[] {
  return [...TEAM_ROWS]
    .sort((a, b) => (low ? val(a) - val(b) : val(b) - val(a)))
    .slice(0, n)
    .map((r) => ({ key: r.id, who: <TeamChip teamId={r.id} label="name" size={18} />, value: val(r), text: fmt(r) }))
}

function gameRow(g: Game, value: number, text: string): BoardRow {
  const homeWon = g.homeScore! >= g.awayScore!
  const [w, l] = homeWon ? [g.home, g.away] : [g.away, g.home]
  const [ws, ls] = homeWon ? [g.homeScore, g.awayScore] : [g.awayScore, g.homeScore]
  return {
    key: g.id,
    who: (
      <span className="fx-game">
        <TeamChip teamId={w} size={16} /> {ws}–{ls} <TeamChip teamId={l} size={16} />
        <span className="muted small"> Wk {g.week}</span>
      </span>
    ),
    value,
    text,
  }
}

/** Active win / loss streaks from finished regular-season games. */
function streaks(games: Game[]) {
  const byTeam = new Map<string, ('W' | 'L' | 'T')[]>()
  const finals = games.filter((g) => g.gameType === 'REG' && isFinal(g)).sort((a, b) => a.week - b.week)
  for (const g of finals) {
    for (const [me, mine, theirs] of [
      [g.home, g.homeScore!, g.awayScore!],
      [g.away, g.awayScore!, g.homeScore!],
    ] as const) {
      const list = byTeam.get(me) ?? []
      list.push(mine > theirs ? 'W' : mine < theirs ? 'L' : 'T')
      byTeam.set(me, list)
    }
  }
  return [...byTeam.entries()].map(([id, res]) => {
    const last = res.at(-1)!
    let len = 0
    for (let i = res.length - 1; i >= 0 && res[i] === last; i--) len++
    return { id, kind: last, len }
  })
}

type QfGroup = 'passing' | 'skill' | 'defense' | 'kicking' | 'teams' | 'games'
const QF_GROUPS: { id: QfGroup; label: string }[] = [
  { id: 'passing', label: 'Passing' },
  { id: 'skill', label: 'Rushing & receiving' },
  { id: 'defense', label: 'Defense' },
  { id: 'kicking', label: 'Kicking' },
  { id: 'teams', label: 'Teams' },
  { id: 'games', label: 'Games & streaks' },
]

function buildBoards(group: QfGroup, games: Game[]): Board[] {
  const receivers = [...LEADERS.wr, ...LEADERS.te]
  switch (group) {
    case 'passing':
      return [
        {
          title: 'Passing yards',
          rows: players(
            LEADERS.qb,
            (r) => r.yds,
            (r) => r.yds.toLocaleString(),
          ),
        },
        {
          title: 'Passing touchdowns',
          rows: players(
            LEADERS.qb,
            (r) => r.td,
            (r) => `${r.td}`,
          ),
        },
        {
          title: 'Passer rating',
          note: 'qualified',
          rows: players(
            LEADERS.qb,
            (r) => r.rating,
            (r) => r.rating.toFixed(1),
          ),
        },
        {
          title: 'Completion %',
          note: 'qualified',
          rows: players(
            LEADERS.qb,
            (r) => r.pct,
            (r) => `${r.pct}%`,
          ),
        },
        {
          title: 'Most interceptions thrown',
          rows: players(
            LEADERS.qb,
            (r) => r.int,
            (r) => `${r.int}`,
          ),
        },
        {
          title: 'Most times sacked',
          rows: players(
            LEADERS.qb,
            (r) => r.sk,
            (r) => `${r.sk}`,
          ),
        },
      ]
    case 'skill':
      return [
        {
          title: 'Rushing yards',
          note: 'RBs',
          rows: players(
            LEADERS.rb,
            (r) => r.yds,
            (r) => r.yds.toLocaleString(),
          ),
        },
        {
          title: 'Rushing touchdowns',
          note: 'RBs',
          rows: players(
            LEADERS.rb,
            (r) => r.td,
            (r) => `${r.td}`,
          ),
        },
        {
          title: 'Yards from scrimmage',
          note: 'RBs',
          rows: players(
            LEADERS.rb,
            (r) => r.scrim,
            (r) => r.scrim.toLocaleString(),
          ),
        },
        {
          title: 'Receiving yards',
          rows: players(
            receivers,
            (r) => r.yds,
            (r) => r.yds.toLocaleString(),
          ),
        },
        {
          title: 'Receptions',
          rows: players(
            receivers,
            (r) => r.rec,
            (r) => `${r.rec}`,
          ),
        },
        {
          title: 'Receiving touchdowns',
          rows: players(
            receivers,
            (r) => r.td,
            (r) => `${r.td}`,
          ),
        },
      ]
    case 'defense':
      return [
        {
          title: 'Sacks',
          rows: players(
            LEADERS.def,
            (r) => r.sacks,
            (r) => `${r.sacks}`,
          ),
        },
        {
          title: 'Tackles',
          rows: players(
            LEADERS.def,
            (r) => r.tkl,
            (r) => `${r.tkl}`,
          ),
        },
        {
          title: 'Interceptions',
          rows: players(
            LEADERS.def,
            (r) => r.int,
            (r) => `${r.int}`,
          ),
        },
        {
          title: 'Tackles for loss',
          rows: players(
            LEADERS.def,
            (r) => r.tfl,
            (r) => `${r.tfl}`,
          ),
        },
        {
          title: 'Passes defended',
          rows: players(
            LEADERS.def,
            (r) => r.pd,
            (r) => `${r.pd}`,
          ),
        },
        {
          title: 'Forced fumbles',
          rows: players(
            LEADERS.def,
            (r) => r.ff,
            (r) => `${r.ff}`,
          ),
        },
      ]
    case 'kicking': {
      const minFga = Math.max(5, Math.round(LEADERS.throughWeek * 1.2))
      const misses = LEADERS.k.map((k) => ({ ...k, misses: k.fgMiss + k.xpMiss }))
      return [
        {
          title: 'Field goals made',
          rows: players(
            LEADERS.k,
            (r) => r.fgm,
            (r) => `${r.fgm}/${r.fga}`,
          ),
        },
        {
          title: 'Most accurate',
          note: `min. ${minFga} att.`,
          rows: players(
            LEADERS.k.filter((k) => k.fga >= minFga),
            (r) => r.fgPct + r.fgm / 1000,
            (r) => `${r.fgPct}%`,
          ),
        },
        {
          title: 'Longest field goal',
          rows: players(
            LEADERS.k,
            (r) => r.long,
            (r) => `${r.long} yds`,
          ),
        },
        {
          title: '50+ yard field goals',
          rows: players(
            LEADERS.k,
            (r) => r.m50,
            (r) => `${r.m50}`,
          ),
        },
        {
          title: 'Most missed kicks',
          note: 'FG + XP',
          rows: players(
            misses,
            (r) => r.misses,
            (r) => `${r.fgMiss} FG · ${r.xpMiss} XP`,
          ),
        },
        {
          title: 'Points scored',
          rows: players(
            LEADERS.k,
            (r) => r.pts,
            (r) => `${r.pts}`,
          ),
        },
      ]
    }
    case 'teams':
      return [
        {
          title: 'Points per game',
          rows: teams(
            (r) => r.s.ppg,
            (r) => `${r.s.ppg}`,
          ),
        },
        {
          title: 'Fewest points allowed',
          note: 'per game',
          lowIsGood: true,
          rows: teams(
            (r) => r.s.papg,
            (r) => `${r.s.papg}`,
            true,
          ),
        },
        {
          title: 'Turnover margin',
          rows: teams(
            (r) => r.s.turnoverDiff,
            (r) => signed(r.s.turnoverDiff),
          ),
        },
        {
          title: 'Team sacks',
          rows: teams(
            (r) => r.x?.sacks ?? 0,
            (r) => `${r.x?.sacks ?? 0}`,
          ),
        },
        {
          title: 'Takeaways',
          rows: teams(
            (r) => r.x?.takeaways ?? 0,
            (r) => `${r.x?.takeaways ?? 0}`,
          ),
        },
        {
          title: 'Most penalty yards',
          rows: teams(
            (r) => r.x?.penaltyYds ?? 0,
            (r) => `${r.x?.penaltyYds ?? 0}`,
          ),
        },
      ]
    case 'games': {
      const finals = games.filter((g) => g.gameType === 'REG' && isFinal(g))
      const margin = (g: Game) => Math.abs(g.homeScore! - g.awayScore!)
      const total = (g: Game) => g.homeScore! + g.awayScore!
      const st = streaks(games)
      const streakRows = (kind: 'W' | 'L') =>
        st
          .filter((s) => s.kind === kind)
          .sort((a, b) => b.len - a.len)
          .slice(0, N)
          .map((s) => ({ key: s.id, who: <TeamChip teamId={s.id} label="name" size={18} />, value: s.len, text: `${s.len} ${kind}` }))
      return [
        {
          title: 'Biggest blowouts',
          rows: [...finals]
            .sort((a, b) => margin(b) - margin(a))
            .slice(0, N)
            .map((g) => gameRow(g, margin(g), `+${margin(g)}`)),
        },
        {
          title: 'Highest-scoring games',
          rows: [...finals]
            .sort((a, b) => total(b) - total(a))
            .slice(0, N)
            .map((g) => gameRow(g, total(g), `${total(g)} pts`)),
        },
        {
          title: 'Closest games',
          lowIsGood: true,
          rows: [...finals]
            .sort((a, b) => margin(a) - margin(b) || total(b) - total(a))
            .slice(0, N)
            .map((g) => gameRow(g, margin(g) || 0.5, margin(g) ? `${margin(g)} pt` : 'Tie')),
        },
        { title: 'Active win streaks', rows: streakRows('W') },
        { title: 'Active losing streaks', rows: streakRows('L') },
      ]
    }
  }
}

function HeroTile({ label, who, value, sub }: { label: string; who: ReactNode; value: string; sub?: string }) {
  return (
    <div className="qf-hero">
      <div className="round-title">{label}</div>
      <div className="qf-hero-val">{value}</div>
      <div className="qf-hero-who">{who}</div>
      {sub && <div className="muted small">{sub}</div>}
    </div>
  )
}

function QuickFacts({ games }: { games: Game[] }) {
  const [group, setGroup] = useState<QfGroup>('passing')
  const by = <T,>(list: T[], f: (x: T) => number) => [...list].sort((a, b) => f(b) - f(a))[0]
  const qb = by(LEADERS.qb, (r) => r.yds)
  const rb = by(LEADERS.rb, (r) => r.yds)
  const rec = by([...LEADERS.wr, ...LEADERS.te], (r) => r.yds)
  const sack = by(LEADERS.def, (r) => r.sacks)
  const off = by(TEAM_ROWS, (r) => r.s.ppg)
  const def = by(TEAM_ROWS, (r) => -r.s.papg)
  // The Team offense / defense tables rank by yards, so show that rank too.
  const rankOf = (id: string, f: (r: TeamRow) => number) => [...TEAM_ROWS].sort((a, b) => f(a) - f(b)).findIndex((r) => r.id === id) + 1
  const offYdsRank = off ? rankOf(off.id, (r) => -r.s.ydsPg) : 0
  const defYdsRank = def ? rankOf(def.id, (r) => r.s.ydsAllowedPg) : 0
  const boards = buildBoards(group, games)

  return (
    <div className="qf">
      <div className="qf-heroes">
        {qb && (
          <HeroTile
            label="Passing leader"
            value={`${qb.yds.toLocaleString()} yds`}
            who={<PlayerCell p={qb} />}
            sub={`${qb.td} TD · ${qb.rating} rating`}
          />
        )}
        {rb && (
          <HeroTile
            label="Rushing leader"
            value={`${rb.yds.toLocaleString()} yds`}
            who={<PlayerCell p={rb} />}
            sub={`${rb.td} TD · ${rb.ypc} per carry`}
          />
        )}
        {rec && (
          <HeroTile
            label="Receiving leader"
            value={`${rec.yds.toLocaleString()} yds`}
            who={<PlayerCell p={rec} />}
            sub={`${rec.rec} catches · ${rec.td} TD`}
          />
        )}
        {sack && (
          <HeroTile
            label="Sack leader"
            value={`${sack.sacks} sacks`}
            who={<PlayerCell p={sack} />}
            sub={`${sack.tkl} tackles · ${sack.ff} FF`}
          />
        )}
        {off && (
          <HeroTile
            label="Top scoring offense"
            value={`${off.s.ppg} ppg`}
            who={<TeamChip teamId={off.id} label="name" size={22} />}
            sub={`${off.s.ydsPg} yds/g · ${ordinal(offYdsRank)} in yards`}
          />
        )}
        {def && (
          <HeroTile
            label="Top scoring defense"
            value={`${def.s.papg} ppg allowed`}
            who={<TeamChip teamId={def.id} label="name" size={22} />}
            sub={`${def.s.ydsAllowedPg} yds/g allowed · ${ordinal(defYdsRank)} in yards`}
          />
        )}
      </div>

      <div className="seg qf-groups">
        {QF_GROUPS.map((g) => (
          <button key={g.id} className={g.id === group ? 'on' : ''} onClick={() => setGroup(g.id)}>
            {g.label}
          </button>
        ))}
      </div>

      <div className="qf-boards">
        {boards.map((b) => (
          <Leaderboard key={b.title} b={b} />
        ))}
      </div>
    </div>
  )
}

// ---------- view ----------

const BLURB: Record<Exclude<Section, 'quick'>, string> = {
  offense: 'All 32 teams, ranked by total yards per game. Click any column to re-rank by it.',
  defense: 'All 32 teams, ranked by fewest yards allowed per game, with sacks and takeaways.',
  qb: 'Ranked by NFL passer rating, which combines completion %, yards per attempt, TD rate and INT rate. Qualified passers only (about 14 attempts per team game).',
  rb: 'Ranked by rushing yards. Yards per carry, touchdowns, first downs and receiving work show why. Qualified backs only (about 4 carries per team game).',
  wr: 'Top 60 receivers by receiving yards. Targets, catch rate, yards after catch and target share show how they get there.',
  te: 'Top 35 tight ends by receiving yards.',
  def: 'Top 150 defenders by an impact score that weighs tackles, sacks, takeaways and big plays. Sort by any column for pure tackles, sacks, INTs and more.',
  k: 'Every kicker with an attempt, ranked by field goals made. Sort by Missed FG or FG% to see who’s struggling.',
  special: 'All 32 teams: pass rush, protection, kicking and discipline. Ranked by sacks.',
}

export function FactsView({ games }: { games: Game[] }) {
  const [section, setSection] = useState<Section>('quick')
  const rowLimit = 25

  return (
    <div className="facts">
      <section className="panel fx-toolbar">
        <div className="fx-nav">
          {SECTIONS.map((s) => (
            <button key={s.id} className={`fx-pill ${section === s.id ? 'on' : ''}`} onClick={() => setSection(s.id)}>
              {s.label}
            </button>
          ))}
        </div>
        <p className="muted small">
          {LEADERS.season} regular season through Week {LEADERS.throughWeek} · nflverse stats. {section !== 'quick' && BLURB[section]}
        </p>
      </section>

      <section className="panel">
        {section === 'quick' && <QuickFacts games={games} />}
        {section === 'offense' && <SortableTable rows={TEAM_ROWS} columns={OFF_COLS} rowKey={(r) => r.id} defaultSort="yds" />}
        {section === 'defense' && <SortableTable rows={TEAM_ROWS} columns={DEF_TEAM_COLS} rowKey={(r) => r.id} defaultSort="yds" />}
        {section === 'special' && <SortableTable rows={TEAM_ROWS} columns={SPECIAL_COLS} rowKey={(r) => r.id} defaultSort="sacks" />}
        {section === 'qb' && (
          <SortableTable rows={LEADERS.qb} columns={QB_COLS} rowKey={(r) => r.id} defaultSort="rating" searchText={search} />
        )}
        {section === 'rb' && (
          <SortableTable rows={LEADERS.rb} columns={RB_COLS} rowKey={(r) => r.id} defaultSort="yds" limit={rowLimit} searchText={search} />
        )}
        {section === 'wr' && (
          <SortableTable rows={LEADERS.wr} columns={REC_COLS} rowKey={(r) => r.id} defaultSort="yds" limit={rowLimit} searchText={search} />
        )}
        {section === 'te' && (
          <SortableTable rows={LEADERS.te} columns={REC_COLS} rowKey={(r) => r.id} defaultSort="yds" limit={rowLimit} searchText={search} />
        )}
        {section === 'def' && (
          <SortableTable rows={LEADERS.def} columns={DEF_COLS} rowKey={(r) => r.id} defaultSort="impact" limit={50} searchText={search} />
        )}
        {section === 'k' && <SortableTable rows={LEADERS.k} columns={K_COLS} rowKey={(r) => r.id} defaultSort="fgm" searchText={search} />}
      </section>
    </div>
  )
}
