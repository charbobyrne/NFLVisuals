// Play-call prediction, independent of where the data comes from, so the data
// build and the backtest can run it in Node too (no JSON imports here).
//
//   bucketPredict  what NFL offenses called in the same situation bucket, tilted
//                  by this offense's tendencies (the original Coaches Mind)
//   modelPredict   the trained models in playModel.ts on top of that

import { bucketKey, type CallCounts, type Dir, type PlayCallingData, type Situation, type TeamTendency } from './playCallingTypes.ts'
import {
  FEATURES,
  contributions,
  features,
  fgMake,
  runModel,
  winProb,
  type DefFactors,
  type AnyModel,
  type Missing,
  type ModelCtx,
  type PlayModelData,
  type TeamFactors,
} from './playModel.ts'

export type CallType = 'run' | 'passShort' | 'passDeep' | 'punt' | 'fg' | 'kneel' | 'spike'
/** What we grade a prediction on: run vs pass vs kick vs clock play. */
export type CallGroup = 'run' | 'pass' | 'punt' | 'fg' | 'kneel' | 'spike'

export const CALL_LABEL: Record<CallType, string> = {
  run: 'Run',
  passShort: 'Short pass',
  passDeep: 'Deep pass',
  punt: 'Punt',
  fg: 'Field goal',
  kneel: 'Kneel',
  spike: 'Spike',
}
export const GROUP_LABEL: Record<CallGroup, string> = {
  run: 'Run',
  pass: 'Pass',
  punt: 'Punt',
  fg: 'Field goal',
  kneel: 'Kneel',
  spike: 'Spike',
}
export const groupOf = (c: CallType): CallGroup => (c === 'passShort' || c === 'passDeep' ? 'pass' : c)

export interface Prediction {
  probs: Record<CallType, number>
  groups: Record<CallGroup, number>
  top: CallType
  topGroup: CallGroup
  runDir: Dir
  passDir: Dir
  convRate: number | null // how often NFL offenses pick up the first down here
  sample: number // league plays behind the estimate
  team: TeamTendency | undefined
  reasons: string[]
  /** Offense's win chance from the trained model (when it ran). */
  wp?: number
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))
const pctTxt = (x: number) => `${Math.round(x * 100)}%`

function leagueCounts(s: Situation, PLAY_CALLING: PlayCallingData): CallCounts {
  for (const level of [0, 1, 2] as const) {
    const c = PLAY_CALLING.league[bucketKey(s, level)]
    if (c && c.n >= 40) return c
  }
  return (
    PLAY_CALLING.league[bucketKey(s, 2)] ?? {
      n: 0,
      run: 1,
      passShort: 1,
      passDeep: 0,
      passOther: 0,
      punt: 0,
      fg: 0,
      kneel: 0,
      spike: 0,
      conv: 0,
    }
  )
}

