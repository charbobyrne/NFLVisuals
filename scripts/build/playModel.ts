// Trains the Coaches Mind models (src/lib/playModel.ts) on nflverse play-by-play.
//
// Every play becomes a row: the situation, plus what was known before that
// snap about the two teams (rolling season-to-date pass rate over expected,
// deep-shot and 4th-down aggressiveness, how well the offense passes and runs,
// how the defense holds up against each), the QB in the game and how he's
// played, how this game has gone so far, the pregame line and the wind. Only
// games before a play's week feed its team numbers, so a backtest on a later
// season sees exactly what the site would have known.

import {
  features,
  winProb,
  wpFeatures,
  type DefFactors,
  type LogitModel,
  type ModelCtx,
  type TeamFactors,
} from '../../src/lib/playModel.ts'
import { bucketPredict, groupOf, predictCall, tableShares } from '../../src/lib/callModel.ts'
import type { PlayCallingData } from '../../src/lib/playCallingTypes.ts'
import type { PlayModelData } from '../../src/lib/playModel.ts'
import { callOf, type Call, type Play } from './playCalling.ts'
import { fitTrees } from './trees.ts'

export interface Row {
  season: number
  week: number
  gameId: string
  offense: string
  ctx: ModelCtx
  passer: string | null
  call: Call | null
  win: number | null // did the offense win (null = tie)
}

const num = (s: string) => (s === '' ? NaN : Number(s))
const isPassCall = (c: Call | null) => c === 'passShort' || c === 'passDeep' || c === 'passOther'

interface Acc {
  oe: number
  oeN: number
  deep: number
  passN: number
  go: number
  fourthN: number
  pEpa: number
  pN: number
  rEpa: number
  rN: number
}
const acc = (): Acc => ({ oe: 0, oeN: 0, deep: 0, passN: 0, go: 0, fourthN: 0, pEpa: 0, pN: 0, rEpa: 0, rN: 0 })
const scaled = (a: Acc, k: number): Acc => Object.fromEntries(Object.entries(a).map(([key, v]) => [key, v * k])) as unknown as Acc

interface League {
  deep: number
  go: number
  pEpa: number
  rEpa: number
  qbEpa: number
}

const shortFourth = (p: Play) => p.down === '4' && num(p.ydstogo) <= 3 && num(p.yardline_100) <= 60

function leagueOf(plays: Play[]): League {
  let deep = 0,
    charted = 0,
    go = 0,
    fourth = 0,
    pE = 0,
    pN = 0,
    rE = 0,
    rN = 0,
    qE = 0,
    qN = 0
  for (const p of plays) {
    const c = callOf(p)
    if (!c) continue
    const epa = num(p.epa)
    if (c === 'passShort' || c === 'passDeep') {
      charted++
      if (c === 'passDeep') deep++
    }
    if (shortFourth(p) && c !== 'kneel' && c !== 'spike') {
      fourth++
      if (c === 'run' || isPassCall(c)) go++
    }
    if (!Number.isNaN(epa)) {
      if (isPassCall(c)) {
        pE += epa
        pN++
      } else if (c === 'run') {
        rE += epa
        rN++
      }
      if (p.qb_dropback === '1') {
        qE += epa
        qN++
      }
    }
  }
  return { deep: deep / (charted || 1), go: go / (fourth || 1), pEpa: pE / (pN || 1), rEpa: rE / (rN || 1), qbEpa: qE / (qN || 1) }
}

function offFactors(a: Acc | undefined, lg: League): TeamFactors {
  if (!a) return { proe: 0, deep: 0, go: 0, passEpa: 0, rushEpa: 0 }
  return {
    proe: a.oe / 100 / (a.oeN + 200),
    deep: (a.deep - lg.deep * a.passN) / (a.passN + 150),
    go: (a.go - lg.go * a.fourthN) / (a.fourthN + 12),
    passEpa: (a.pEpa - lg.pEpa * a.pN) / (a.pN + 150),
    rushEpa: (a.rEpa - lg.rEpa * a.rN) / (a.rN + 150),
  }
}
function defFactors(a: Acc | undefined, lg: League): DefFactors {
  if (!a) return { passEpa: 0, rushEpa: 0 }
  return { passEpa: (a.pEpa - lg.pEpa * a.pN) / (a.pN + 150), rushEpa: (a.rEpa - lg.rEpa * a.rN) / (a.rN + 150) }
}

