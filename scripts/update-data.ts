// Pulls everything the site needs into src/data/generated/:
//
//   season.json     current schedule, scores and betting lines   (nflverse games.csv)
//   teams.json      names, colors, logos                         (nflverse teams_colors_logos.csv)
//   history.json    last 5 seasons per team + head-to-head games (nflverse games.csv)
//   teamstats.json  offense/defense averages + ranks, this & last season (nflverse stats_team_week)
//   injuries.json   latest injury report per team                (nflverse injuries + player stats)
//   leaders.json    season leaders by position + team sacks/kicking (nflverse stats)
//   fantasy.json    top fantasy players, projections, outlooks, news (ESPN fantasy + nflverse)
//   injury-history.json  fantasy players' past injuries + typical games missed by injury (nflverse)
//   playcalling.json     league play-call rates by situation + each offense's tendencies (nflverse pbp)
//
// Runs before `npm run dev` / `npm run build` (including the scheduled GitHub
// Actions rebuild), or by hand:  npm run update-data
// Each dataset is built independently; if one source fails, its old file stays.

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildGameWeather } from './build/gameWeather.ts'
import type { GameWeatherData } from '../src/types.ts'
import { fetchAllGameRows, fetchSeason, fetchTeams, fetchText, NFLVERSE_RELEASES, parseCsv } from '../src/lib/nflverse.ts'
import type { FantasyPlayer, Game } from '../src/types.ts'
import { buildFantasy } from './build/fantasy.ts'
import { buildHistory } from './build/history.ts'
import { buildInjuries, keyPlayers } from './build/injuries.ts'
import { buildInjuryHistory } from './build/injuryHistory.ts'
import { buildPlayCalling, fetchPlays } from './build/playCalling.ts'
import { buildAvailability, fetchAvailabilityData } from './build/availability.ts'
import { buildPlayModel } from './build/playModel.ts'
import { buildLeaders } from './build/leaders.ts'
import { buildTeamStats } from './build/teamStats.ts'

const GEN_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'data', 'generated')
const write = (file: string, data: unknown) => writeFile(join(GEN_DIR, file), JSON.stringify(data) + '\n')
const log = (msg: string) => console.log(`[update-data] ${msg}`)

async function step(name: string, fn: () => Promise<void>) {
  try {
    await fn()
  } catch (err) {
    console.warn(`[update-data] ${name} failed (${(err as Error).message}); keeping existing file`)
  }
}

const release = async (path: string) => parseCsv(await fetchText(`${NFLVERSE_RELEASES}/${path}`))
/** Like release(), but null when the file isn't published (yet). */
const releaseOrNull = (path: string) => release(path).catch(() => null)

/** First regular-season week with an unplayed game. */
function currentWeek(games: Game[]) {
  const open = games.filter((g) => g.gameType === 'REG' && g.homeScore === null).map((g) => g.week)
  return open.length ? Math.min(...open) : Math.max(...games.map((g) => g.week))
}

