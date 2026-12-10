// Live game data from ESPN's public (unofficial, keyless) site API. The
// browser calls it directly (ESPN sends Access-Control-Allow-Origin: *).
//
//   scoreboard  every game this week: score, clock, situation, win prob
//   summary     one game: box score, drives & plays, leaders, win-prob history
//
// Everything is normalized to nflverse team ids so it lines up with the rest
// of the site.

import { safeUrl } from './safeUrl.ts'

const BASE = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl'

/** ESPN abbreviations that differ from nflverse. */
const ABBR_FIX: Record<string, string> = { WSH: 'WAS', LAR: 'LA' }
export const teamId = (espnAbbr: string | undefined) => (espnAbbr ? (ABBR_FIX[espnAbbr] ?? espnAbbr) : '')

export type LiveState = 'pre' | 'in' | 'post'

export interface LiveSide {
  team: string // nflverse id
  espnId: string
  score: number
  linescores: number[]
  record: string
  timeouts: number | null
}

export interface LiveGame {
  id: string
  date: string // ISO kickoff
  state: LiveState
  detail: string // "2:00 - 4th", "Final", "Sun 12:00 PM"
  period: number
  clock: string
  away: LiveSide
  home: LiveSide
  /** nflverse id of the team with the ball. */
  possession: string | null
  downDistance: string | null
  /** Yards from the offense to the end zone it's attacking (live games). */
  yardsToEndzone: number | null
  isRedZone: boolean
  lastPlay: string | null
  /** Home team win probability 0–1 (live games only). */
  homeWinProb: number | null
  broadcast: string | null
  venue: string | null
  /** Dome or closed roof (ESPN's venue.indoor). */
  indoor: boolean
  weather: string | null
  /** ESPN's betting line, e.g. "KC -1.5" (upcoming games only). */
  line: string | null
}

export interface Scoreboard {
  season: number
  seasonType: number // 1 pre, 2 regular, 3 post
  week: number
  byes: string[]
  games: LiveGame[]
}

/* eslint-disable @typescript-eslint/no-explicit-any -- raw ESPN JSON */
type Json = any

const num = (v: unknown) => (v === undefined || v === null || v === '' ? 0 : Number(v))

function side(c: Json, sit: Json): LiveSide {
  return {
    team: teamId(c.team?.abbreviation),
    espnId: String(c.id),
    score: num(c.score),
    linescores: (c.linescores ?? []).map((l: Json) => num(l.value)),
    record: c.records?.find((r: Json) => r.type === 'total')?.summary ?? '',
    timeouts: sit ? ((c.homeAway === 'home' ? sit.homeTimeouts : sit.awayTimeouts) ?? null) : null,
  }
}

/** ESPN swaps the condition text between displayValue and conditionId; use whichever isn't a code. */
function weatherText(w: Json) {
  const cond = [w.displayValue, w.conditionId].find((v) => typeof v === 'string' && v && isNaN(Number(v))) ?? ''
  return [w.temperature != null ? `${w.temperature}°` : '', cond].filter(Boolean).join(' ') || null
}

/** Favored team (nflverse id) from an ESPN line like "KC -1.5"; null for EVEN or unknown. */
export function lineFavorite(details: string | null | undefined): string | null {
  const m = details?.match(/^([A-Z]{2,4})\s+-\d/)
  return m ? teamId(m[1]) : null
}

/** From ESPN's "KC 35" spot text: yards to go for the team with the ball. */
function yardsToGo(sit: Json, offense: string | null): number | null {
  if (sit?.yardsToEndzone != null) return num(sit.yardsToEndzone)
  const m = String(sit?.possessionText ?? '').match(/^([A-Z]{2,4})?\s*(\d+)$/)
  if (!m || !offense) return null
  const n = Number(m[2])
  if (!m[1] || n === 50) return 50
  return teamId(m[1]) === offense ? 100 - n : n
}

export function parseScoreboard(j: Json): Scoreboard {
  const games: LiveGame[] = (j.events ?? []).map((e: Json): LiveGame => {
    const c = e.competitions[0]
    const sit = c.situation
    const status = c.status ?? e.status
    const home = c.competitors.find((t: Json) => t.homeAway === 'home')
    const away = c.competitors.find((t: Json) => t.homeAway === 'away')
    const byEspn = (id: string) => c.competitors.find((t: Json) => String(t.id) === String(id))
    const p = sit?.lastPlay?.probability
    return {
      id: String(e.id),
      date: e.date,
      state: status.type.state,
      detail: status.type.shortDetail,
      period: status.period ?? 0,
      clock: status.displayClock ?? '',
      away: side(away, sit),
      home: side(home, sit),
      possession: sit?.possession ? teamId(byEspn(sit.possession)?.team?.abbreviation) : null,
      downDistance: sit?.downDistanceText ?? null,
      yardsToEndzone: yardsToGo(sit, sit?.possession ? teamId(byEspn(sit.possession)?.team?.abbreviation) : null),
      isRedZone: !!sit?.isRedZone,
      lastPlay: sit?.lastPlay?.text ?? null,
      homeWinProb: p ? num(p.homeWinPercentage) : null,
      broadcast: c.broadcast ?? c.broadcasts?.[0]?.names?.[0] ?? null,
      venue: c.venue?.fullName ?? null,
      indoor: !!c.venue?.indoor,
      line: c.odds?.[0]?.details ?? null,
      weather: e.weather ? weatherText(e.weather) : null,
    }
  })
  return {
    season: num(j.season?.year),
    seasonType: num(j.season?.type),
    week: num(j.week?.number),
    byes: (j.week?.teamsOnBye ?? []).map((t: Json) => teamId(t.abbreviation)),
    games,
  }
}