export interface Rolling {
  rows: Row[]
  /** State after the last play: for the site's team table. */
  final: {
    off: Map<string, TeamFactors>
    def: Map<string, DefFactors>
    qb: Map<string, { epa: number; n: number; team: string }>
    starter: Map<string, string | null>
  }
}

/** Walk the seasons in order, building one row per snap with only what was known before it. */
export function buildRows(
  seasons: number[],
  bySeason: Map<number, Play[]>,
  /** season|week|team -> missing share by group, from snap counts. */
  missing?: Map<string, Missing>,
): Rolling {
  const rows: Row[] = []
  let off = new Map<string, Acc>()
  let def = new Map<string, Acc>()
  const qb = new Map<string, { e: number; n: number; team: string }>()
  let lg: League = { deep: 0.18, go: 0.5, pEpa: 0, rEpa: -0.05, qbEpa: 0 }
  let dropbacks = new Map<string, Map<string, number>>() // team -> passer -> dropbacks in this week's game

  const qbVal = (name: string | null) => {
    const q = name ? qb.get(name) : undefined
    return q ? (q.e - lg.qbEpa * q.n) / (q.n + 120) : 0
  }
  // The starter: whoever took most of the team's dropbacks in its last game, so a
  // backup who has taken over counts as the starter and one coming in mid-game doesn't.
  const lastGameQb = new Map<string, string>()
  const starterOf = (team: string) => lastGameQb.get(team) ?? null

  for (const season of seasons) {
    const plays = (bySeason.get(season) ?? []).filter((p) => p.posteam && p.down && (p.season_type === 'REG' || p.season_type === 'POST'))
    lg = leagueOf(plays)
    // Carry a little of last season in, as a prior.
    off = new Map([...off].map(([t, a]) => [t, scaled(a, 0.3)]))
    def = new Map([...def].map(([t, a]) => [t, scaled(a, 0.3)]))
    for (const q of qb.values()) {
      q.e *= 0.5
      q.n *= 0.5
    }
    dropbacks = new Map()

    const weeks = [...new Set(plays.map((p) => Number(p.week)))].sort((a, b) => a - b)
    for (const week of weeks) {
      const offSnap = new Map([...off].map(([t, a]) => [t, offFactors(a, lg)]))
      const defSnap = new Map([...def].map(([t, a]) => [t, defFactors(a, lg)]))
      const starters = new Map<string, string | null>()
      const wk = plays.filter((p) => Number(p.week) === week)
      // In-game state, per game and offense.
      const last = new Map<string, string | null>()
      const oe = new Map<string, { s: number; n: number }>()
      for (const p of wk) {
        const key = `${p.game_id}|${p.posteam}`
        if (!starters.has(p.posteam)) starters.set(p.posteam, starterOf(p.posteam))
        if (!last.has(key)) last.set(key, starters.get(p.posteam)!)
        const call = callOf(p)
        const home = p.posteam === p.home_team
        const result = num(p.result)
        const spread = num(p.spread_line)
        const roofed = p.roof === 'dome' || p.roof === 'closed'
        const wind = roofed ? 0 : p.wind !== '' ? num(p.wind) : null
        const passer = last.get(key) ?? null
        const starter = starters.get(p.posteam) ?? null
        const g = oe.get(key) ?? { s: 0, n: 0 }
        const qbN = starter ? (qb.get(starter)?.n ?? 0) : 0
        const ctx: ModelCtx = {
          down: Number(p.down),
          distance: num(p.ydstogo),
          yardsToEndzone: num(p.yardline_100),
          qtr: Math.min(4, Number(p.qtr)),
          halfSecs: num(p.half_seconds_remaining),
          gameSecs: num(p.game_seconds_remaining),
          scoreDiff: num(p.score_differential),
          spread: Number.isNaN(spread) ? 0 : home ? spread : -spread,
          wind,
          off: offSnap.get(p.posteam) ?? offFactors(undefined, lg),
          def: defSnap.get(p.defteam) ?? defFactors(undefined, lg),
          qbEpa: qbVal(passer),
          backupQb: !!(passer && starter && passer !== starter && qbN >= 100),
          gameOe: g.s / (g.n + 12),
          missOff: missing?.get(`${season}|${week}|${p.posteam}`),
          missDef: missing?.get(`${season}|${week}|${p.defteam}`),
        }
        if (Number(p.qtr) <= 4 && [ctx.distance, ctx.yardsToEndzone, ctx.gameSecs, ctx.scoreDiff].every((v) => !Number.isNaN(v)))
          rows.push({
            season,
            week,
            gameId: p.game_id,
            offense: p.posteam,
            ctx,
            passer,
            call,
            win: Number.isNaN(result) || result === 0 ? null : (home ? result > 0 : result < 0) ? 1 : 0,
          })

        // After the snap: update this game's state.
        if (p.passer_player_name) last.set(key, p.passer_player_name)
        const xp = num(p.xpass)
        if ((call === 'run' || isPassCall(call)) && !Number.isNaN(xp)) oe.set(key, { s: g.s + (isPassCall(call) ? 1 : 0) - xp, n: g.n + 1 })
      }
      // After the week: fold its plays into the season-to-date numbers.
      for (const p of wk) {
        const call = callOf(p)
        if (!call) continue
        const o = off.get(p.posteam) ?? off.set(p.posteam, acc()).get(p.posteam)!
        const d = def.get(p.defteam) ?? def.set(p.defteam, acc()).get(p.defteam)!
        const epa = num(p.epa)
        const oeV = num(p.pass_oe)
        if (!Number.isNaN(oeV) && (call === 'run' || isPassCall(call))) {
          o.oe += oeV
          o.oeN++
        }
        if (call === 'passShort' || call === 'passDeep') {
          o.passN++
          if (call === 'passDeep') o.deep++
        }
        if (shortFourth(p) && call !== 'kneel' && call !== 'spike') {
          o.fourthN++
          if (call === 'run' || isPassCall(call)) o.go++
        }
        if (!Number.isNaN(epa)) {
          if (isPassCall(call)) {
            o.pEpa += epa
            o.pN++
            d.pEpa += epa
            d.pN++
          } else if (call === 'run') {
            o.rEpa += epa
            o.rN++
            d.rEpa += epa
            d.rN++
          }
          if (p.qb_dropback === '1' && p.passer_player_name) {
            const q =
              qb.get(p.passer_player_name) ?? qb.set(p.passer_player_name, { e: 0, n: 0, team: p.posteam }).get(p.passer_player_name)!
            q.e += epa
            q.n++
            q.team = p.posteam
          }
        }
        if (p.qb_dropback === '1' && p.passer_player_name) {
          const m = dropbacks.get(p.posteam) ?? dropbacks.set(p.posteam, new Map()).get(p.posteam)!
          m.set(p.passer_player_name, (m.get(p.passer_player_name) ?? 0) + 1)
        }
      }
      for (const [team, m] of dropbacks) {
        const top = [...m.entries()].sort((a, b) => b[1] - a[1])[0]
        if (top) lastGameQb.set(team, top[0])
      }
      dropbacks = new Map()
    }
  }
  const teams = [...off.keys()]
  return {
    rows,
    final: {
      off: new Map(teams.map((t) => [t, offFactors(off.get(t), lg)])),
      def: new Map(teams.map((t) => [t, defFactors(def.get(t), lg)])),
      qb: new Map([...qb].map(([name, q]) => [name, { epa: Math.round(qbVal(name) * 1000) / 1000, n: Math.round(q.n), team: q.team }])),
      starter: new Map(teams.map((t) => [t, starterOf(t)])),
    },
  }
}