export function bucketPredict(s: Situation, offense: string, PLAY_CALLING: PlayCallingData): Prediction {
  const c = leagueCounts(s, PLAY_CALLING)
  const team = PLAY_CALLING.teams[offense]
  const reasons: string[] = []

  // League base rates. Uncharted dropbacks (sacks, scrambles) are split like the charted passes.
  const charted = c.passShort + c.passDeep || 1
  const base: Record<CallType, number> = {
    run: c.run,
    passShort: c.passShort + (c.passOther * c.passShort) / charted,
    passDeep: c.passDeep + (c.passOther * c.passDeep) / charted,
    punt: c.punt,
    fg: c.fg,
    kneel: c.kneel,
    spike: c.spike,
  }
  const total = Object.values(base).reduce((a, b) => a + b, 0) || 1
  const p = Object.fromEntries(Object.entries(base).map(([k, v]) => [k, v / total])) as Record<CallType, number>

  const leaguePass = p.passShort + p.passDeep
  const goMass = p.run + leaguePass
  reasons.push(
    `NFL offenses here: ${pctTxt(leaguePass / (goMass || 1))} pass, ${pctTxt(p.run / (goMass || 1))} run (${c.n.toLocaleString()} plays)`,
  )

  if (team) {
    // 4th down: scale going for it by this team's aggressiveness.
    if (s.down === 4 && team.fourthGoRate != null && team.fourthAttempts >= 6 && s.distance <= 3 && s.yardsToEndzone <= 60) {
      const ratio = clamp(team.fourthGoRate / (PLAY_CALLING.leagueShortFourthGoRate || 0.5), 0.5, 1.6)
      const kick = p.punt + p.fg
      const go = clamp(goMass * ratio, 0, 0.97)
      const scale = go / (goMass || 1)
      p.run *= scale
      p.passShort *= scale
      p.passDeep *= scale
      const kickScale = kick ? (1 - go - p.kneel - p.spike) / kick : 0
      p.punt *= kickScale
      p.fg *= kickScale
      reasons.push(
        `${offense} go for it on short 4th downs ${pctTxt(team.fourthGoRate)} of the time (NFL ${pctTxt(PLAY_CALLING.leagueShortFourthGoRate)})`,
      )
    }
    // Pass vs run: shift by the team's pass rate over expected on this down.
    const proe = clamp(team.proeByDown[s.down - 1] ?? team.proe, -0.15, 0.15)
    const mass = p.run + p.passShort + p.passDeep
    if (mass > 0) {
      const passShare = clamp((p.passShort + p.passDeep) / mass + proe, 0.03, 0.97)
      const deepShare = clamp(
        (p.passDeep / (p.passShort + p.passDeep || 1)) * (team.deepRate / (PLAY_CALLING.leagueDeepRate || 0.18)),
        0.02,
        0.6,
      )
      p.run = mass * (1 - passShare)
      p.passDeep = mass * passShare * deepShare
      p.passShort = mass * passShare * (1 - deepShare)
    }
    if (Math.abs(proe) >= 0.02)
      reasons.push(
        `${team.coach || offense} ${proe > 0 ? 'passes' : 'runs'} more than expected on ${ordinalDown(s.down)} down (${proe > 0 ? '+' : ''}${Math.round(proe * 100)} pts)`,
      )
    if (team.deepRate)
      reasons.push(`${offense} throw deep on ${pctTxt(team.deepRate)} of passes (NFL ${pctTxt(PLAY_CALLING.leagueDeepRate)})`)
  }

  // Victory formation: leading late with few enough seconds that kneeling on every
  // remaining down (~40s each) runs out the clock.
  const downsLeft = 4 - Math.min(4, Math.max(1, s.down)) + 1
  if (s.qtr >= 4 && s.scoreDiff > 0 && s.gameSecs <= downsLeft * 40) {
    const others = 1 - p.kneel
    const keep = 0.08 / (others || 1)
    for (const k of Object.keys(p) as CallType[]) if (k !== 'kneel') p[k] *= keep
    p.kneel = 0.92
    reasons.unshift(`Leading with ${s.gameSecs}s left: ${downsLeft} kneel${downsLeft > 1 ? 's' : ''} can run out the clock`)
  }

  const groups: Record<CallGroup, number> = {
    run: p.run,
    pass: p.passShort + p.passDeep,
    punt: p.punt,
    fg: p.fg,
    kneel: p.kneel,
    spike: p.spike,
  }
  const top = (Object.entries(p) as [CallType, number][]).sort((a, b) => b[1] - a[1])[0][0]
  const topGroup = (Object.entries(groups) as [CallGroup, number][]).sort((a, b) => b[1] - a[1])[0][0]
  return {
    probs: p,
    groups,
    top,
    topGroup,
    runDir: team?.runDir ?? { left: 0.33, middle: 0.34, right: 0.33 },
    passDir: team?.passDir ?? { left: 0.36, middle: 0.28, right: 0.36 },
    convRate: s.down >= 3 && c.n ? c.conv / c.n : null,
    sample: c.n,
    team,
    reasons,
  }
}

const ordinalDown = (d: number) => ['1st', '2nd', '3rd', '4th'][d - 1] ?? `${d}th`

// ---------- trained models (playModel.ts) ----------

