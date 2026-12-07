import { TEAM_BY_ID } from '../data/teams'
import { favorite, spreadText } from '../lib/matchup'
import { isFinal } from '../lib/standings'
import { kickoffCT } from '../lib/time'
import { useIsPhone } from '../lib/useMediaQuery'
import { useState } from 'react'
import type { Game, GamePick, GamePicks } from '../types'
import { TeamLogo } from './TeamLogo'

interface Props {
  games: Game[] // real games (no picks applied)
  picks: GamePicks
  onPick: (gameId: string, pick: GamePick | null) => void
  week: number
  weeks: number[]
  onWeek: (week: number) => void
}

function GameRow({ game, pick, onPick }: { game: Game; pick?: GamePick; onPick: Props['onPick'] }) {
  const final = isFinal(game)
  const result: GamePick | undefined = final
    ? game.homeScore! > game.awayScore!
      ? 'home'
      : game.awayScore! > game.homeScore!
        ? 'away'
        : 'tie'
    : pick

  const fav = final ? null : favorite(game)

  const side = (which: 'away' | 'home') => {
    const id = which === 'home' ? game.home : game.away
    const team = TEAM_BY_ID.get(id)
    const score = which === 'home' ? game.homeScore : game.awayScore
    const state = result === which ? 'won' : result && result !== 'tie' ? 'lost' : ''
    return (
      <button
        className={`gp-side ${which} ${state}`}
        disabled={final}
        onClick={() => onPick(game.id, pick === which ? null : which)}
        title={final ? 'Final' : `Pick ${team?.fullName ?? id}`}
      >
        <TeamLogo team={id} size={24} title={false} />
        <span className="gp-name">{team?.name ?? id}</span>
        {fav === id && (
          <span className="gp-fav" title="Betting favorite">
            FAV
          </span>
        )}
        {final && <span className="gp-score">{score}</span>}
      </button>
    )
  }

  return (
    <div className={`gp-game ${final ? 'final' : ''}`}>
      <div className="gp-meta">
        <span>{kickoffCT(game)}</span>
        {!final && <span className="gp-line">{spreadText(game)}</span>}
      </div>
      <div className="gp-row">
        {side('away')}
        {final ? (
          <span className="gp-mid">{game.overtime ? 'F/OT' : 'FINAL'}</span>
        ) : (
          <button className={`gp-mid tie ${pick === 'tie' ? 'on' : ''}`} onClick={() => onPick(game.id, pick === 'tie' ? null : 'tie')}>
            TIE
          </button>
        )}
        {side('home')}
      </div>
    </div>
  )
}

export function GamePicker({ games, picks, onPick, week, weeks, onWeek }: Props) {
  const weekGames = games.filter((g) => g.gameType === 'REG' && g.week === week)
  const open = weekGames.filter((g) => !isFinal(g))
  const played = weekGames.filter(isFinal)
  const pickedHere = open.filter((g) => picks[g.id]).length
  const i = weeks.indexOf(week)
  // Phones: finished games fold away so the open games (and the bracket below) stay close.
  const phone = useIsPhone()
  const [showPlayed, setShowPlayed] = useState(false)
  const playedOpen = !phone || showPlayed || open.length === 0

  return (
    <section className="panel dash-col game-picker">
      <div className="gp-head">
        <button className="icon-btn" disabled={i <= 0} onClick={() => onWeek(weeks[i - 1])} aria-label="Previous week">
          ‹
        </button>
        <select value={week} onChange={(e) => onWeek(Number(e.target.value))}>
          {weeks.map((w) => (
            <option key={w} value={w}>
              Week {w}
            </option>
          ))}
        </select>
        <button className="icon-btn" disabled={i >= weeks.length - 1} onClick={() => onWeek(weeks[i + 1])} aria-label="Next week">
          ›
        </button>
        <span className="gp-count">{open.length ? `${pickedHere}/${open.length} picked` : 'Complete'}</span>
        {pickedHere > 0 && (
          <button className="link-btn" onClick={() => open.forEach((g) => onPick(g.id, null))}>
            Clear
          </button>
        )}
      </div>
      <div className="gp-list">
        {open.length > 0 && <div className="gp-section">Week {week} · away @ home</div>}
        {open.map((g) => (
          <GameRow key={g.id} game={g} pick={picks[g.id]} onPick={onPick} />
        ))}
        {played.length > 0 &&
          (phone ? (
            <button className="gp-section gp-section-btn" onClick={() => setShowPlayed((v) => !v)} aria-expanded={playedOpen}>
              🔒 Already played · {played.length} games {playedOpen ? '▴' : '▾'}
            </button>
          ) : (
            <div className="gp-section">🔒 Already played · {played.length} games</div>
          ))}
        {playedOpen && played.map((g) => <GameRow key={g.id} game={g} onPick={onPick} />)}
      </div>
      <div className="gp-foot muted small">
        Click a team to pick the winner. <span className="gp-fav">FAV</span> marks the betting favorite. Click any logo elsewhere for that
        team's remaining schedule.
      </div>
    </section>
  )
}