// ---------- fitting ----------

/** Softmax regression (class 0 = baseline), mini-batch Adam with L2. */
export function fit(X: number[][], y: number[], classes: string[], opts: { l2?: number; epochs?: number; seed?: number } = {}): LogitModel {
  const n = X.length
  const F = X[0].length
  const K = classes.length
  const mean = Array(F).fill(0)
  const std = Array(F).fill(0)
  for (const x of X) for (let i = 0; i < F; i++) mean[i] += x[i] / n
  for (const x of X) for (let i = 0; i < F; i++) std[i] += (x[i] - mean[i]) ** 2 / n
  for (let i = 0; i < F; i++) std[i] = Math.sqrt(std[i]) || 1
  const Z = X.map((x) => x.map((v, i) => (v - mean[i]) / std[i]))
  const W = Array.from({ length: K }, () => Array(F + 1).fill(0))
  const m1 = W.map((r) => r.map(() => 0))
  const m2 = W.map((r) => r.map(() => 0))
  const l2 = opts.l2 ?? 1e-4
  const epochs = opts.epochs ?? 6
  const batch = 512
  let t = 0
  let seed = opts.seed ?? 7
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
  const order = Array.from({ length: n }, (_, i) => i)
  for (let e = 0; e < epochs; e++) {
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1))
      ;[order[i], order[j]] = [order[j], order[i]]
    }
    const lr = 0.02 / (1 + e)
    for (let b = 0; b < n; b += batch) {
      const G = W.map((r) => r.map(() => 0))
      const end = Math.min(n, b + batch)
      for (let q = b; q < end; q++) {
        const z = Z[order[q]]
        const s = W.map((row) => {
          let v = row[F]
          for (let i = 0; i < F; i++) v += row[i] * z[i]
          return v
        })
        const top = Math.max(...s)
        const ex = s.map((v) => Math.exp(v - top))
        const sum = ex.reduce((a, c) => a + c, 0)
        for (let k = 1; k < K; k++) {
          const g = ex[k] / sum - (y[order[q]] === k ? 1 : 0)
          const row = G[k]
          for (let i = 0; i < F; i++) row[i] += g * z[i]
          row[F] += g
        }
      }
      const cnt = end - b
      t++
      for (let k = 1; k < K; k++)
        for (let i = 0; i <= F; i++) {
          const g = G[k][i] / cnt + (i < F ? l2 * W[k][i] : 0)
          m1[k][i] = 0.9 * m1[k][i] + 0.1 * g
          m2[k][i] = 0.999 * m2[k][i] + 0.001 * g * g
          const mh = m1[k][i] / (1 - 0.9 ** t)
          const vh = m2[k][i] / (1 - 0.999 ** t)
          W[k][i] -= (lr * mh) / (Math.sqrt(vh) + 1e-8)
        }
    }
  }
  const r4 = (v: number) => Math.round(v * 10000) / 10000
  return { classes, mean: mean.map(r4), std: std.map(r4), w: W.map((r) => r.map(r4)) }
}

