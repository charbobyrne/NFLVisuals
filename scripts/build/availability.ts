// Who's likely to play: each team's regulars (from nflverse snap counts), how
// much of their position group's snaps they usually take, and their chance of
// playing the next game given the injury report.
//
// Chances come from history: how often a regular listed Questionable (or
// Doubtful, or not listed after missing the last game) actually took a snap.
// The same snap counts give, for every past game, how much of each group was
// missing, which is what the play model trains on.

import { NFLVERSE_RELEASES, fetchText, parseCsv } from '../../src/lib/nflverse.ts'
import type { Availability, AvailGroup, AvailPlayer } from '../../src/lib/playModel.ts'

type R = Record<string, string>

export const GROUPS: Record<string, AvailGroup> = {
  WR: 'wr',
  TE: 'te',
  RB: 'rb',
  HB: 'rb',
  FB: 'rb',
  T: 'ol',
  G: 'ol',
  C: 'ol',
  OL: 'ol',
  CB: 'db',
  S: 'db',
  FS: 'db',
  SS: 'db',
  DB: 'db',
  DE: 'front',
  DT: 'front',
  NT: 'front',
  DL: 'front',
  LB: 'front',
  OLB: 'front',
  ILB: 'front',
  MLB: 'front',
}
const OFFENSE = new Set<AvailGroup>(['wr', 'te', 'rb', 'ol'])

/** "CeeDee Lamb" -> "C.Lamb", the form ESPN and nflverse use in play text. */
export function shortName(full: string) {
  const parts = full
    .replace(/\b(Jr|Sr|II|III|IV|V)\.?$/i, '')
    .trim()
    .split(/\s+/)
  return parts.length > 1 ? `${parts[0][0]}.${parts.slice(1).join(' ')}` : full
}
const key = (name: string) => name.toLowerCase().replace(/[^a-z]/g, '')

export async function fetchAvailabilityData(seasons: number[]) {
  const snaps = new Map<number, R[]>()
  const injuries = new Map<number, R[]>()
  for (const s of seasons) {
    snaps.set(s, parseCsv(await fetchText(`${NFLVERSE_RELEASES}/snap_counts/snap_counts_${s}.csv`)))
    injuries.set(
      s,
      parseCsv(await fetchText(`${NFLVERSE_RELEASES}/injuries/injuries_${s}.csv`)).filter((r) => r.season_type !== 'PRE'),
    )
  }
  return { snaps, injuries }
}

interface Usual {
  name: string
  pos: string
  group: AvailGroup
  share: number
  missedLast: boolean
}

/** Missing share of each group for one game, from usual shares and who played (1) or not (0), or chances to play. */
export function missingOf(players: { group: AvailGroup; share: number; p: number }[]) {
  const out: Record<AvailGroup, number> = { wr: 0, te: 0, rb: 0, ol: 0, db: 0, front: 0 }
  const tot: Record<AvailGroup, number> = { wr: 0, te: 0, rb: 0, ol: 0, db: 0, front: 0 }
  for (const pl of players) {
    out[pl.group] += pl.share * (1 - pl.p)
    tot[pl.group] += pl.share
  }
  for (const g of Object.keys(out) as AvailGroup[]) out[g] = tot[g] ? Math.round((out[g] / tot[g]) * 1000) / 1000 : 0
  return out
}

/**
 * Walk each season's games in order. For every team-game: the regulars going in
 * (usual snap share over the team's last six games, at least two played), who
 * actually played, and what the injury report said.
 */
