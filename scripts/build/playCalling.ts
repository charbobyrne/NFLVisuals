// Play-calling tendencies for Coaches Mind, from nflverse play-by-play.
//
//   league  what NFL offenses call in each situation (down, distance, field
//           zone, game state) over the last two seasons, plus how often that
//           down converts
//   teams   each offense's calling pattern this season: pass rate over
//           expected (nflverse's xpass model) overall and by down, run and
//           pass directions, deep-shot rate, 4th-down aggressiveness, shotgun
//           and no-huddle rates, its head coach, and who gets the ball lately

import { gunzipSync } from 'node:zlib'
import { NFLVERSE_RELEASES } from '../../src/lib/nflverse.ts'
import { bucketKey, type CallCounts, type PlayCallingData, type TeamTendency } from '../../src/lib/playCallingTypes.ts'

const COLS = [
  'posteam',
  'season_type',
  'week',
  'down',
  'ydstogo',
  'yardline_100',
  'qtr',
  'half_seconds_remaining',
  'game_seconds_remaining',
  'score_differential',
  'play_type',
  'pass',
  'rush',
  'pass_length',
  'pass_location',
  'run_location',
  'pass_oe',
  'rusher_player_name',
  'receiver_player_name',
  'qb_scramble',
  'two_point_attempt',
  'first_down',
  'shotgun',
  'no_huddle',
  'home_team',
  'home_coach',
  'away_coach',
  // For the trained play model (scripts/build/playModel.ts).
  'game_id',
  'season',
  'defteam',
  'epa',
  'xpass',
  'wind',
  'roof',
  'spread_line',
  'result',
  'passer_player_name',
  'qb_dropback',
  'posteam_timeouts_remaining',
] as const
type Col = (typeof COLS)[number]
export type Play = Record<Col, string>

/** Split one CSV line (quoted fields may contain commas; nflverse has no embedded newlines). */
function splitLine(line: string): string[] {
  const out: string[] = []
  let field = ''
  let q = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (q) {
      if (c === '"') {
        if (line[i + 1] === '"') {
          field += '"'
          i++
        } else q = false
      } else field += c
    } else if (c === '"') q = true
    else if (c === ',') {
      out.push(field)
      field = ''
    } else field += c
  }
  out.push(field)
  return out
}

/** Download a season of play-by-play, keeping only the columns we use. */
export async function fetchPlays(season: number): Promise<Play[]> {
  const res = await fetch(`${NFLVERSE_RELEASES}/pbp/play_by_play_${season}.csv.gz`)
  if (!res.ok) throw new Error(`pbp ${season}: HTTP ${res.status}`)
  const text = gunzipSync(Buffer.from(await res.arrayBuffer())).toString('utf8')
  const lines = text.split('\n')
  const header = splitLine(lines[0].replace(/\r$/, ''))
  const idx = COLS.map((c) => header.indexOf(c))
  if (idx.some((i) => i < 0)) throw new Error(`pbp ${season}: missing columns`)
  const plays: Play[] = []
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i]
    if (!line) continue
    const f = splitLine(line.replace(/\r$/, ''))
    const p = {} as Play
    COLS.forEach((c, j) => (p[c] = f[idx[j]] === 'NA' ? '' : (f[idx[j]] ?? '')))
    plays.push(p)
  }
  return plays
}

export type Call = keyof Omit<CallCounts, 'n' | 'conv'>

/** What was called, or null for plays that don't count (penalties, kickoffs, 2-pt tries). */
export function callOf(p: Play): Call | null {
  if (p.two_point_attempt === '1' || !p.down) return null
  switch (p.play_type) {
    case 'qb_kneel':
      return 'kneel'
    case 'qb_spike':
      return 'spike'
    case 'punt':
      return 'punt'
    case 'field_goal':
      return 'fg'
  }
  if (p.pass === '1') return p.pass_length === 'deep' ? 'passDeep' : p.pass_length === 'short' ? 'passShort' : 'passOther'
  if (p.rush === '1') return 'run'
  return null
}

const empty = (): CallCounts => ({ n: 0, run: 0, passShort: 0, passDeep: 0, passOther: 0, punt: 0, fg: 0, kneel: 0, spike: 0, conv: 0 })
const r3 = (x: number) => Math.round(x * 1000) / 1000
const share = (m: Map<string, number>, total: number, top: number) =>
  [...m.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, top)
    .map(([name, c]) => ({ name, share: r3(c / total) }))

function dirShare(counts: Record<string, number>) {
  const t = (counts.left ?? 0) + (counts.middle ?? 0) + (counts.right ?? 0)
  return t
    ? { left: r3(counts.left / t), middle: r3(counts.middle / t), right: r3(counts.right / t) }
    : { left: 0.33, middle: 0.34, right: 0.33 }
}

