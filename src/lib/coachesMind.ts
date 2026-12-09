// Coaches Mind: predicts the next play call from the situation, what NFL
// offenses call in that situation (nflverse play-by-play), this offense's own
// calling pattern, and models trained on recent seasons (playModel.ts). Also
// scores those predictions against every play already run in the game.

import playCallingJson from '../data/generated/playcalling.json'
import { useEffect, useState } from 'react'
import { groupOf, predictCall, type CallExtras, type CallType, type Prediction } from './callModel'
import type { Drive, LiveGame, Play, PlaySpot } from './espnLive'
import { playChance, type Missing, type PlayModelData } from './playModel'
import type { PlayCallingData, Situation } from './playCallingTypes'

export const PLAY_CALLING = playCallingJson as unknown as PlayCallingData

// The trained models are a few hundred KB, so they load on their own when Coaches
// Mind is first used; until then predictions come from the situation table.
let loadedModel: PlayModelData | null = null
let loading: Promise<PlayModelData> | null = null
function loadPlayModel() {
  loading ??= import('../data/generated/playmodel.json').then((m) => (loadedModel = m.default as unknown as PlayModelData))
  return loading
}
export function usePlayModel(): PlayModelData | null {
  const [m, setM] = useState(loadedModel)
  useEffect(() => {
    if (!m) void loadPlayModel().then(setM)
  }, [m])
  return m
}
export { CALL_LABEL, GROUP_LABEL, groupOf, type CallGroup, type CallType, type Prediction } from './callModel'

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
  /** nflverse pregame spread, positive = home favored (0 if unknown). */
  spread?: number
  /** Wind in mph at kickoff (0 indoors), null if unknown. */
  wind?: number | null
  /** nflverse week of the game (for the injury report). */
  week?: number
  /** All play text so far, to tell who has shown up in the game. */
  seen?: string
}

/** Each regular's chance to play this game, if the availability data covers it. */
export function teamAvailability(model: PlayModelData | null, team: string, ids: GameIds) {
  const av = model?.availability
  const t = av?.teams[team]
  if (!av || !t || ids.week == null || t.week !== ids.week) return null
  return t.players.map((pl) => {
    // "C.Lamb" anywhere in the play text (not "C.Lambert").
    const at = ids.seen ? ids.seen.indexOf(pl.short) : -1
    const seen = at >= 0 && !/[A-Za-z]/.test(ids.seen![at + pl.short.length] ?? '')
    return { ...pl, seen, p: playChance(pl, av.pPlay, seen) }
  })
}

function missingFor(model: PlayModelData | null, team: string, ids: GameIds): Missing | undefined {
  const list = teamAvailability(model, team, ids)
  if (!list) return undefined
  const out: Missing = { wr: 0, te: 0, rb: 0, ol: 0, db: 0, front: 0 }
  const tot: Missing = { wr: 0, te: 0, rb: 0, ol: 0, db: 0, front: 0 }
  for (const pl of list) {
    out[pl.group] += pl.share * (1 - pl.p)
    tot[pl.group] += pl.share
  }
  for (const g of Object.keys(out) as (keyof Missing)[]) out[g] = tot[g] ? out[g] / tot[g] : 0
  return out
}

const pctTxt = (x: number) => `${Math.round(x * 100)}%`

/** The QB on a play, in nflverse's short form ("J.Hurts"), from ESPN's play text. */
export function passerOf(text: string): string | null {
  const m = text.match(/\b([A-Z]\.\s?[A-Z][A-Za-z'-]+)\s+(?:pass|sacked|scrambles|spiked|kneels)/)
  return m ? m[1].replace(/\.\s+/, '.') : null
}

/** What the models know about the game so far, per offense. */
export interface GameState {
  passer: Map<string, string>
  oe: Map<string, { s: number; n: number }>
}

function extrasFor(offense: string, ids: GameIds, st: GameState, model: PlayModelData | null): CallExtras {
  const g = st.oe.get(offense) ?? { s: 0, n: 0 }
  const homeOff = offense === ids.home
  return {
    defense: homeOff ? ids.away : ids.home,
    spread: (homeOff ? 1 : -1) * (ids.spread ?? 0),
    wind: ids.wind ?? null,
    passer: st.passer.get(offense) ?? null,
    gameOe: g.s / (g.n + 12),
    missOff: missingFor(model, offense, ids),
    missDef: missingFor(model, homeOff ? ids.away : ids.home, ids),
  }
}

const predict = (s: Situation, offense: string, ids: GameIds, st: GameState, model: PlayModelData | null) =>
  predictCall(s, offense, PLAY_CALLING, model, extrasFor(offense, ids, st, model))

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
export function gradeGame(drives: Drive[], ids: GameIds, model: PlayModelData | null): { graded: GradedPlay[]; state: GameState } {
  const out: GradedPlay[] = []
  const state: GameState = { passer: new Map(), oe: new Map() }
  let away = 0
  let home = 0
  for (const d of drives) {
    for (const pl of d.plays) {
      const actual = actualCall(pl)
      if (actual && pl.start) {
        const { s, offense } = situationAt(pl.start, pl.period, pl.clock, away, home, ids)
        const pred = predict(s, offense, ids, state, model)
        const why = criticalWhy(s)
        out.push({ play: pl, offense, s, pred, actual, correct: pred.topGroup === groupOf(actual), critical: !!why, why: why ?? '' })
        // This game so far: who's at QB, and how pass-heavy vs what the model expected.
        const qb = passerOf(pl.text)
        if (qb) state.passer.set(offense, qb)
        const g = groupOf(actual)
        if (g === 'run' || g === 'pass') {
          const exp = pred.groups.pass / (pred.groups.pass + pred.groups.run || 1)
          const o = state.oe.get(offense) ?? { s: 0, n: 0 }
          state.oe.set(offense, { s: o.s + (g === 'pass' ? 1 : 0) - exp, n: o.n + 1 })
        }
      }
      away = pl.awayScore
      home = pl.homeScore
    }
  }
  return { graded: out, state }
}

export interface NextUp {
  s: Situation
  offense: string
  defense: string
  spotText: string
  pred: Prediction
}

/** The situation for the next snap: where the last play ended. */
export function nextSnap(drives: Drive[], game: LiveGame, ids: GameIds, state: GameState, model: PlayModelData | null): NextUp | null {
  if (game.state !== 'in') return null
  const plays = drives.flatMap((d) => d.plays)
  const last = [...plays].reverse().find((p) => p.end)
  if (!last?.end) return null
  const { s, offense, defense } = situationAt(last.end, game.period, game.clock, game.away.score, game.home.score, ids)
  return { s, offense, defense, spotText: last.end.text, pred: predict(s, offense, ids, state, model) }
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
