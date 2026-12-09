// Backtest Coaches Mind: train on earlier seasons, then predict every play of a
// later season with only what was known before each snap, and compare with the
// original situation-table model.
//
//   node scripts/backtest-coaches-mind.ts [testSeason] [pbpCacheDir]
//
// pbpCacheDir (optional) holds <season>.json files of plays to skip downloading.

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { bucketPredict, groupOf, predictCall, tableShares, type CallGroup, type Prediction } from '../src/lib/callModel.ts'
import type { PlayModelData } from '../src/lib/playModel.ts'
import { buildPlayCalling, fetchPlays, type Call, type Play } from './build/playCalling.ts'
import { buildAvailability, fetchAvailabilityData } from './build/availability.ts'
import { buildRows, trainModels, type Algo, type Row } from './build/playModel.ts'

type Raw = Record<string, string>[]
const revive = (j: { snaps: [number, Raw][]; injuries: [number, Raw][] }) => ({ snaps: new Map(j.snaps), injuries: new Map(j.injuries) })

const test = Number(process.argv[2] ?? new Date().getFullYear())
const cache = process.argv[3]
const seasons = [test - 3, test - 2, test - 1, test]

const bySeason = new Map<number, Play[]>()
for (const s of seasons) {
  const f = cache && `${cache}/${s}.json`
  bySeason.set(s, f && existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : await fetchPlays(s))
}

const avData =
  cache && existsSync(`${cache}/avail.json`)
    ? revive(JSON.parse(readFileSync(`${cache}/avail.json`, 'utf8')))
    : await fetchAvailabilityData(seasons)
if (cache && !existsSync(`${cache}/avail.json`))
  writeFileSync(`${cache}/avail.json`, JSON.stringify({ snaps: [...avData.snaps], injuries: [...avData.injuries] }))
const { missing, availability } = buildAvailability(seasons, avData)
console.log('chance to play by status:', availability.pPlay)
const useAvail = process.env.NO_AVAIL ? undefined : missing

let t = Date.now()
const { rows } = buildRows(seasons, bySeason, useAvail)
console.log(`rows: ${rows.length} (${(Date.now() - t) / 1000}s)`)
// The old model: league table from the training seasons, team tendencies from the test season.
const pc = buildPlayCalling(
  seasons.filter((s) => s < test),
  bySeason,
  test,
)
for (const r of rows) r.ctx.table = tableShares(r.ctx, pc)
const train = rows.filter((r) => r.season < test)
const held = rows.filter((r) => r.season === test && r.call)
t = Date.now()
const models = trainModels(train, (process.env.ALGO as Algo) ?? 'logit')
console.log(`trained on ${train.length} rows (${(Date.now() - t) / 1000}s)`)
const model = { ...models, teams: {}, qbs: {} } as unknown as PlayModelData