export async function fetchScoreboard(signal?: AbortSignal): Promise<Scoreboard> {
  const res = await fetch(`${BASE}/scoreboard`, { signal, cache: 'no-store' })
  if (!res.ok) throw new Error(`ESPN scoreboard ${res.status}`)
  return parseScoreboard(await res.json())
}

/** Any regular-season week's scoreboard (past, current or future): scores, TV, venue, forecast. */
export async function fetchWeekScoreboard(season: number, week: number, signal?: AbortSignal): Promise<Scoreboard> {
  const res = await fetch(`${BASE}/scoreboard?seasontype=2&week=${week}&dates=${season}`, { signal, cache: 'no-store' })
  if (!res.ok) throw new Error(`ESPN scoreboard ${res.status}`)
  return parseScoreboard(await res.json())
}

// ---------- single-game summary ----------

export interface StatRow {
  key: string
  label: string
  away: string
  home: string
}

export interface LeaderLine {
  category: string
  name: string
  value: string
  img?: string
}

export interface ScoringPlay {
  id: string // same id as the play in the drives
  team: string
  type: string
  text: string
  period: number
  clock: string
  away: number
  home: number
}

/** An ESPN highlight clip attached to a game. */
export interface GameVideo {
  id: string
  headline: string
  duration: number // seconds
  url: string // espn.com clip page
  published: string // ISO
}

export interface Play {
  id: string
  text: string
  type: string
  period: number
  clock: string
  downDistance: string | null
  yards: number
  scoring: boolean
  /** Situation before and after the snap (null for kickoffs, timeouts, etc.). */
  start: PlaySpot | null
  end: PlaySpot | null
  awayScore: number // score after the play
  homeScore: number
}

export interface PlaySpot {
  down: number
  distance: number
  yardsToEndzone: number
  teamEspnId: string // team with the ball
  text: string // "3rd & 4 at LAR 35"
}

const spot = (s: Json): PlaySpot | null =>
  s && s.down > 0 && s.yardsToEndzone != null
    ? {
        down: num(s.down),
        distance: num(s.distance),
        yardsToEndzone: num(s.yardsToEndzone),
        teamEspnId: String(s.team?.id ?? ''),
        text: String(s.downDistanceText ?? '').replace(/\b([A-Z]{2,4})(?= \d)/g, (m: string) => teamId(m)),
      }
    : null

export interface Drive {
  id: string
  team: string
  description: string
  result: string
  start: string
  yards: number
  isScore: boolean
  plays: Play[]
}

export interface BoxTable {
  category: string // passing, rushing, receiving
  labels: string[]
  rows: { name: string; stats: string[] }[]
}

export interface GameSummary {
  stats: StatRow[]
  leaders: { away: LeaderLine[]; home: LeaderLine[] }
  scoring: ScoringPlay[]
  drives: Drive[]
  currentDrive: Drive | null
  /** Home win probability over game time (seconds elapsed). */
  winProb: { t: number; home: number }[]
  box: { away: BoxTable[]; home: BoxTable[] }
  line: string | null
  overUnder: number | null
  videos: GameVideo[]
}

const clockSecs = (c: string | undefined) => {
  if (!c) return 0
  const [m, s] = c.split(':').map(Number)
  return (m || 0) * 60 + (s || 0)
}
/** Seconds elapsed in the game at a period + clock (OT counted as 10 minutes). */
export const elapsed = (period: number, clock: string) =>
  period <= 4 ? (period - 1) * 900 + (900 - clockSecs(clock)) : 3600 + (period - 5) * 600 + (600 - clockSecs(clock))

function play(p: Json): Play {
  return {
    id: String(p.id),
    text: p.text ?? '',
    type: p.type?.text ?? '',
    period: num(p.period?.number),
    clock: p.clock?.displayValue ?? '',
    downDistance: p.start?.downDistanceText ?? null,
    yards: num(p.statYardage),
    scoring: !!p.scoringPlay,
    start: spot(p.start),
    end: spot(p.end),
    awayScore: num(p.awayScore),
    homeScore: num(p.homeScore),
  }
}