export function buildPlayCalling(seasons: number[], playsBySeason: Map<number, Play[]>, current: number): PlayCallingData {
  // ----- league situation table (all seasons) -----
  const league: Record<string, CallCounts> = {}
  const add = (key: string, call: Call, conv: boolean) => {
    const c = (league[key] ??= empty())
    c.n++
    c[call]++
    if (conv) c.conv++
  }
  for (const s of seasons) {
    for (const p of playsBySeason.get(s) ?? []) {
      if (p.season_type !== 'REG') continue
      const call = callOf(p)
      if (!call) continue
      const sit = {
        down: Number(p.down),
        distance: Number(p.ydstogo),
        yardsToEndzone: Number(p.yardline_100),
        qtr: Number(p.qtr),
        halfSecs: Number(p.half_seconds_remaining),
        gameSecs: Number(p.game_seconds_remaining),
        scoreDiff: Number(p.score_differential),
      }
      const conv = p.first_down === '1'
      for (const level of [0, 1, 2] as const) add(bucketKey(sit, level), call, conv)
    }
  }

  // ----- team tendencies (current season, falling back to last season early on) -----
  const cur = playsBySeason.get(current) ?? []
  const teamSeason = cur.filter((p) => p.season_type === 'REG').length > 3000 ? current : current - 1
  const plays = (playsBySeason.get(teamSeason) ?? []).filter((p) => p.season_type === 'REG' && p.posteam)
  const maxWeek = Math.max(0, ...plays.map((p) => Number(p.week)))

  // League rates to compare teams against.
  let lgShortFourth = 0
  let lgShortFourthGo = 0
  let lgPass = 0
  let lgDeep = 0
  for (const p of plays) {
    const call = callOf(p)
    if (!call) continue
    if (p.down === '4' && Number(p.ydstogo) <= 3 && Number(p.yardline_100) <= 60) {
      lgShortFourth++
      if (call === 'run' || call.startsWith('pass')) lgShortFourthGo++
    }
    if (call === 'passShort' || call === 'passDeep') {
      lgPass++
      if (call === 'passDeep') lgDeep++
    }
  }

  const teams: Record<string, TeamTendency> = {}
  const byTeam = new Map<string, Play[]>()
  for (const p of plays) (byTeam.get(p.posteam) ?? byTeam.set(p.posteam, []).get(p.posteam)!).push(p)
  for (const [team, list] of byTeam) {
    const oe: number[] = []
    const oeDown: number[][] = [[], [], [], []]
    const runDir: Record<string, number> = { left: 0, middle: 0, right: 0 }
    const passDir: Record<string, number> = { left: 0, middle: 0, right: 0 }
    let snaps = 0
    let gun = 0
    let hurry = 0
    let passes = 0
    let deep = 0
    let earlyPass = 0
    let early = 0
    let fourth = 0
    let fourthGo = 0
    let rzPass = 0
    let rz = 0
    const rushers = new Map<string, number>()
    const targets = new Map<string, number>()
    let rushTot = 0
    let tgtTot = 0
    let coach = ''
    let coachWeek = -1
    for (const p of list) {
      const wk = Number(p.week)
      if (wk > coachWeek) {
        coachWeek = wk
        coach = p.posteam === p.home_team ? p.home_coach : p.away_coach
      }
      const call = callOf(p)
      if (!call) continue
      snaps++
      if (p.shotgun === '1') gun++
      if (p.no_huddle === '1') hurry++
      const isPass = call.startsWith('pass')
      const isRun = call === 'run'
      if (p.pass_oe !== '' && (isPass || isRun)) {
        const v = Number(p.pass_oe)
        oe.push(v)
        oeDown[Number(p.down) - 1]?.push(v)
      }
      if ((isPass || isRun) && (p.down === '1' || p.down === '2')) {
        early++
        if (isPass) earlyPass++
      }
      if ((isPass || isRun) && Number(p.yardline_100) <= 20) {
        rz++
        if (isPass) rzPass++
      }
      if (isRun && p.qb_scramble !== '1' && p.run_location) runDir[p.run_location] = (runDir[p.run_location] ?? 0) + 1
      if (isPass && p.pass_location) passDir[p.pass_location] = (passDir[p.pass_location] ?? 0) + 1
      if (call === 'passShort' || call === 'passDeep') {
        passes++
        if (call === 'passDeep') deep++
      }
      if (p.down === '4' && Number(p.ydstogo) <= 3 && Number(p.yardline_100) <= 60) {
        fourth++
        if (isPass || isRun) fourthGo++
      }
      // Who gets the ball: last 6 weeks.
      if (wk > maxWeek - 6) {
        if (isRun && p.qb_scramble !== '1' && p.rusher_player_name) {
          rushTot++
          rushers.set(p.rusher_player_name, (rushers.get(p.rusher_player_name) ?? 0) + 1)
        }
        if (isPass && p.receiver_player_name) {
          tgtTot++
          targets.set(p.receiver_player_name, (targets.get(p.receiver_player_name) ?? 0) + 1)
        }
      }
    }
    const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0)
    teams[team] = {
      coach,
      plays: snaps,
      proe: r3(mean(oe) / 100),
      proeByDown: oeDown.map((a) => r3(mean(a) / 100)),
      earlyPassRate: early ? r3(earlyPass / early) : 0.5,
      redZonePassRate: rz ? r3(rzPass / rz) : 0.5,
      deepRate: passes ? r3(deep / passes) : 0,
      runDir: dirShare(runDir),
      passDir: dirShare(passDir),
      fourthGoRate: fourth ? r3(fourthGo / fourth) : null,
      fourthAttempts: fourth,
      shotgun: snaps ? r3(gun / snaps) : 0,
      noHuddle: snaps ? r3(hurry / snaps) : 0,
      rushers: rushTot ? share(rushers, rushTot, 3) : [],
      targets: tgtTot ? share(targets, tgtTot, 4) : [],
    }
  }

  return {
    seasons: [seasons[0], seasons.at(-1)!],
    teamSeason,
    throughWeek: maxWeek,
    leagueDeepRate: lgPass ? r3(lgDeep / lgPass) : 0.18,
    leagueShortFourthGoRate: lgShortFourth ? r3(lgShortFourthGo / lgShortFourth) : 0.5,
    league,
    teams,
  }
}