/** Live context the trained models use beyond the down-and-distance situation. */
export interface CallExtras {
  defense: string
  /** Offense's pregame spread, positive = offense favored. */
  spread: number
  wind: number | null
  /** The QB in the game now (nflverse short name, "T.Lawrence"), if known. */
  passer: string | null
  /** This offense's pass rate over expected so far in the game (shrunk). */
  gameOe: number
  /** Expected missing share of each group (offense's, and the defense's), from the injury report. */
  missOff?: Missing
  missDef?: Missing
}

const ZERO_OFF: TeamFactors = { proe: 0, deep: 0, go: 0, passEpa: 0, rushEpa: 0 }
const ZERO_DEF: DefFactors = { passEpa: 0, rushEpa: 0 }

/** Shares from the situation table, as inputs to the trained models. */
export function tableShares(s: Situation, pc: PlayCallingData) {
  const c = leagueCounts(s, pc)
  const snaps = c.run + c.passShort + c.passDeep + c.passOther
  const plays = snaps + c.punt + c.fg
  return {
    pass: snaps ? (c.passShort + c.passDeep + c.passOther) / snaps : 0.55,
    go: plays ? snaps / plays : 0.3,
    fg: plays ? c.fg / plays : 0.3,
  }
}

export function contextFor(s: Situation, offense: string, model: PlayModelData, ex: CallExtras, pc?: PlayCallingData): ModelCtx {
  const team = model.teams[offense]
  const starter = team?.qb ?? null
  const passer = ex.passer ?? starter
  const qb = passer ? model.qbs[passer] : undefined
  return {
    ...s,
    yardsToEndzone: s.yardsToEndzone,
    spread: ex.spread,
    wind: ex.wind,
    off: team?.off ?? ZERO_OFF,
    def: model.teams[ex.defense]?.def ?? ZERO_DEF,
    qbEpa: qb?.epa ?? 0,
    backupQb: !!(passer && starter && passer !== starter && (model.qbs[starter]?.n ?? 0) >= 100),
    gameOe: ex.gameOe,
    table: pc ? tableShares(s, pc) : undefined,
    missOff: ex.missOff,
    missDef: ex.missDef,
  }
}

export interface ModelCalls {
  wp: number
  go: number
  punt: number
  fg: number
  pass: number // share of snaps (run or pass) that are passes
  deep: number // share of passes that are deep
  x: number[]
}

export function modelCalls(model: PlayModelData, ctx: ModelCtx): ModelCalls {
  const wp = winProb(model.wp, ctx)
  const x = features(ctx, wp)
  const [go, punt, fg] = ctx.down === 4 ? runModel(model.fourth, x) : [1, 0, 0]
  return { wp, go, punt, fg, pass: runModel(model.pass, x)[1], deep: runModel(model.deep, x)[1], x }
}

const pctT = (x: number) => `${Math.round(x * 100)}%`
const mmss = (secs: number) => `${Math.floor(secs / 60)}:${String(Math.round(secs % 60)).padStart(2, '0')}`

