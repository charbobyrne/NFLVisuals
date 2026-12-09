// The trained part of Coaches Mind: three small logistic models fit on nflverse
// play-by-play at build time (scripts/build/playModel.ts), run here in the browser.
//
//   win prob   chance the offense wins, from score, clock, field position and the pregame line
//   4th down   go for it / punt / field goal
//   play type  pass vs run on any down, then deep vs short for passes
//
// All three read the same features, so this file is shared by the build (training)
// and the site (predicting); the two can't drift apart.

export interface TeamFactors {
  /** Pass rate over expected, as a share (0.05 = passes 5 points more than average). */
  proe: number
  /** Deep share of passes over league average. */
  deep: number
  /** Short-4th-down go rate over league average. */
  go: number
  /** EPA per pass / per run, over league average: what's working for this offense. */
  passEpa: number
  rushEpa: number
}

export interface DefFactors {
  /** EPA per pass / per run allowed, over league average (positive = weak against it). */
  passEpa: number
  rushEpa: number
}

export type AvailGroup = 'wr' | 'te' | 'rb' | 'ol' | 'db' | 'front'

/** A regular for a team's next game: usual snap share in his group, and the injury report. */
export interface AvailPlayer {
  name: string
  short: string // "C.Lamb", as in play text
  pos: string
  group: AvailGroup
  share: number // usual share of snaps (0-1) over the team's recent games
  status: 'Out' | 'Doubtful' | 'Questionable' | null
  missedLast: boolean // didn't play the team's last game
}

export interface Availability {
  /** How often regulars took a snap, by injury report status (learned from past seasons). */
  pPlay: { Out: number; Doubtful: number; Questionable: number; none: number; missedLast: number }
  teams: Record<string, { week: number; players: AvailPlayer[] }>
}

/** Chance a regular plays: 1 once he's shown up in this game's plays, else from the report. */
export function playChance(pl: AvailPlayer, pPlay: Availability['pPlay'], seen: boolean): number {
  if (seen) return 1
  if (pl.status) return pPlay[pl.status]
  return pl.missedLast ? pPlay.missedLast : pPlay.none
}

/** Share of each group's usual snaps expected to be missing (0 = everyone playing). */
export interface Missing {
  wr: number
  te: number
  rb: number
  ol: number
  db: number
  front: number
}

export interface ModelCtx {
  down: number
  distance: number
  yardsToEndzone: number
  qtr: number
  halfSecs: number
  gameSecs: number
  scoreDiff: number // offense minus defense
  /** Offense's pregame point spread, positive = offense favored (0 if unknown). */
  spread: number
  /** Wind in mph (0 indoors), null = unknown. */
  wind: number | null
  off: TeamFactors
  def: DefFactors
  /** The QB in the game: EPA per dropback over league average (shrunk). */
  qbEpa: number
  /** A backup QB is in (not this season's starter). */
  backupQb: boolean
  /** This offense's pass rate over expected so far in this game (shrunk). */
  gameOe: number
  /** What NFL offenses did in this exact situation bucket (playcalling.json): pass share of snaps, go and FG share on 4th down. */
  table?: { pass: number; go: number; fg: number }
  /** Missing share of the offense's skill groups and line, and of the defense's back seven. */
  missOff?: Missing
  missDef?: Missing
}

export interface LogitModel {
  classes: string[]
  mean: number[]
  std: number[]
  /** One weight row per class (the first class is the baseline, all zeros); last entry = bias. */
  w: number[][]
}

/** Gradient-boosted trees (scripts/build/trees.ts). Per class: trees as flat node arrays; f = -1 marks a leaf. */
export interface TreeModel {
  kind: 'trees'
  classes: string[]
  /** Starting score per boosted class (binary: one score for the second class). */
  base: number[]
  /** trees[k][i]: f = feature, t = threshold (left if x <= t), l/r = children, v = node value (leaf output; inner = what it would output). */
  trees: { f: number[]; t: number[]; l: number[]; r: number[]; v: number[] }[][]
}

export type Model = LogitModel | TreeModel
const isTrees = (m: Model): m is TreeModel => (m as TreeModel).kind === 'trees'

/** Raw scores per boosted class, and (optionally) each feature's share of them (path attribution). */
function treeScores(m: TreeModel, x: number[], contrib?: number[][]): number[] {
  return m.trees.map((list, k) => {
    let s = m.base[k]
    for (const t of list) {
      let node = 0
      while (t.f[node] >= 0) {
        const next = x[t.f[node]] <= t.t[node] ? t.l[node] : t.r[node]
        if (contrib) contrib[k][t.f[node]] += t.v[next] - t.v[node]
        node = next
      }
      s += t.v[node]
      if (contrib) contrib[k][x.length] += t.v[0] // the root's share isn't any feature's
    }
    return s
  })
}

/** Average of several models' class probabilities (an ensemble). */
export interface Blend {
  kind: 'blend'
  classes: string[]
  parts: Model[]
}

