// Pulls the current NFL season's schedule + scores and team info (names,
// colors, logos) from nflverse into src/data/generated/, stamped with when it
// was fetched. Runs before `npm run dev` / `npm run build`; also:
//
//   npm run update-data
//
// The site's "Update data" button does the same fetch in the browser.
// If the network is down, the existing JSON is left in place.

import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fetchSeason, fetchTeams } from '../src/lib/nflverse.ts'

const GEN_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'data', 'generated')

async function main() {
  console.log('[update-data] fetching nflverse games + teams')
  const season = await fetchSeason()
  const teams = await fetchTeams(new Set(season.games.flatMap((g) => [g.home, g.away])))
  if (teams.length !== 32) throw new Error(`expected 32 teams, got ${teams.length}`)

  await mkdir(GEN_DIR, { recursive: true })
  await writeFile(join(GEN_DIR, 'teams.json'), JSON.stringify(teams, null, 2) + '\n')
  await writeFile(join(GEN_DIR, 'season.json'), JSON.stringify(season, null, 2) + '\n')
  const final = season.games.filter((g) => g.homeScore !== null).length
  console.log(`[update-data] ${season.season} season: ${season.games.length} games (${final} final), ${teams.length} teams`)
}

main().catch((err) => {
  console.warn(`[update-data] failed (${err.message}); keeping existing data`)
})
