// Shared by the data build (scripts/build/playCalling.ts) and Coaches Mind.

/** How often each call was made in one situation bucket. `conv` = plays that gained a first down. */
export interface CallCounts {
  n: number
  run: number
  passShort: number
  passDeep: number
  passOther: number // sacks, throwaways, scrambles: dropbacks without a charted depth
  punt: number
  fg: number
  kneel: number
  spike: number
  conv: number
}

export interface Dir {
  left: number
  middle: number
  right: number
}

export interface TeamTendency {
  coach: string
  plays: number
  proe: number // pass rate over expected (0.05 = passes 5 points more than an average team would)
  proeByDown: number[] // downs 1-4
  earlyPassRate: number // 1st and 2nd down
  redZonePassRate: number
  deepRate: number // deep share of charted passes
  runDir: Dir
  passDir: Dir
  fourthGoRate: number | null // 4th & 3 or less, at the opponent's 40 or closer
  fourthAttempts: number
  shotgun: number
  noHuddle: number
  rushers: { name: string; share: number }[] // last 6 weeks
  targets: { name: string; share: number }[]
}

export interface PlayCallingData {
  seasons: [number, number] // league table seasons
  teamSeason: number
  throughWeek: number
  leagueDeepRate: number
  leagueShortFourthGoRate: number
  league: Record<string, CallCounts> // bucketKey -> counts
  teams: Record<string, TeamTendency>
}

export interface Situation {
  down: number
  distance: number
  yardsToEndzone: number
  qtr: number
  halfSecs: number // seconds left in the half
  gameSecs: number // seconds left in the game
  scoreDiff: number // offense minus defense
}

export const distBucket = (d: number) => (d <= 1 ? '1' : d <= 3 ? '2-3' : d <= 6 ? '4-6' : d <= 10 ? '7-10' : '11+')
export const zoneOf = (y: number) => (y >= 90 ? 'backed' : y >= 50 ? 'own' : y >= 21 ? 'opp' : y >= 11 ? 'rz' : 'goal')

/** Game state that changes what coaches call: hurry-up when behind late, protecting a lead late. */
export function stateOf(s: Situation) {
  const late = s.qtr === 4 && s.gameSecs <= 300
  if ((s.halfSecs <= 120 && s.scoreDiff <= 0) || (late && s.scoreDiff < 0)) return 'hurry'
  if (late && s.scoreDiff > 0) return 'protect'
  return 'normal'
}

/** Level 0 = full detail; 1 = any game state; 2 = down and distance only. */
export function bucketKey(s: Situation, level: 0 | 1 | 2) {
  const d = `${Math.min(4, Math.max(1, s.down))}|${distBucket(s.distance)}`
  if (level === 2) return `${d}|*|*`
  if (level === 1) return `${d}|${zoneOf(s.yardsToEndzone)}|*`
  return `${d}|${zoneOf(s.yardsToEndzone)}|${stateOf(s)}`
}