async function main() {
  await mkdir(GEN_DIR, { recursive: true })
  log('fetching nflverse games')
  const gameRows = await fetchAllGameRows()
  const season = await fetchSeason(gameRows)
  const year = season.season
  const week = currentWeek(season.games)

  await step('teams', async () => {
    const teams = await fetchTeams(new Set(season.games.flatMap((g) => [g.home, g.away])))
    if (teams.length !== 32) throw new Error(`expected 32 teams, got ${teams.length}`)
    await writeFile(join(GEN_DIR, 'teams.json'), JSON.stringify(teams, null, 2) + '\n')
  })
  await writeFile(join(GEN_DIR, 'season.json'), JSON.stringify(season, null, 2) + '\n')
  log(`${year} season, week ${week}: ${season.games.length} games`)

  await step('game-weather', async () => {
    let prev: GameWeatherData | null = null
    try {
      prev = JSON.parse(await readFile(join(GEN_DIR, 'game-weather.json'), 'utf8'))
    } catch {
      prev = null
    }
    if (prev?.season !== year) prev = null // new season: start fresh
    const gw = await buildGameWeather(gameRows, year, prev)
    await write('game-weather.json', gw)
    log(`game weather: ${Object.keys(gw.games).length} finished outdoor games`)
  })

  await step('history', async () => {
    const h = buildHistory(gameRows, year)
    await write('history.json', h)
    log(`history ${h.seasons[0]}-${h.seasons.at(-1)}: ${h.games.length} games`)
  })

  // Offseason: once next season's schedule is out, nflverse doesn't publish that
  // season's stats/injury files until it kicks off. Then "current" stats fall
  // back to the last completed season (each dataset carries its own season label).
  log('fetching nflverse team + player stats')
  const [teamWeekNew, playerWeekNew, injuryRowsNew] = await Promise.all([
    releaseOrNull(`stats_team/stats_team_week_${year}.csv`),
    releaseOrNull(`stats_player/stats_player_week_${year}.csv`),
    releaseOrNull(`injuries/injuries_${year}.csv`),
  ])
  const hasStats = !!teamWeekNew?.some((r) => Number(r.season) === year && r.season_type === 'REG')
  const statsYear = hasStats ? year : year - 1
  if (!hasStats) log(`no ${year} stats yet (offseason); using ${statsYear} as the current stats season`)
  const [teamWeekCur, playerWeekCur, teamWeekLast, playerWeekLast] = await Promise.all([
    hasStats ? teamWeekNew! : release(`stats_team/stats_team_week_${statsYear}.csv`),
    hasStats && playerWeekNew ? playerWeekNew : release(`stats_player/stats_player_week_${statsYear}.csv`),
    release(`stats_team/stats_team_week_${statsYear - 1}.csv`),
    release(`stats_player/stats_player_week_${statsYear - 1}.csv`),
  ])
  const injuryRows = hasStats ? (injuryRowsNew ?? []) : []
  let fantasyPlayers: FantasyPlayer[] | null = null
  let injuredNow: { name: string; pos: string }[] = []

  await step('teamstats', async () => {
    await write('teamstats.json', {
      current: { season: statsYear, teams: buildTeamStats(teamWeekCur, gameRows, statsYear) },
      last: { season: statsYear - 1, teams: buildTeamStats(teamWeekLast, gameRows, statsYear - 1) },
    })
    log(`team stats written (${statsYear})`)
  })

  await step('injuries', async () => {
    const inj = buildInjuries(injuryRows, keyPlayers(playerWeekCur, statsYear), year, week)
    await write('injuries.json', inj)
    injuredNow = Object.values(inj.teams).flatMap((l) => l.filter((i) => i.key).map((i) => ({ name: i.name, pos: i.pos })))
    log(`injuries: week ${inj.week} report (${injuryRows.length ? 'live' : 'none published yet'})`)
  })

  await step('leaders', async () => {
    const l = buildLeaders(playerWeekCur, teamWeekCur, statsYear)
    await write('leaders.json', l)
    log(`leaders ${statsYear} through week ${l.throughWeek}: ${l.qb.length} QB, ${l.def.length} defenders, ${l.k.length} K`)
  })

  await step('fantasy', async () => {
    log('fetching ESPN fantasy players + news')
    const f = await buildFantasy(year, week, hasStats ? playerWeekCur : [], hasStats ? playerWeekLast : playerWeekCur)
    await write('fantasy.json', f)
    log(`fantasy: ${f.players.length} players, ${f.news.length} headlines`)
    fantasyPlayers = f.players
  })

  await step('playcalling', async () => {
    const seasons = [statsYear - 2, statsYear - 1, statsYear]
    log(`fetching nflverse play-by-play ${seasons.join(', ')}`)
    const plays = new Map<number, Awaited<ReturnType<typeof fetchPlays>>>()
    for (const s of seasons) plays.set(s, await fetchPlays(s)) // one at a time: these files are large
    const pc = buildPlayCalling(seasons.slice(-2), plays, statsYear)
    await write('playcalling.json', pc)
    log(`play calling: ${Object.keys(pc.league).length} situations, ${Object.keys(pc.teams).length} teams (through week ${pc.throughWeek})`)
    const t = Date.now()
    const avail = buildAvailability(seasons, await fetchAvailabilityData(seasons))
    log(`availability: chance to play by status ${JSON.stringify(avail.availability.pPlay)}`)
    const pm = buildPlayModel(seasons, plays, pc, statsYear, avail)
    await write('playmodel.json', pm)
    const b = pm.backtest
    log(
      `play model: ${pm.plays} plays, ${Math.round((Date.now() - t) / 1000)}s; backtest ${b.season} wk ${b.weeks}: ` +
        `${Math.round(b.acc * 1000) / 10}% (table ${Math.round(b.oldAcc * 1000) / 10}%), 4th down ${Math.round(b.fourthAcc * 1000) / 10}% (table ${Math.round(b.oldFourthAcc * 1000) / 10}%)`,
    )
  })

  await step('injury-history', async () => {
    if (!fantasyPlayers) throw new Error('no fantasy players')
    // Last 5 completed-or-current seasons with stats.
    const seasons = Array.from({ length: 5 }, (_, i) => statsYear - 4 + i)
    log(`fetching nflverse injuries + player stats ${seasons[0]}-${statsYear}`)
    const known = new Map<number, Record<string, string>[]>([
      [statsYear, playerWeekCur],
      [statsYear - 1, playerWeekLast],
    ])
    const [injuries, stats] = await Promise.all([
      Promise.all(
        seasons.map((s) => (s === year && injuryRows.length ? Promise.resolve(injuryRows) : releaseOrNull(`injuries/injuries_${s}.csv`))),
      ),
      Promise.all(seasons.map((s) => known.get(s) ?? release(`stats_player/stats_player_week_${s}.csv`))),
    ])
    const h = buildInjuryHistory(
      seasons,
      new Map(seasons.map((s, i) => [s, injuries[i] ?? []])),
      new Map(seasons.map((s, i) => [s, stats[i]])),
      gameRows,
      fantasyPlayers,
      injuredNow,
    )
    await write('injury-history.json', h)
    log(
      `injury history: ${Object.keys(h.typical).length} injury types, ${Object.keys(h.players).length} fantasy + ${Object.keys(h.byName).length} other players with past injuries`,
    )
  })
}

main().catch((err) => {
  console.warn(`[update-data] failed (${err.message}); keeping existing data`)
})