/** Fit all four models on these rows. */
export type Algo = 'logit' | 'trees' | 'blend'

/** Fit with one algorithm: logistic regression, boosted trees, or the average of both. */
function fitWith(
  algo: Algo,
  X: number[][],
  y: number[],
  classes: string[],
  logit: Parameters<typeof fit>[3],
  trees: Parameters<typeof fitTrees>[3],
): AnyModel {
  if (algo === 'logit') return fit(X, y, classes, logit)
  if (algo === 'trees') return fitTrees(X, y, classes, trees)
  return { kind: 'blend', classes, parts: [fit(X, y, classes, logit), fitTrees(X, y, classes, trees)] }
}

/** Fit the win-probability model and the three decision models on these rows. */
export function trainModels(rows: Row[], algo: Algo = 'logit') {
  const wpRows = rows.filter((r) => r.win != null)
  const wp = fit(
    wpRows.map((r) => wpFeatures(r.ctx)),
    wpRows.map((r) => r.win!),
    ['lose', 'win'],
    { epochs: 4 },
  )
  // The decision models read the win chance from the model just fit.
  const cache = new Map<Row, number[]>()
  const feat = (r: Row) => cache.get(r) ?? cache.set(r, features(r.ctx, winProb(wp, r.ctx))).get(r)!
  const fourthRows = rows.filter((r) => r.ctx.down === 4 && r.call && r.call !== 'kneel' && r.call !== 'spike')
  const fourth = fitWith(
    algo,
    fourthRows.map(feat),
    fourthRows.map((r) => (r.call === 'punt' ? 1 : r.call === 'fg' ? 2 : 0)),
    ['go', 'punt', 'fg'],
    { epochs: 12, l2: 3e-4 },
    { rounds: 120, depth: 3, lr: 0.08, minHess: 5 },
  )
  const snapRows = rows.filter((r) => r.call === 'run' || isPassCall(r.call))
  const pass = fitWith(
    algo,
    snapRows.map(feat),
    snapRows.map((r) => (isPassCall(r.call) ? 1 : 0)),
    ['run', 'pass'],
    {},
    { rounds: 160, depth: 4 },
  )
  const deepRows = rows.filter((r) => r.call === 'passShort' || r.call === 'passDeep')
  const deep = fitWith(
    algo,
    deepRows.map(feat),
    deepRows.map((r) => (r.call === 'passDeep' ? 1 : 0)),
    ['short', 'deep'],
    {},
    { rounds: 100, depth: 3 },
  )
  return { wp, fourth, pass, deep }
}

