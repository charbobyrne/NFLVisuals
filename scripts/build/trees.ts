// Gradient-boosted decision trees (histogram method, like LightGBM/XGBoost, in
// plain TypeScript so the data build needs nothing extra). Binary models boost one
// score; multiclass models boost one score per class with a softmax. The site runs
// the fitted trees with runTrees() in src/lib/playModel.ts.

import type { TreeModel } from '../../src/lib/playModel.ts'

interface Opts {
  rounds?: number
  depth?: number
  lr?: number
  lambda?: number
  minHess?: number
  rowFrac?: number
  colFrac?: number
  bins?: number
  seed?: number
}

export function fitTrees(X: number[][], y: number[], classes: string[], o: Opts = {}): TreeModel {
  const rounds = o.rounds ?? 150
  const depth = o.depth ?? 4
  const lr = o.lr ?? 0.1
  const lambda = o.lambda ?? 1
  const minHess = o.minHess ?? 15
  const rowFrac = o.rowFrac ?? 0.5
  const colFrac = o.colFrac ?? 0.8
  const B = o.bins ?? 32
  const n = X.length
  const F = X[0].length
  const K = classes.length === 2 ? 1 : classes.length
  let seed = o.seed ?? 11
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646

  // Bin every feature at quantiles of a sample.
  const cuts: number[][] = []
  const bins: Uint8Array[] = []
  for (let f = 0; f < F; f++) {
    const sample: number[] = []
    for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 20000))) sample.push(X[i][f])
    sample.sort((a, b) => a - b)
    const c: number[] = []
    for (let b = 1; b < B; b++) {
      const v = sample[Math.floor((b / B) * sample.length)]
      if (c.length === 0 || v > c[c.length - 1]) c.push(v)
    }
    cuts.push(c)
    const col = new Uint8Array(n)
    for (let i = 0; i < n; i++) {
      const v = X[i][f]
      let lo = 0
      let hi = c.length
      while (lo < hi) {
        const mid = (lo + hi) >> 1
        if (v <= c[mid]) hi = mid
        else lo = mid + 1
      }
      col[i] = lo // bin b means c[b-1] < v <= c[b]
    }
    bins.push(col)
  }

  // Starting scores: class log-odds.
  const counts = Array(classes.length).fill(0)
  for (const v of y) counts[v]++
  const prior = counts.map((c) => (c + 1) / (n + classes.length))
  const base = K === 1 ? [Math.log(prior[1] / prior[0])] : prior.map((p) => Math.log(p))
  const score = Array.from({ length: K }, (_, k) => new Float64Array(n).fill(base[k]))
  const trees: TreeModel['trees'] = Array.from({ length: K }, () => [])
  const g = new Float64Array(n)
  const h = new Float64Array(n)
  const HG = new Float64Array(F * B)
  const HH = new Float64Array(F * B)

  for (let round = 0; round < rounds; round++) {
    // Softmax (or sigmoid) probabilities for this round.
    const prob = Array.from({ length: K }, () => new Float64Array(n))
    for (let i = 0; i < n; i++) {
      if (K === 1) prob[0][i] = 1 / (1 + Math.exp(-score[0][i]))
      else {
        let m = -Infinity
        for (let k = 0; k < K; k++) m = Math.max(m, score[k][i])
        let s = 0
        for (let k = 0; k < K; k++) s += prob[k][i] = Math.exp(score[k][i] - m)
        for (let k = 0; k < K; k++) prob[k][i] /= s
      }
    }
    const rows: number[] = []
    for (let i = 0; i < n; i++) if (rand() < rowFrac) rows.push(i)
    const cols: number[] = []
    for (let f = 0; f < F; f++) if (rand() < colFrac) cols.push(f)

    for (let k = 0; k < K; k++) {
      for (let i = 0; i < n; i++) {
        const p = prob[k][i]
        const target = K === 1 ? y[i] : y[i] === k ? 1 : 0
        g[i] = p - target
        h[i] = Math.max(1e-6, p * (1 - p))
      }
      const tree = { f: [] as number[], t: [] as number[], l: [] as number[], r: [] as number[], v: [] as number[] }
      const leafOf = (idx: number[]) => {
        let G = 0
        let H = 0
        for (const i of idx) {
          G += g[i]
          H += h[i]
        }
        return { G, H, value: (-G / (H + lambda)) * lr }
      }
      const grow = (idx: number[], d: number): number => {
        const { G, H, value } = leafOf(idx)
        const node = tree.f.length
        tree.f.push(-1)
        tree.t.push(0)
        tree.l.push(-1)
        tree.r.push(-1)
        tree.v.push(value)
        if (d >= depth || H < 2 * minHess) return node
        HG.fill(0)
        HH.fill(0)
        for (const f of cols) {
          const col = bins[f]
          const off = f * B
          for (const i of idx) {
            HG[off + col[i]] += g[i]
            HH[off + col[i]] += h[i]
          }
        }
        const parent = (G * G) / (H + lambda)
        let best = 0
        let bf = -1
        let bb = -1
        for (const f of cols) {
          let gl = 0
          let hl = 0
          const off = f * B
          for (let b = 0; b < cuts[f].length; b++) {
            gl += HG[off + b]
            hl += HH[off + b]
            const hr = H - hl
            if (hl < minHess || hr < minHess) continue
            const gr = G - gl
            const gain = (gl * gl) / (hl + lambda) + (gr * gr) / (hr + lambda) - parent
            if (gain > best) {
              best = gain
              bf = f
              bb = b
            }
          }
        }
        if (bf < 0) return node
        const L: number[] = []
        const R: number[] = []
        const col = bins[bf]
        for (const i of idx) (col[i] <= bb ? L : R).push(i)
        tree.f[node] = bf
        tree.t[node] = cuts[bf][bb]
        tree.l[node] = grow(L, d + 1)
        tree.r[node] = grow(R, d + 1)
        return node
      }
      grow(rows, 0)
      // Update every row's score with the new tree.
      for (let i = 0; i < n; i++) {
        let node = 0
        while (tree.f[node] >= 0) node = X[i][tree.f[node]] <= tree.t[node] ? tree.l[node] : tree.r[node]
        score[k][i] += tree.v[node]
      }
      const r4 = (x: number) => Math.round(x * 10000) / 10000
      trees[k].push({ f: tree.f, t: tree.t.map(r4), l: tree.l, r: tree.r, v: tree.v.map(r4) })
    }
  }
  return { kind: 'trees', classes, base, trees }
}