export function buildAvailability(seasons: number[], data: Awaited<ReturnType<typeof fetchAvailabilityData>>) {
  /** season|week|team -> missing share by group (actual, from snap counts). */
  const missing = new Map<string, Record<AvailGroup, number>>()
  // Tallies for chances to play: status -> [played, listed].
  const tally: Record<string, [number, number]> = { Out: [0, 0], Doubtful: [0, 0], Questionable: [0, 0], none: [0, 0], missedLast: [0, 0] }
  let upcoming: Availability['teams'] = {}

  for (const season of seasons) {
    const snaps = data.snaps.get(season) ?? []
    const report = new Map<string, string>() // week|team|name -> status
    for (const r of data.injuries.get(season) ?? [])
      if (r.report_status) report.set(`${r.week}|${r.team}|${key(r.full_name)}`, r.report_status)
    // team -> week -> player key -> row
    const games = new Map<string, Map<number, Map<string, R>>>()
    for (const r of snaps) {
      const g = GROUPS[r.position]
      if (!g) continue
      const wk = Number(r.week)
      const t = games.get(r.team) ?? games.set(r.team, new Map()).get(r.team)!
      const w = t.get(wk) ?? t.set(wk, new Map()).get(wk)!
      w.set(key(r.player), r)
    }
    const latestWeek = Math.max(0, ...snaps.map((r) => Number(r.week)))
    upcoming = {}
    for (const [team, byWeek] of games) {
      const weeks = [...byWeek.keys()].sort((a, b) => a - b)
      const usualBefore = (i: number): Usual[] => {
        const recent = weeks.slice(Math.max(0, i - 6), i)
        const seen = new Map<string, { name: string; pos: string; sum: number; n: number }>()
        for (const wk of recent)
          for (const [k, r] of byWeek.get(wk)!) {
            const g = GROUPS[r.position]
            const pct = Number(OFFENSE.has(g) ? r.offense_pct : r.defense_pct) || 0
            if (pct <= 0) continue
            const s = seen.get(k) ?? seen.set(k, { name: r.player, pos: r.position, sum: 0, n: 0 }).get(k)!
            s.sum += pct
            s.n++
          }
        const lastWk = recent.at(-1)
        return [...seen.entries()]
          .filter(([, s]) => s.n >= 2 && s.sum / s.n >= 0.3)
          .map(([k, s]) => ({
            name: s.name,
            pos: s.pos,
            group: GROUPS[s.pos],
            share: Math.round((s.sum / s.n) * 100) / 100,
            missedLast: lastWk != null && !byWeek.get(lastWk)!.has(k),
          }))
      }
      weeks.forEach((wk, i) => {
        const usual = usualBefore(i)
        const now = byWeek.get(wk)!
        const players = usual.map((u) => {
          const r = now.get(key(u.name))
          const pct = r ? Number(OFFENSE.has(u.group) ? r.offense_pct : r.defense_pct) || 0 : 0
          const played = pct > 0 ? 1 : 0
          const status = report.get(`${wk}|${team}|${key(u.name)}`)
          const bucket = status && tally[status] ? status : u.missedLast ? 'missedLast' : 'none'
          tally[bucket][0] += played
          tally[bucket][1]++
          return { group: u.group, share: u.share, p: played }
        })
        missing.set(`${season}|${wk}|${team}`, missingOf(players))
      })
      // The team's next game, for the site (only for the latest season, when it's current).
      if (season === seasons.at(-1)) {
        const usual = usualBefore(weeks.length)
        upcoming[team] = {
          week: latestWeek + 1,
          players: usual.map((u): AvailPlayer => ({
            name: u.name,
            short: shortName(u.name),
            pos: u.pos,
            group: u.group,
            share: u.share,
            status: null,
            missedLast: u.missedLast,
          })),
        }
      }
    }
  }
  const rate = (k: string) => (tally[k][1] ? Math.round((tally[k][0] / tally[k][1]) * 1000) / 1000 : 0)
  const pPlay = {
    Out: rate('Out'),
    Doubtful: rate('Doubtful'),
    Questionable: rate('Questionable'),
    none: rate('none'),
    missedLast: rate('missedLast'),
  }

  // This week's injury report for the upcoming game.
  const lastSeason = seasons.at(-1)!
  const rep = data.injuries.get(lastSeason) ?? []
  for (const [team, t] of Object.entries(upcoming)) {
    const listed = new Map(
      rep.filter((r) => r.team === team && Number(r.week) === t.week && r.report_status).map((r) => [key(r.full_name), r.report_status]),
    )
    for (const pl of t.players) pl.status = (listed.get(key(pl.name)) as AvailPlayer['status']) ?? null
  }
  return { missing, availability: { pPlay, teams: upcoming } satisfies Availability, tally }
}