const groupOfCall = (c: Call) => (c === 'passOther' ? 'pass' : groupOf(c))

/** Accuracy of the old table model and the trained models on one season's plays. */
export function scoreRows(held: Row[], pc: PlayCallingData, models: ReturnType<typeof trainModels>) {
  const model = { ...models, teams: {}, qbs: {} } as unknown as PlayModelData
  let n = 0,
    old = 0,
    neu = 0,
    f = 0,
    fOld = 0,
    fNew = 0
  for (const r of held) {
    if (!r.call) continue
    const actual = groupOfCall(r.call)
    const o = bucketPredict(r.ctx, r.offense, pc).topGroup === actual
    const ex = { defense: '', spread: r.ctx.spread, wind: r.ctx.wind, passer: r.passer, gameOe: r.ctx.gameOe }
    const w = predictCall(r.ctx, r.offense, pc, model, ex, r.ctx).topGroup === actual
    n++
    if (o) old++
    if (w) neu++
    if (r.ctx.down === 4) {
      f++
      if (o) fOld++
      if (w) fNew++
    }
  }
  const r3 = (x: number) => Math.round(x * 1000) / 1000
  return { plays: n, acc: r3(neu / n), oldAcc: r3(old / n), fourthAcc: r3(fNew / f), oldFourthAcc: r3(fOld / f) }
}

/**
 * The site's model: backtest on the latest season with enough plays (trained only on
 * the seasons before it), then train on everything for the live predictions.
 */
export function buildPlayModel(
  seasons: number[],
  bySeason: Map<number, Play[]>,
  pc: PlayCallingData,
  current: number,
  avail?: { missing: Map<string, Missing>; availability: Availability },
  algo: Algo = 'trees',
): PlayModelData {
  const { rows, final } = buildRows(seasons, bySeason, avail?.missing)
  for (const r of rows) r.ctx.table = tableShares(r.ctx, pc)
  const regPlays = (s: number) => rows.filter((r) => r.season === s).length
  const test = regPlays(current) >= 3000 ? current : current - 1
  const held = rows.filter((r) => r.season === test)
  const weeks = held.map((r) => r.week)
  const bt = scoreRows(
    held,
    pc,
    trainModels(
      rows.filter((r) => r.season < test),
      algo,
    ),
  )
  const models = trainModels(rows, algo)
  const last = rows.at(-1)!
  const teams: PlayModelData['teams'] = {}
  for (const [t, off] of final.off) teams[t] = { off: round(off), def: round(final.def.get(t)!), qb: final.starter.get(t) ?? null }
  const qbs: PlayModelData['qbs'] = {}
  for (const [name, q] of final.qb) if (q.n >= 20) qbs[name] = q
  return {
    trainedOn: `${seasons[0]}–${last.season} week ${last.week}`,
    plays: rows.length,
    ...models,
    kinds: { fourth: algo, pass: algo, deep: algo },
    backtest: { season: test, weeks: `${Math.min(...weeks)}–${Math.max(...weeks)}`, ...bt },
    teams,
    qbs,
    availability: avail?.availability,
  }
}

const round = <T extends object>(o: T): T =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round((v as number) * 10000) / 10000])) as T