export interface PlayModelData {
  trainedOn: string // "2023–2026 wk 13"
  plays: number
  wp: LogitModel
  fourth: AnyModel // go | punt | fg
  pass: AnyModel // run | pass
  deep: AnyModel // short | deep
  /** What each decision model is: 'logit', 'trees' or 'blend'. */
  kinds?: Record<string, string>
  /** Backtest on held-out games: how often the top call was right. */
  backtest: { season: number; weeks: string; plays: number; acc: number; oldAcc: number; fourthAcc: number; oldFourthAcc: number }
  teams: Record<string, { off: TeamFactors; def: DefFactors; qb: string | null }>
  /** Regulars and their chances to play the next game. */
  availability?: Availability
  /** QBs by nflverse short name ("T.Lawrence"): EPA per dropback over average (shrunk), dropbacks. */
  qbs: Record<string, { epa: number; n: number; team: string }>
}

export const AVG_WIND = 8
const clip = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))
const sig = (x: number) => 1 / (1 + Math.exp(-x))
const logit = (p: number) => clip(Math.log((p + 0.01) / (1.01 - p)), -4, 4)

/** Seconds of game time left, as a share of the game (1 = kickoff, 0 = final whistle). */
const left = (c: ModelCtx) => clip(c.gameSecs / 3600, 0, 1)

export const WP_FEATURES = [
  'lead',
  'lead·elapsed',
  'lead·elapsed²',
  'lead/√time',
  'line·time',
  'line',
  'field',
  'field·elapsed',
  'late down',
]

export function wpFeatures(c: ModelCtx): number[] {
  const t = left(c)
  const r = 1 - t
  const d = c.scoreDiff / 7
  const field = (50 - c.yardsToEndzone) / 50
  return [
    d,
    d * r,
    d * r * r,
    clip(d / Math.sqrt(t + 0.01) / 5, -4, 4),
    (c.spread / 7) * t,
    c.spread / 7,
    field,
    field * r,
    c.down >= 3 ? 1 : 0,
  ]
}

/** Field goal make chance, roughly, from distance and wind. */
export function fgMake(yardsToEndzone: number, wind: number | null) {
  const dist = yardsToEndzone + 17
  return sig((53 - dist - Math.max(0, (wind ?? AVG_WIND) - 10) * 0.3) / 4)
}

/** Feature names, in order, so the site can explain a prediction. */
export const FEATURES = [
  'yardline',
  'fg make',
  'fg range',
  'own half',
  'backed up',
  'goal to go',
  'distance',
  'dist 1',
  'dist ≤2',
  'dist 7+',
  'lead',
  'up 9+',
  'up 17+',
  'down 9+',
  'down 4–8',
  'down 1–3',
  'time left',
  'late 4th',
  'last 3 min',
  'end of half',
  'end of half·fg range',
  'win prob',
  'win prob 90+',
  'win prob <10',
  'late·lead',
  'late·up 9+',
  'late·behind',
  'wp 90+·late',
  'team go',
  'team proe',
  'team deep',
  'team pass vs run epa',
  'opp pass vs run epa',
  'qb epa',
  'backup qb',
  'game proe',
  'wind',
  'wind·deep side',
  '1st down',
  '2nd down',
  '3rd down',
  '2nd·distance',
  '3rd·distance',
  '1st & 11+',
  '3rd & 1',
  '3rd & ≤3',
  '3rd & 7+',
  '4th·distance',
  'late·behind·passing down',
  'situation pass rate',
  'situation go rate',
  'situation fg rate',
  'late·down 17+',
  'last 3 min·down 17+',
  'last 3 min·up 9+',
  'last 3 min·down 1–8',
  'WRs missing',
  'TEs missing',
  'RBs missing',
  'OL missing',
  'their DBs missing',
  'their front missing',
]