/** Plain-English version of one model feature, in this situation. */
function describe(f: string, c: ModelCtx, offense: string, defense: string, wp: number, passer: string | null): string | null {
  const y = c.yardsToEndzone
  const d = c.scoreDiff
  const score = d > 0 ? `Up ${d}` : d < 0 ? `Down ${-d}` : 'Tied'
  const clock = c.qtr >= 4 ? ` with ${mmss(c.gameSecs)} left` : c.qtr === 2 && c.halfSecs <= 300 ? ` late in the half` : ''
  switch (f) {
    case 'fg make':
    case 'fg range':
    case 'yardline': {
      const m = fgMake(y, c.wind)
      return m >= 0.5
        ? `A ${y + 17}-yard field goal (about ${pctT(m)} to make)`
        : y <= 55
          ? `Long kick: ${y + 17} yards`
          : `${y} yards from the end zone`
    }
    case 'own half':
    case 'backed up':
      return `On their own side of the field`
    case 'goal to go':
      return 'Goal to go'
    case 'distance':
    case 'dist 1':
    case 'dist ≤2':
    case 'dist 7+':
      return `${c.distance} yard${c.distance === 1 ? '' : 's'} to go`
    case 'lead':
    case 'up 9+':
    case 'up 17+':
    case 'down 9+':
    case 'down 4–8':
    case 'down 1–3':
    case 'late·lead':
    case 'late·up 9+':
    case 'late·behind':
    case 'late·down 17+':
    case 'last 3 min·down 17+':
    case 'last 3 min·up 9+':
    case 'last 3 min·down 1–8':
      return `${score}${clock}`
    case 'time left':
    case 'late 4th':
    case 'last 3 min':
      return c.qtr >= 4 ? `${mmss(c.gameSecs)} left in the game` : null
    case 'end of half':
    case 'end of half·fg range':
      return `${mmss(c.halfSecs)} left in the half`
    case 'win prob':
    case 'win prob 90+':
    case 'win prob <10':
    case 'wp 90+·late':
      return `${offense} ${pctT(wp)} to win`
    case 'team go':
      return Math.abs(c.off.go) < 0.04 ? null : `${offense} go for it on 4th down ${c.off.go > 0 ? 'more' : 'less'} than most teams`
    case 'team proe':
      return Math.abs(c.off.proe) < 0.015 ? null : `${offense} ${c.off.proe > 0 ? 'pass' : 'run'} more than expected this season`
    case 'team deep':
      return Math.abs(c.off.deep) < 0.01 ? null : `${offense} throw deep ${c.off.deep > 0 ? 'more' : 'less'} than most`
    case 'team pass vs run epa':
      return `${offense}’s ${c.off.passEpa > c.off.rushEpa ? 'passing' : 'run'} game has been working better`
    case 'opp pass vs run epa':
      return `${defense} are weaker against the ${c.def.passEpa > c.def.rushEpa ? 'pass' : 'run'}`
    case 'qb epa':
      return passer && Math.abs(c.qbEpa) >= 0.03 ? `${passer} ${c.qbEpa > 0 ? 'playing well' : 'struggling'} this season` : null
    case 'backup qb':
      return c.backupQb && passer ? `Backup QB ${passer} is in` : null
    case 'situation pass rate':
    case 'situation go rate':
    case 'situation fg rate':
      return null
    case 'WRs missing':
    case 'TEs missing':
    case 'RBs missing':
    case 'OL missing': {
      const g = ({ 'WRs missing': 'wr', 'TEs missing': 'te', 'RBs missing': 'rb', 'OL missing': 'ol' } as const)[f]
      const v = c.missOff?.[g] ?? 0
      return v >= 0.15
        ? `${offense} missing about ${pctT(v)} of their usual ${{ wr: 'receiver', te: 'tight end', rb: 'running back', ol: 'offensive line' }[g]} snaps`
        : null
    }
    case 'their DBs missing':
    case 'their front missing': {
      const g = f === 'their DBs missing' ? 'db' : 'front'
      const v = c.missDef?.[g] ?? 0
      return v >= 0.15 ? `${defense} missing about ${pctT(v)} of their usual ${g === 'db' ? 'secondary' : 'front seven'} snaps` : null
    }
    case 'game proe':
      return Math.abs(c.gameOe) < 0.03 ? null : `${offense} ${c.gameOe > 0 ? 'passing' : 'running'} more than usual in this game`
    case 'wind':
    case 'wind·deep side':
      return c.wind != null && c.wind >= 12 ? `Wind ${Math.round(c.wind)} mph` : null
    case '1st down':
    case '2nd down':
    case '3rd down':
    case '2nd·distance':
    case '3rd·distance':
    case '1st & 11+':
      return `${['1st', '2nd', '3rd', '4th'][c.down - 1]} and ${c.distance}`
  }
  return null
}

/** The few features that pushed hardest toward class `a` over class `b`. */
function why(m: AnyModel, x: number[], a: number, b: number, say: (f: string) => string | null, n = 3): string[] {
  const ca = contributions(m, x, a)
  const cb = contributions(m, x, b)
  const ranked = FEATURES.map((f, i) => ({ f, v: ca[i] - cb[i] }))
    .filter((r) => r.v > 0.08)
    .sort((p, q) => q.v - p.v)
  const out: string[] = []
  for (const r of ranked) {
    const t = say(r.f)
    if (t && !out.includes(t)) out.push(t)
    if (out.length >= n) break
  }
  return out
}

