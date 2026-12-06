import { TEAM_BY_ID } from '../data/teams'
import { isFinal } from '../lib/standings'
import type { Game, GamePick, GamePicks } from '../types'
import { TeamLogo } from './TeamLogo'

interface Props {
  games: Game[] // real games (no picks applied)
  picks: GamePicks
  onPick: (gameId: string, pick: GamePick | null) => void
  week: number
  weeks: number[]
  onWeek: (week: number) => void
  firstOpenWeek: number
}

function formatKickoff(g: Game) {
  const d = new Date(`${g.gameday}T12:00:00`)
  return `${d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })} · ${g.gametime} ET`
}

function GameRow({ game, pick, onPick }: { game: Game; pick?: GamePick; onPick: Props['onPick'] }) {
  const final = isFinal(game)
  const winner = final
    ? game.homeScore! > game.awayScore!
      ? 'home'
      : game.awayScore! > game.homeScore!
        ? 'away'
        : 'tie'
    : pick

  const side = (which: 'away' | 'home') => {
    const id = which === 'home' ? game.home : game.away
    const team = TEAM_BY_ID.get(id)
    const score = which === 'home' ? game.homeScore : game.awayScore
    const state = winner === which ? 'won' : winner && winner !== 'tie' ? 'lost' : winner === 'tie' ? 'tied' : ''
    return (
      <button
        className={`pick-team ${state}`}
        disabled={final}
        onClick={() => onPick(game.id, pick === which ? null : which)}
        title={final ? 'Final' : `Pick ${team?.fullName ?? id} to win`}
      >
        <TeamLogo team={id} size={26} title={false} />
        <span className="pick-name">{team?.name ?? id}</span>
        {final && <span className="pick-score">{score}</span>}
      </button>
    )
  }

  return (
    <div className={`game-row ${final ? 'final' : ''} ${pick && !final ? 'picked' : ''}`}>
      <div className="game-meta">
        <span>{formatKickoff(game)}</span>
        {final ? (
          <span className="tag">Final{game.overtime ? '/OT' : ''}</span>
        ) : (
          <button className={`tie-btn ${pick === 'tie' ? 'on' : ''}`} onClick={() => onPick(game.id, pick === 'tie' ? null : 'tie')}>
            Tie
          </button>
        )}
      </div>
      <div className="game-teams">
        {side('away')}
        <span className="at">@</span>
        {side('home')}
      </div>
    </div>
  )
}

export function GamePicker({ games, picks, onPick, week, weeks, onWeek, firstOpenWeek }: Props) {
  const weekGames = games.filter((g) => g.gameType === 'REG' && g.week === week)
  const open = weekGames.filter((g) => !isFinal(g))
  const pickedHere = open.filter((g) => picks[g.id]).length

  return (
    <section className="panel game-picker">
      <div className="picker-head">
        <h2>Game Picker</h2>
        {pickedHere > 0 && (
          <button className="link-btn" onClick={() => open.forEach((g) => onPick(g.id, null))}>
            Clear week
          </button>
        )}
      </div>
      <div className="week-chips">
        {weeks.map((w) => (
          <button
            key={w}
            className={`week-chip ${w === week ? 'active' : ''} ${w < firstOpenWeek ? 'done' : ''}`}
            onClick={() => onWeek(w)}
          >
            {w}
          </button>
        ))}
      </div>
      <p className="picker-sub">
        Week {week}: {open.length ? `${pickedHere}/${open.length} remaining games picked` : 'all games final'}
      </p>
      <div className="game-list">
        {weekGames.map((g) => (
          <GameRow key={g.id} game={g} pick={picks[g.id]} onPick={onPick} />
        ))}
      </div>
    </section>
  )
}