/** The features every decision model reads. `wp` = offense's win chance. */
export function features(c: ModelCtx, wp: number): number[] {
  const y = c.yardsToEndzone
  const dist = Math.max(1, c.distance)
  const lg = Math.log(dist + 1)
  const diff = c.scoreDiff
  const late = c.qtr >= 4 && c.gameSecs <= 600 ? 1 : 0
  const halfEnd = c.qtr === 2 && c.halfSecs <= 120 ? 1 : 0
  const end3 = c.qtr >= 4 && c.gameSecs <= 180 ? 1 : 0
  const fgr = y <= 40 ? 1 : 0
  const wind = c.wind ?? AVG_WIND
  const lwp = clip(Math.log(wp / (1 - wp)), -5, 5)
  return [
    y / 100,
    fgMake(y, c.wind),
    fgr,
    y > 50 ? 1 : 0,
    y >= 80 ? 1 : 0,
    dist >= y ? 1 : 0,
    lg,
    dist <= 1 ? 1 : 0,
    dist <= 2 ? 1 : 0,
    dist >= 7 ? 1 : 0,
    clip(diff, -24, 24) / 12,
    diff >= 9 ? 1 : 0,
    diff >= 17 ? 1 : 0,
    diff <= -9 ? 1 : 0,
    diff <= -4 && diff >= -8 ? 1 : 0,
    diff <= -1 && diff >= -3 ? 1 : 0,
    left(c),
    late,
    c.qtr >= 4 && c.gameSecs <= 180 ? 1 : 0,
    halfEnd,
    halfEnd * fgr,
    lwp / 3,
    wp > 0.9 ? 1 : 0,
    wp < 0.1 ? 1 : 0,
    late * (clip(diff, -24, 24) / 12),
    late * (diff >= 9 ? 1 : 0),
    late * (diff < 0 ? 1 : 0),
    late * (wp > 0.9 ? 1 : 0),
    c.off.go,
    c.off.proe,
    c.off.deep,
    c.off.passEpa - c.off.rushEpa,
    c.def.passEpa - c.def.rushEpa,
    c.qbEpa,
    c.backupQb ? 1 : 0,
    c.gameOe,
    wind / 10,
    (Math.max(0, wind - 12) / 10) * (y > 30 ? 1 : 0),
    c.down === 1 ? 1 : 0,
    c.down === 2 ? 1 : 0,
    c.down === 3 ? 1 : 0,
    c.down === 2 ? lg : 0,
    c.down === 3 ? lg : 0,
    c.down === 1 && dist >= 11 ? 1 : 0,
    c.down === 3 && dist <= 1 ? 1 : 0,
    c.down === 3 && dist <= 3 ? 1 : 0,
    c.down === 3 && dist >= 7 ? 1 : 0,
    c.down === 4 ? lg : 0,
    late * (diff < 0 ? 1 : 0) * (c.down >= 2 ? 1 : 0),
    logit(c.table?.pass ?? 0.55),
    c.down === 4 ? logit(c.table?.go ?? 0.3) : 0,
    c.down === 4 ? logit(c.table?.fg ?? 0.3) : 0,
    late * (diff <= -17 ? 1 : 0),
    end3 * (diff <= -17 ? 1 : 0),
    end3 * (diff >= 9 ? 1 : 0),
    end3 * (diff < 0 && diff >= -8 ? 1 : 0),
    c.missOff?.wr ?? 0,
    c.missOff?.te ?? 0,
    c.missOff?.rb ?? 0,
    c.missOff?.ol ?? 0,
    c.missDef?.db ?? 0,
    c.missDef?.front ?? 0,
  ]
}

export type AnyModel = Model | Blend

/** Class probabilities from a fitted model. */
export function runModel(m: AnyModel, x: number[]): number[] {
  if ((m as Blend).kind === 'blend') {
    const parts = (m as Blend).parts.map((p) => runModel(p, x))
    return parts[0].map((_, k) => parts.reduce((a, p) => a + p[k], 0) / parts.length)
  }
  if (isTrees(m as Model)) {
    const s = treeScores(m as TreeModel, x)
    if (s.length === 1) {
      const p = 1 / (1 + Math.exp(-s[0]))
      return [1 - p, p]
    }
    const top = Math.max(...s)
    const e = s.map((v) => Math.exp(v - top))
    const sum = e.reduce((a, b) => a + b, 0)
    return e.map((v) => v / sum)
  }
  const lm = m as LogitModel
  const z = lm.w.map((row) => {
    let s = row[row.length - 1]
    for (let i = 0; i < x.length; i++) s += row[i] * ((x[i] - lm.mean[i]) / lm.std[i])
    return s
  })
  const top = Math.max(...z)
  const e = z.map((v) => Math.exp(v - top))
  const sum = e.reduce((a, b) => a + b, 0)
  return e.map((v) => v / sum)
}

/** How much each feature pushed class `k`'s score up (relative to class 0), for explanations. */
export function contributions(m: AnyModel, x: number[], k: number): number[] {
  if ((m as Blend).kind === 'blend') {
    const parts = (m as Blend).parts.map((p) => contributions(p, x, k))
    return x.map((_, i) => parts.reduce((a, p) => a + p[i], 0) / parts.length)
  }
  if (isTrees(m as Model)) {
    const t = m as TreeModel
    const c = t.trees.map(() => Array(x.length + 1).fill(0))
    treeScores(t, x, c)
    // Binary: one score for class 1. Multiclass: class k's score minus class 0's.
    if (t.trees.length === 1) return x.map((_, i) => (k === 1 ? c[0][i] : -c[0][i]))
    return x.map((_, i) => c[k][i] - c[0][i])
  }
  const lm = m as LogitModel
  return x.map((v, i) => lm.w[k][i] * ((v - lm.mean[i]) / lm.std[i]))
}

export function winProb(m: LogitModel, c: ModelCtx): number {
  return clip(runModel(m, wpFeatures(c))[1], 0.005, 0.995)
}
