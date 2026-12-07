import type { LiveGame } from './espnLive'
import { dateCT } from './time'

/** Games worth showing together: live now, or kicking off in the same window today as another game. */
export function endzoneGames(games: LiveGame[]): LiveGame[] {
  const today = dateCT(Date.now(), { year: 'numeric', month: 'numeric', day: 'numeric' })
  const todays = games.filter((g) => dateCT(g.date, { year: 'numeric', month: 'numeric', day: 'numeric' }) === today)
  const slots = new Map<string, number>()
  for (const g of todays) if (g.state !== 'post') slots.set(g.date, (slots.get(g.date) ?? 0) + 1)
  const live = games.filter((g) => g.state === 'in')
  const busySlot = [...slots.values()].some((n) => n >= 2)
  if (live.length < 2 && !busySlot) return []
  // Today's games (finals included, so results stay on the board), plus anything live.
  return [...new Set([...todays, ...live])]
}