function drive(d: Json): Drive {
  return {
    id: String(d.id),
    team: teamId(d.team?.abbreviation),
    description: d.description ?? '',
    result: d.displayResult ?? d.result ?? '',
    start: d.start?.text ?? '',
    yards: num(d.yards),
    isScore: !!d.isScore,
    plays: (d.plays ?? []).map(play),
  }
}

const BOX_CATEGORIES = ['passing', 'rushing', 'receiving', 'defensive']

export function parseSummary(j: Json): GameSummary {
  const comp = j.header?.competitions?.[0]
  const homeEspn = String(comp?.competitors?.find((c: Json) => c.homeAway === 'home')?.id ?? '')
  const teams = j.boxscore?.teams ?? []
  const homeBox = teams.find((t: Json) => t.homeAway === 'home') ?? teams[1]
  const awayBox = teams.find((t: Json) => t.homeAway === 'away') ?? teams[0]

  const seen = new Set<string>()
  const stats: StatRow[] = []
  for (const s of homeBox?.statistics ?? []) {
    if (seen.has(s.name)) continue
    seen.add(s.name)
    const a = awayBox?.statistics?.find((x: Json) => x.name === s.name)
    stats.push({ key: s.name, label: s.label, home: s.displayValue, away: a?.displayValue ?? '' })
  }

  const leadersFor = (espnId: string): LeaderLine[] => {
    const block = (j.leaders ?? []).find((l: Json) => String(l.team?.id) === espnId)
    return (block?.leaders ?? [])
      .filter((c: Json) => c.leaders?.[0])
      .map((c: Json) => ({
        category: c.displayName,
        name: c.leaders[0].athlete?.shortName ?? c.leaders[0].athlete?.displayName ?? '',
        value: c.leaders[0].displayValue,
        img: safeUrl(c.leaders[0].athlete?.headshot?.href),
      }))
  }
  const awayEspn = String(comp?.competitors?.find((c: Json) => c.homeAway === 'away')?.id ?? '')

  const boxFor = (espnId: string): BoxTable[] => {
    const p = (j.boxscore?.players ?? []).find((x: Json) => String(x.team?.id) === espnId)
    return BOX_CATEGORIES.flatMap((cat) => {
      const s = p?.statistics?.find((x: Json) => x.name === cat)
      if (!s?.athletes?.length) return []
      return [
        {
          category: cat,
          labels: s.labels,
          rows: s.athletes
            .slice(0, cat === 'defensive' ? 5 : 6)
            .map((a: Json) => ({ name: a.athlete?.shortName ?? a.athlete?.displayName, stats: a.stats })),
        },
      ]
    })
  }

  // Win probability is keyed by play id; give each play a game-clock time.
  const playTime = new Map<string, number>()
  const allDrives: Json[] = [...(j.drives?.previous ?? [])]
  if (j.drives?.current && !allDrives.some((d) => d.id === j.drives.current.id)) allDrives.push(j.drives.current)
  for (const d of allDrives)
    for (const p of d.plays ?? []) playTime.set(String(p.id), elapsed(num(p.period?.number), p.clock?.displayValue))
  let lastT = 0
  const winProb = (j.winprobability ?? []).map((w: Json) => {
    const t = playTime.get(String(w.playId)) ?? lastT
    lastT = Math.max(lastT, t)
    return { t: lastT, home: num(w.homeWinPercentage) }
  })

  const pick = j.pickcenter?.[0]
  return {
    stats,
    leaders: { away: leadersFor(awayEspn), home: leadersFor(homeEspn) },
    scoring: (j.scoringPlays ?? []).map((s: Json) => ({
      id: String(s.id ?? ''),
      team: teamId(s.team?.abbreviation),
      type: s.type?.abbreviation ?? s.type?.text ?? '',
      text: s.text,
      period: num(s.period?.number),
      clock: s.clock?.displayValue ?? '',
      away: num(s.awayScore),
      home: num(s.homeScore),
    })),
    videos: (j.videos ?? [])
      .filter((v: Json) => safeUrl(v?.links?.web?.href) && v.headline)
      .map((v: Json) => ({
        id: String(v.id),
        headline: String(v.headline),
        duration: num(v.duration),
        url: safeUrl(v.links.web.href)!,
        published: String(v.originalPublishDate ?? v.lastModified ?? ''),
      })),
    drives: (j.drives?.previous ?? []).map(drive),
    currentDrive: j.drives?.current ? drive(j.drives.current) : null,
    winProb,
    box: { away: boxFor(awayEspn), home: boxFor(homeEspn) },
    line: pick?.details ?? null,
    overUnder: pick?.overUnder ?? null,
  }
}

export async function fetchSummary(eventId: string, signal?: AbortSignal): Promise<GameSummary> {
  const res = await fetch(`${BASE}/summary?event=${encodeURIComponent(eventId)}`, { signal, cache: 'no-store' })
  if (!res.ok) throw new Error(`ESPN summary ${res.status}`)
  return parseSummary(await res.json())
}
