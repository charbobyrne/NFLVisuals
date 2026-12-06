// Monte Carlo season simulator. Plays out every unplayed regular-season game
// (Vegas line or team ratings → win probability), then the playoffs, many
// times. Runs inside a Web Worker (sim.worker.ts) so the page stays smooth.

import { CONFERENCES, TEAMS } from '../data/teams'
import type { Game } from '../types'
import { simulatePlayoffs, buildBracket } from './bracket'
import { initialBounds, isClinched } from './clinching'
import { homeWinProb, teamRatings } from './ratings'
import { computeStandings, isFinal, playoffSeeds } from './standings'

export interface SimRequest {
  id: number
  games: Game[] // real results + user picks
  week: number // first week with an unplayed game
  n: number
}

export interface TeamOdds {
  playoffs: number
  division: number
  topSeed: number
  champion: number
  /** Chance of having clinched by the end of [this week, next week]. */
  clinchDivisionBy: [number, number]
  clinchPlayoffsBy: [number, number]
}

export interface SimResult {
  id: number
  n: number
  week: number
  odds: Record<string, TeamOdds>
}

const played = (g: Game, homeWins: boolean): Game => ({
  ...g,
  homeScore: homeWins ? 1 : 0,
  awayScore: homeWins ? 0 : 1,
  picked: true,
})

export function runSimulation({ id, games, week, n }: SimRequest, rng: () => number = Math.random): SimResult {
  const ratings = teamRatings(games)
  const blank = (): TeamOdds => ({
    playoffs: 0, division: 0, topSeed: 0, champion: 0, clinchDivisionBy: [0, 0], clinchPlayoffsBy: [0, 0],
  })
  const odds: Record<string, TeamOdds> = Object.fromEntries(TEAMS.map((t) => [t.id, blank()]))
  const open = games.map((g, i) => (g.gameType === 'REG' && !isFinal(g) ? i : -1)).filter((i) => i >= 0)
  const probs = new Map(open.map((i) => [i, homeWinProb(games[i], ratings)]))

  for (let run = 0; run < n; run++) {
    // Decide every open game up front, then reveal them week by week.
    const outcome = new Map(open.map((i) => [i, rng() < probs.get(i)!]))
    const through = (lastWeek: number) =>
      games.map((g, i) => (outcome.has(i) && g.week <= lastWeek ? played(g, outcome.get(i)!) : g))

    // Clinched by the end of this week / next week?
    ;[week, week + 1].forEach((w, k) => {
      const s = computeStandings(TEAMS, through(w))
      const b = initialBounds(s)
      for (const t of s.list) {
        if (isClinched('division', t, s, b)) odds[t.team.id].clinchDivisionBy[k]++
        if (isClinched('playoffs', t, s, b)) odds[t.team.id].clinchPlayoffsBy[k]++
      }
    })

    // Full season → seeds → playoffs.
    const final = through(Infinity)
    const s = computeStandings(TEAMS, final)
    const seeds = { AFC: playoffSeeds(s, 'AFC'), NFC: playoffSeeds(s, 'NFC') }
    for (const conf of CONFERENCES) {
      for (const seed of seeds[conf]) {
        const o = odds[seed.standing.team.id]
        o.playoffs++
        if (seed.divisionWinner) o.division++
        if (seed.seed === 1) o.topSeed++
      }
    }
    const champ = buildBracket(seeds, simulatePlayoffs(seeds, ratings, final, rng), final).superBowl.winner
    if (champ) odds[champ.standing.team.id].champion++
  }

  for (const o of Object.values(odds)) {
    o.playoffs /= n
    o.division /= n
    o.topSeed /= n
    o.champion /= n
    o.clinchDivisionBy = [o.clinchDivisionBy[0] / n, o.clinchDivisionBy[1] / n]
    o.clinchPlayoffsBy = [o.clinchPlayoffsBy[0] / n, o.clinchPlayoffsBy[1] / n]
  }
  return { id, n, week, odds }
}
