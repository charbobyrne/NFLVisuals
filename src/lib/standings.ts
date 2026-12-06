import type { Conference, Division, PlayoffSeed, Record, Team, TeamStanding } from '../types'

export const GAMES_PER_SEASON = 17

export function winPct({ wins, losses, ties }: Record): number {
  const games = wins + losses + ties
  return games === 0 ? 0 : (wins + ties * 0.5) / games
}

export function buildStandings(teams: Team[], records: Map<string, Record>): TeamStanding[] {
  return teams.map((team) => {
    const record = records.get(team.id) ?? { wins: 0, losses: 0, ties: 0 }
    return { team, record, winPct: winPct(record) }
  })
}

// TODO: replace with real NFL tiebreakers (head-to-head, division record,
// common games, conference record, strength of victory, ...).
function compare(a: TeamStanding, b: TeamStanding): number {
  return b.winPct - a.winPct || b.record.wins - a.record.wins || a.team.id.localeCompare(b.team.id)
}

export function sortStandings(standings: TeamStanding[]): TeamStanding[] {
  return [...standings].sort(compare)
}

export function divisionStandings(
  standings: TeamStanding[],
  conference: Conference,
  division: Division,
): TeamStanding[] {
  return sortStandings(
    standings.filter((s) => s.team.conference === conference && s.team.division === division),
  )
}

/** 4 division winners (seeds 1-4) + 3 wild cards (seeds 5-7). */
export function playoffSeeds(standings: TeamStanding[], conference: Conference): PlayoffSeed[] {
  const confTeams = standings.filter((s) => s.team.conference === conference)
  const divisions: Division[] = ['East', 'North', 'South', 'West']

  const winners = sortStandings(divisions.map((d) => divisionStandings(confTeams, conference, d)[0]))
  const winnerIds = new Set(winners.map((w) => w.team.id))
  const wildCards = sortStandings(confTeams.filter((s) => !winnerIds.has(s.team.id))).slice(0, 3)

  return [
    ...winners.map((standing, i) => ({ seed: i + 1, standing, divisionWinner: true })),
    ...wildCards.map((standing, i) => ({ seed: i + 5, standing, divisionWinner: false })),
  ]
}

/** Placeholder until real schedule data is wired in: random W-L records. */
export function randomRecords(teams: Team[]): Map<string, Record> {
  const records = new Map<string, Record>()
  for (const team of teams) {
    const wins = Math.floor(Math.random() * (GAMES_PER_SEASON + 1))
    records.set(team.id, { wins, losses: GAMES_PER_SEASON - wins, ties: 0 })
  }
  return records
}
