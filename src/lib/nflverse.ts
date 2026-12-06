// Loading NFL data from nflverse. Shared by the browser ("Update data" button)
// and scripts/update-data.ts (run by Node with type stripping), so this file
// must only use erasable TypeScript and type-only imports.

import type { Game, GameType, SeasonData, Team } from '../types'

export const GAMES_CSV_URL = 'https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv'
export const TEAMS_CSV_URL = 'https://raw.githubusercontent.com/nflverse/nflverse-pbp/master/teams_colors_logos.csv'
const COMMITS_URL = 'https://api.github.com/repos/nflverse/nfldata/commits?path=data/games.csv&per_page=1'
export const SOURCE = 'nflverse/nfldata'

/** Minimal RFC 4180 CSV parser (handles quoted fields). */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (inQuotes) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"'
        i++
      } else if (c === '"') inQuotes = false
      else field += c
    } else if (c === '"') inQuotes = true
    else if (c === ',') {
      row.push(field)
      field = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else field += c
  }
  if (field || row.length) {
    row.push(field)
    rows.push(row)
  }
  const [header, ...body] = rows
  return body
    .filter((r) => r.length === header.length)
    .map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])))
}

const num = (v: string | undefined) => (v === '' || v === undefined || v === 'NA' ? null : Number(v))

/** Latest season's games from nflverse games.csv rows. */
export function gamesFromCsv(rows: Record<string, string>[]): { season: number; games: Game[] } {
  const season = Math.max(...rows.map((g) => Number(g.season)))
  const games: Game[] = rows
    .filter((g) => Number(g.season) === season)
    .map((g) => ({
      id: g.game_id,
      gameType: g.game_type as GameType,
      week: Number(g.week),
      gameday: g.gameday,
      gametime: g.gametime,
      away: g.away_team,
      home: g.home_team,
      awayScore: num(g.away_score),
      homeScore: num(g.home_score),
      overtime: g.overtime === '1',
      divGame: g.div_game === '1',
      spread: num(g.spread_line), // positive = home team favored
      homeMoneyline: num(g.home_moneyline),
      awayMoneyline: num(g.away_moneyline),
      total: num(g.total_line),
    }))
  return { season, games }
}

/** Current franchises only (the CSV also has OAK, SD, STL, LAR). */
export function teamsFromCsv(rows: Record<string, string>[], active: Set<string>): Team[] {
  return rows
    .filter((t) => active.has(t.team_abbr))
    .map((t) => ({
      id: t.team_abbr,
      fullName: t.team_name,
      name: t.team_nick,
      conference: t.team_conf as Team['conference'],
      division: t.team_division.split(' ')[1] as Team['division'], // "AFC East" -> "East"
      color: t.team_color,
      color2: t.team_color2,
      logo: t.team_logo_espn,
      wordmark: t.team_wordmark,
    }))
}

async function sourceUpdatedAt(): Promise<string | null> {
  try {
    const res = await fetch(COMMITS_URL, { headers: { Accept: 'application/vnd.github+json' } })
    if (!res.ok) return null
    const [commit] = await res.json()
    return commit?.commit?.committer?.date ?? null
  } catch {
    return null
  }
}

export const NFLVERSE_RELEASES = 'https://github.com/nflverse/nflverse-data/releases/download'

export async function fetchText(url: string): Promise<string> {
  const res = await fetch(url, { cache: 'no-store' })
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  return res.text()
}

/** All rows of nflverse games.csv (every season since 1999). */
export async function fetchAllGameRows(): Promise<Record<string, string>[]> {
  return parseCsv(await fetchText(GAMES_CSV_URL))
}

/** Download the current season's schedule + scores. */
export async function fetchSeason(rows?: Record<string, string>[]): Promise<SeasonData> {
  const [allRows, updated] = await Promise.all([rows ?? fetchAllGameRows(), sourceUpdatedAt()])
  const { season, games } = gamesFromCsv(allRows)
  return { season, fetchedAt: new Date().toISOString(), sourceUpdatedAt: updated, source: SOURCE, games }
}

export async function fetchTeams(active: Set<string>): Promise<Team[]> {
  return teamsFromCsv(parseCsv(await fetchText(TEAMS_CSV_URL)), active)
}
