// When the two betting sources (nflverse odds data and ESPN) disagree on who
// was favored, show both lines side by side so users can judge for themselves.

import { TEAM_BY_ID } from '../data/teams'
import { lineFavorite } from '../lib/espnLive'
import { favorite, spreadText } from '../lib/matchup'
import type { Game } from '../types'

const name = (id: string) => TEAM_BY_ID.get(id)?.name ?? id

/** Both sources' lines and what each concludes. `winner` is set for finished games. */
export function LineDisagreement({ g, espnLine, winner }: { g: Game; espnLine: string; winner?: string | null }) {
  const a = favorite(g)!
  const b = lineFavorite(espnLine)!
  const verdict = (fav: string) => (winner ? (winner === fav ? ' · favorite won' : ' · upset') : '')
  return (
    <div className="line-diff">
      <div className="line-diff-title">⚖️ Sources disagree on the favorite</div>
      <div>
        Betting odds data (nflverse): <b>{spreadText(g)}</b> → {name(a)} favored
        {verdict(a)}
      </div>
      <div>
        ESPN: <b>{espnLine}</b> → {name(b)} favored
        {verdict(b)}
      </div>
    </div>
  )
}
