// Coaches Mind: predicts the next play call from the situation, what NFL
// offenses call in that situation (nflverse play-by-play, last two seasons),
// and this offense's own calling pattern this season. Also scores those
// predictions against every play already run in the game.

import playCallingJson from '../data/generated/playcalling.json'
import type { Drive, LiveGame, Play, PlaySpot } from './espnLive'
import { bucketKey, type CallCounts, type Dir, type PlayCallingData, type Situation, type TeamTendency } from './playCallingTypes'

export const PLAY_CALLING = playCallingJson as unknown as PlayCallingData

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
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))
const pctTxt = (x: number) => `${Math.round(x * 100)}%`

function leagueCounts(s: Situation): CallCounts {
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

export function predict(s: Situation, offense: string): Prediction {
  const c = leagueCounts(s)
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

// ---------- reading ESPN plays ----------

const clockSecs = (c: string) => {
  const [m, s] = c.split(':').map(Number)
  return (m || 0) * 60 + (s || 0)
}

/** The play call ESPN describes, or null for plays that aren't calls (penalties, kickoffs, timeouts). */
export function actualCall(pl: Play): CallType | null {
  const t = pl.type.toLowerCase()
  const text = pl.text.toLowerCase()
  if (/kneel/.test(text)) return 'kneel'
  if (/spiked|spike/.test(text)) return 'spike'
  if (t.includes('punt')) return 'punt'
  if (t.includes('field goal')) return 'fg'
  if (t.includes('kickoff') || t.includes('extra point') || t.includes('two-point') || t.includes('timeout') || t.includes('penalty'))
    return null
  if (t.includes('pass') || t.includes('sack') || t.includes('interception') || /scrambles/.test(text))
    return /\bdeep\b/.test(text) ? 'passDeep' : 'passShort'
  if (t.includes('rush')) return 'run'
  return null
}

export interface GameIds {
  away: string // nflverse ids
  home: string
  awayEspn: string
  homeEspn: string
}

/** Turn an ESPN spot into a situation. Scores are before the snap. */
export function situationAt(spotAt: PlaySpot, period: number, clock: string, awayScore: number, homeScore: number, ids: GameIds) {
  const offense = spotAt.teamEspnId === ids.homeEspn ? ids.home : ids.away
  const diff = offense === ids.home ? homeScore - awayScore : awayScore - homeScore
  const secs = clockSecs(clock)
  const s: Situation = {
    down: spotAt.down,
    distance: spotAt.distance,
    yardsToEndzone: spotAt.yardsToEndzone,
    qtr: Math.min(period, 4),
    halfSecs: period === 2 || period >= 4 ? secs : secs + 900,
    gameSecs: period >= 4 ? secs : (4 - period) * 900 + secs,
    scoreDiff: diff,
  }
  return { s, offense, defense: offense === ids.home ? ids.away : ids.home }
}

export interface GradedPlay {
  play: Play
  offense: string
  s: Situation
  pred: Prediction
  actual: CallType
  correct: boolean
  critical: boolean
  why: string // why it's a critical play
}

/** Is this a play that decides drives: 3rd/4th down, red zone, or the last two minutes of a half? */
export function criticalWhy(s: Situation): string | null {
  if (s.down === 4) return '4th down'
  if (s.down === 3) return '3rd down'
  if (s.yardsToEndzone <= 20) return 'Red zone'
  if (s.halfSecs <= 120) return 'Two-minute drill'
  return null
}

/** Grade the model on every play already run in the game. */
export function gradeGame(drives: Drive[], ids: GameIds): GradedPlay[] {
  const out: GradedPlay[] = []
  let away = 0
  let home = 0
  for (const d of drives) {
    for (const pl of d.plays) {
      const actual = actualCall(pl)
      if (actual && pl.start) {
        const { s, offense } = situationAt(pl.start, pl.period, pl.clock, away, home, ids)
        const pred = predict(s, offense)
        const why = criticalWhy(s)
        out.push({ play: pl, offense, s, pred, actual, correct: pred.topGroup === groupOf(actual), critical: !!why, why: why ?? '' })
      }
      away = pl.awayScore
      home = pl.homeScore
    }
  }
  return out
}

export interface NextUp {
  s: Situation
  offense: string
  defense: string
  spotText: string
  pred: Prediction
}

/** The situation for the next snap: where the last play ended. */
export function nextSnap(drives: Drive[], game: LiveGame, ids: GameIds): NextUp | null {
  if (game.state !== 'in') return null
  const plays = drives.flatMap((d) => d.plays)
  const last = [...plays].reverse().find((p) => p.end)
  if (!last?.end) return null
  const { s, offense, defense } = situationAt(last.end, game.period, game.clock, game.away.score, game.home.score, ids)
  return { s, offense, defense, spotText: last.end.text, pred: predict(s, offense) }
}

/** Plain-English "what has to happen next" for the offense. */
export function needs(n: NextUp, homeWinProb: number | null, home: string): string[] {
  const { s, offense } = n
  const out: string[] = []
  const goal = s.distance >= s.yardsToEndzone
  out.push(
    goal ? `Goal to go: ${s.yardsToEndzone} yards for a touchdown.` : `${s.distance} yard${s.distance === 1 ? '' : 's'} for a first down.`,
  )
  if (n.pred.convRate != null) out.push(`NFL offenses convert this down and distance ${pctTxt(n.pred.convRate)} of the time.`)
  const fgYards = s.yardsToEndzone + 17
  if (s.yardsToEndzone <= 40) out.push(`In field goal range: about a ${fgYards}-yard try.`)
  else if (s.yardsToEndzone <= 50) out.push(`Fringe field goal range (${fgYards} yards); a few more yards make it a realistic kick.`)
  const late = s.qtr === 4 && s.gameSecs <= 600
  if (late) {
    const d = s.scoreDiff
    if (d < 0)
      out.push(
        -d <= 3
          ? 'Down by 3 or less: a field goal ties it.'
          : -d <= 8
            ? 'Down one score: they need a touchdown.'
            : `Down ${-d}: needs more than one score.`,
      )
    else if (d > 0) out.push('Ahead late: running the ball keeps the clock moving.')
    else out.push('Tied late: any score likely wins it.')
  }
  if (s.halfSecs <= 120 && s.scoreDiff <= 0) out.push('Two-minute drill: expect passes toward the sideline to stop the clock.')
  if (homeWinProb != null) {
    const wp = offense === home ? homeWinProb : 1 - homeWinProb
    out.push(`${offense} win probability: ${pctTxt(wp)} (ESPN).`)
  }
  return out
}
