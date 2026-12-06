// Pulls the current NFL season's schedule + scores and team info (names,
// colors, logos) from nflverse and writes src/data/generated/season.json and
// src/data/generated/teams.json, stamped with when it was fetched.
//
//   npm run update-data
//
// Sources: https://github.com/nflverse/nfldata (data/games.csv, 1999-present,
// updated live during game days) and https://github.com/nflverse/nflverse-pbp
// (teams_colors_logos.csv). If the network is down, the existing JSON
// is left in place so the site still runs.

import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const CSV_URL = 'https://github.com/nflverse/nfldata/raw/master/data/games.csv'
const COMMITS_URL = 'https://api.github.com/repos/nflverse/nfldata/commits?path=data/games.csv&per_page=1'
const TEAMS_URL = 'https://github.com/nflverse/nflverse-pbp/raw/master/teams_colors_logos.csv'
const GEN_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'data', 'generated')
const OUT = join(GEN_DIR, 'season.json')
const TEAMS_OUT = join(GEN_DIR, 'teams.json')

/** Minimal RFC 4180 CSV parser (handles quoted fields). */
function parseCsv(text) {
  const rows = []
  let row = []
  let field = ''
  let inQuotes = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (inQuotes) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++ }
      else if (c === '"') inQuotes = false
      else field += c
    } else if (c === '"') inQuotes = true
    else if (c === ',') { row.push(field); field = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(field); rows.push(row); row = []; field = ''
    } else field += c
  }
  if (field || row.length) { row.push(field); rows.push(row) }
  const [header, ...body] = rows
  return body.filter((r) => r.length === header.length).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])))
}

const num = (v) => (v === '' || v === undefined ? null : Number(v))

async function sourceUpdatedAt() {
  try {
    const res = await fetch(COMMITS_URL, { headers: { Accept: 'application/vnd.github+json' } })
    if (!res.ok) return null
    const [commit] = await res.json()
    return commit?.commit?.committer?.date ?? null
  } catch {
    return null
  }
}

async function main() {
  console.log(`[update-data] fetching ${CSV_URL}`)
  const res = await fetch(CSV_URL)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const all = parseCsv(await res.text())

  const season = Math.max(...all.map((g) => Number(g.season)))
  const games = all
    .filter((g) => Number(g.season) === season)
    .map((g) => ({
      id: g.game_id,
      gameType: g.game_type, // REG, WC, DIV, CON, SB
      week: Number(g.week),
      gameday: g.gameday,
      gametime: g.gametime,
      away: g.away_team,
      home: g.home_team,
      awayScore: num(g.away_score),
      homeScore: num(g.home_score),
      overtime: g.overtime === '1',
      divGame: g.div_game === '1',
    }))

  const data = {
    season,
    fetchedAt: new Date().toISOString(),
    sourceUpdatedAt: await sourceUpdatedAt(),
    source: 'nflverse/nfldata',
    games,
  }

  // Team info: keep only current franchises (the CSV also has OAK, SD, STL, LAR).
  console.log(`[update-data] fetching ${TEAMS_URL}`)
  const teamsRes = await fetch(TEAMS_URL)
  if (!teamsRes.ok) throw new Error(`teams HTTP ${teamsRes.status}`)
  const active = new Set(games.flatMap((g) => [g.home, g.away]))
  const teams = parseCsv(await teamsRes.text())
    .filter((t) => active.has(t.team_abbr))
    .map((t) => ({
      id: t.team_abbr,
      fullName: t.team_name,
      name: t.team_nick,
      conference: t.team_conf,
      division: t.team_division.split(' ')[1], // "AFC East" -> "East"
      color: t.team_color,
      color2: t.team_color2,
      logo: t.team_logo_espn,
      wordmark: t.team_wordmark,
    }))
  if (teams.length !== 32) throw new Error(`expected 32 teams, got ${teams.length}`)

  await mkdir(GEN_DIR, { recursive: true })
  await writeFile(TEAMS_OUT, JSON.stringify(teams, null, 2) + '\n')
  await writeFile(OUT, JSON.stringify(data, null, 2) + '\n')
  const final = games.filter((g) => g.homeScore !== null).length
  console.log(`[update-data] ${season} season: ${games.length} games (${final} final), ${teams.length} teams -> ${GEN_DIR}`)
}

main().catch((err) => {
  console.warn(`[update-data] failed (${err.message}); keeping existing data`)
})