const groupOfCall = (c: Call): CallGroup => (c === 'passOther' ? 'pass' : groupOf(c))
const situation = (r: Row) => ({ ...r.ctx })
type Tally = { n: number; old: number; neu: number; oldLL: number; newLL: number }
const tallies = new Map<string, Tally>()
const tally = (k: string, actual: CallGroup, o: Prediction, nw: Prediction) => {
  const x = tallies.get(k) ?? tallies.set(k, { n: 0, old: 0, neu: 0, oldLL: 0, newLL: 0 }).get(k)!
  x.n++
  if (o.topGroup === actual) x.old++
  if (nw.topGroup === actual) x.neu++
  x.oldLL -= Math.log(Math.max(1e-4, o.groups[actual]))
  x.newLL -= Math.log(Math.max(1e-4, nw.groups[actual]))
}
const misses: string[] = []
for (const r of held) {
  const actual = groupOfCall(r.call!)
  const s = situation(r)
  const o = bucketPredict(s, r.offense, pc)
  const nw = predictCall(
    s,
    r.offense,
    pc,
    model,
    { defense: '', spread: r.ctx.spread, wind: r.ctx.wind, passer: r.passer, gameOe: r.ctx.gameOe },
    r.ctx,
  )
  tally('all plays', actual, o, nw)
  tally(`${r.ctx.down === 4 ? '4th' : r.ctx.down === 3 ? '3rd' : r.ctx.down === 2 ? '2nd' : '1st'} down`, actual, o, nw)
  if (r.ctx.down >= 3 || r.ctx.yardsToEndzone <= 20 || r.ctx.halfSecs <= 120) tally('critical plays', actual, o, nw)
  if (r.ctx.down === 4 && r.ctx.qtr === 4 && Math.abs(r.ctx.scoreDiff) >= 9) tally('4th down, 4th qtr, 9+ pt game', actual, o, nw)
  if (r.ctx.down === 4 && r.ctx.yardsToEndzone <= 40 && r.ctx.distance <= 2) tally('4th & short in FG range', actual, o, nw)
  if (r.ctx.halfSecs <= 120) tally('last 2 min of a half', actual, o, nw)
  if (r.ctx.backupQb) tally('backup QB in', actual, o, nw)
  if (r.ctx.down === 4 && o.topGroup === actual && nw.topGroup !== actual && misses.length < 12)
    misses.push(
      `${r.gameId} ${r.offense} 4th&${r.ctx.distance} at ${r.ctx.yardsToEndzone} diff ${r.ctx.scoreDiff} q${r.ctx.qtr} ${r.ctx.gameSecs}s: ${actual} (new ${nw.topGroup} ${JSON.stringify(Object.fromEntries(Object.entries(nw.groups).map(([k, v]) => [k, Math.round(v * 100)])))})`,
    )
}
const weeks = [...new Set(held.map((r) => r.week))]
console.log(`\nTest: ${test} weeks ${Math.min(...weeks)}-${Math.max(...weeks)}, ${held.length} plays\n`)
console.log('situation'.padEnd(34), 'plays'.padStart(6), 'old'.padStart(7), 'new'.padStart(7), '  logloss old/new')
for (const [k, x] of tallies)
  console.log(
    k.padEnd(34),
    String(x.n).padStart(6),
    `${((100 * x.old) / x.n).toFixed(1)}%`.padStart(7),
    `${((100 * x.neu) / x.n).toFixed(1)}%`.padStart(7),
    `  ${(x.oldLL / x.n).toFixed(3)} / ${(x.newLL / x.n).toFixed(3)}`,
  )
if (misses.length) console.log('\n4th downs the old model got and the new one missed:\n' + misses.join('\n'))

// The case from the Seahawks game: up 20, 4th and 1 in range, late.
const sea = { down: 4, distance: 1, yardsToEndzone: 18, qtr: 4, halfSecs: 400, gameSecs: 400, scoreDiff: 20 }
const ctx = {
  ...sea,
  table: tableShares(sea, pc),
  spread: 3,
  wind: 5,
  off: { proe: 0, deep: 0, go: 0.15, passEpa: 0, rushEpa: 0 },
  def: { passEpa: 0, rushEpa: 0 },
  qbEpa: 0,
  backupQb: false,
  gameOe: 0,
}
const show = (p: Prediction) =>
  Object.entries(p.groups)
    .map(([k, v]) => `${k} ${Math.round(v * 100)}%`)
    .join(', ')
console.log(
  `\nUp 20, 4th & 1 at the 18, 6:40 left, aggressive offense:\n  old: ${show(bucketPredict(sea, 'SEA', pc))}\n  new: ${show(predictCall(sea, 'SEA', pc, model, { defense: '', spread: 3, wind: 5, passer: null, gameOe: 0 }, ctx))}`,
)
console.log(
  '  ' + predictCall(sea, 'SEA', pc, model, { defense: '', spread: 3, wind: 5, passer: null, gameOe: 0 }, ctx).reasons.join('\n  '),
)