/**
 * The full prediction: the trained models decide kick vs go, pass vs run and deep vs
 * short; the situation table still supplies kneels and spikes, run/pass directions
 * and conversion rates. Falls back to the table alone without a model.
 */
export function predictCall(
  s: Situation,
  offense: string,
  pc: PlayCallingData,
  model: PlayModelData | null,
  ex: CallExtras | null,
  /** Backtests pass the context as it was at the time. */
  ctxAt?: ModelCtx,
): Prediction {
  const base = bucketPredict(s, offense, pc)
  if (!model || !ex) return base
  const ctx = ctxAt ?? contextFor(s, offense, model, ex, pc)
  const m = modelCalls(model, ctx)
  const p = { ...base.probs }
  // Clock plays at the very end of a half: a kick from range beats anything else.
  const lastKick = s.halfSecs <= 8 && s.yardsToEndzone <= 40 && (s.qtr === 2 || s.scoreDiff >= -3) && s.scoreDiff <= 0
  const rest = Math.max(0, 1 - p.kneel - p.spike)
  const fgEnd = lastKick && s.down < 4 ? 0.85 : 0
  const go = m.go * (1 - fgEnd)
  p.run = rest * go * (1 - m.pass)
  p.passShort = rest * go * m.pass * (1 - m.deep)
  p.passDeep = rest * go * m.pass * m.deep
  p.punt = rest * m.punt * (1 - fgEnd)
  p.fg = rest * (m.fg * (1 - fgEnd) + fgEnd)

  const groups: Record<CallGroup, number> = {
    run: p.run,
    pass: p.passShort + p.passDeep,
    punt: p.punt,
    fg: p.fg,
    kneel: p.kneel,
    spike: p.spike,
  }
  const top = (Object.entries(p) as [CallType, number][]).sort((a, b) => b[1] - a[1])[0][0]
  const topGroup = (Object.entries(groups) as [CallGroup, number][]).sort((a, b) => b[1] - a[1])[0][0]

  const team = model.teams[offense]
  const passer = ex.passer ?? team?.qb ?? null
  const say = (f: string) => describe(f, ctx, offense, ex.defense, m.wp, passer)
  let reasons: string[] = []
  if (base.reasons[0]?.startsWith('Leading with')) reasons.push(base.reasons[0])
  if (lastKick) reasons.push(`${mmss(s.halfSecs)} left in the half and in range: kick it`)
  if (s.down === 4 && topGroup !== 'kneel') {
    // 4th down: why this choice beat the runner-up (go = 0, punt = 1, fg = 2).
    const four = [m.go, m.punt, m.fg]
    const order = four.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0])
    const head = ['Go for it', 'Punt', 'Field goal'][order[0][1]]
    reasons.push(`${head} ${pctT(order[0][0])} · ${['go', 'punt', 'field goal'][order[1][1]]} ${pctT(order[1][0])}`)
    reasons.push(...why(model.fourth, m.x, order[0][1], order[1][1], say))
  }
  if (topGroup === 'run' || topGroup === 'pass' || s.down < 4) {
    const passTop = m.pass >= 0.5
    reasons.push(
      `${passTop ? 'Pass' : 'Run'} ${pctT(passTop ? m.pass : 1 - m.pass)} on a snap${m.pass >= 0.5 ? `, deep ${pctT(m.deep)} of passes` : ''}`,
    )
    reasons.push(...why(model.pass, m.x, passTop ? 1 : 0, passTop ? 0 : 1, say))
  }
  reasons = [...new Set(reasons)].slice(0, 6)
  reasons.push(base.reasons.find((r) => r.startsWith('NFL offenses here')) ?? '')
  return { ...base, probs: p, groups, top, topGroup, reasons: reasons.filter(Boolean), wp: m.wp }
}
