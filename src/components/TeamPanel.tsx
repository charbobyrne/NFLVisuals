import { useEffect } from 'react'
import { TEAM_BY_ID } from '../data/teams'
import { GOAL_LABEL, type Goal, type TeamClinch } from '../lib/clinching'
import { conferenceRanking, formatWLT, isFinal, type Standings } from '../lib/standings'
import type { Game, GamePick, GamePicks } from '../types'
import { TeamChip } from './TeamChip'
import { TeamLogo } from './TeamLogo'
import { dateCT, kickoffCT, kickoffDate, timeCT } from '../lib/time'

interface Props {
  teamId: string
  onClose: () => void
  /** Open a finished game in Game Day. */
  onOpenGame: (g: Game) => void
  games: Game[] // real games (no picks applied)
  picks: GamePicks
  onPick: (gameId: string, pick: GamePick | null) => void
  standings: Standings // with picks applied
  clinch: Map<string, TeamClinch>
}

const shortDate = (g: Game) => dateCT(kickoffDate(g), { month: 'short', day: 'numeric' })

/** Slide-in panel: a team's remaining schedule (with W/L/T picks) and results so far. */
export function TeamPanel({ teamId, onClose, onOpenGame, games, picks, onPick, standings, clinch }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const team = TEAM_BY_ID.get(teamId)
  const me = standings.byId.get(teamId)
  if (!team || !me) return null

  const mine = games.filter((g) => g.gameType === 'REG' && (g.home === teamId || g.away === teamId)).sort((a, b) => a.week - b.week)
  const remaining = mine.filter((g) => !isFinal(g))
  const played = mine.filter(isFinal)
  const rank = conferenceRanking(standings, team.conference).find((s) => s.standing.team.id === teamId)
  const c = clinch.get(teamId)
  const homeLeft = remaining.filter((g) => g.home === teamId).length

  // Pick from this team's point of view.
  const myPick = (g: Game): 'W' | 'L' | 'T' | null => {
    const p = picks[g.id]
    if (!p) return null
    if (p === 'tie') return 'T'
    return (p === 'home') === (g.home === teamId) ? 'W' : 'L'
  }
  const setMyPick = (g: Game, r: 'W' | 'L' | 'T') => {
    if (myPick(g) === r) return onPick(g.id, null)
    if (r === 'T') return onPick(g.id, 'tie')
    const iAmHome = g.home === teamId
    onPick(g.id, (r === 'W') === iAmHome ? 'home' : 'away')
  }

  return (
    <div className="tp-backdrop" onClick={onClose}>
      <aside className="team-panel" onClick={(e) => e.stopPropagation()} style={{ borderTopColor: team.color }}>
        <button className="tp-close" onClick={onClose} aria-label="Close">
          ×
        </button>
        <header className="tp-header">
          <TeamLogo team={team} size={56} />
          <div>
            <h2>{team.fullName}</h2>
            <div className="tp-meta">
              <strong>{formatWLT(me.record)}</strong> · Div {formatWLT(me.divRecord)} · Conf {formatWLT(me.confRecord)}
            </div>
            <div className="tp-meta muted">
              {rank && rank.seed <= 7
                ? `#${rank.seed} seed${rank.divisionWinner ? ` · ${team.conference} ${team.division} leader` : ' · Wild Card'}`
                : rank
                  ? `${rank.seed}th in the ${team.conference}`
                  : ''}
            </div>
          </div>
        </header>

        {c && (
          <div className="tp-status">
            {(['topSeed', 'division', 'playoffs'] as Goal[]).map((goal) => (
              <span key={goal} className={`pill pill-${c.status[goal]}`}>
                {GOAL_LABEL[goal]}: {c.status[goal] === 'eliminated' ? 'out' : c.status[goal]}
              </span>
            ))}
          </div>
        )}

        <h3 className="tp-section">
          Remaining games{' '}
          <span className="muted">
            ({remaining.length} · {homeLeft} home, {remaining.length - homeLeft} away)
          </span>
        </h3>
        {remaining.length === 0 && <p className="muted small">Regular season complete.</p>}
        <div className="tp-games">
          {remaining.map((g) => {
            const home = g.home === teamId
            const opp = home ? g.away : g.home
            const oppRec = standings.byId.get(opp)?.record
            const pick = myPick(g)
            return (
              <div key={g.id} className="tp-game">
                <span className="tp-week">Wk {g.week}</span>
                <span className="tp-date" title={kickoffCT(g)}>
                  {shortDate(g)}
                  <span className="tp-time">{timeCT(kickoffDate(g), false)}</span>
                </span>
                <span className={`ha ${home ? 'home' : 'away'}`}>{home ? 'HOME' : 'AWAY'}</span>
                <span className="tp-vs">{home ? 'vs' : '@'}</span>
                <TeamChip teamId={opp} label="name" size={22} />
                <span className="tp-opp-rec">{oppRec && formatWLT(oppRec)}</span>
                <span className="tp-pick">
                  {(['W', 'L', 'T'] as const).map((r) => (
                    <button key={r} className={`wlt ${r} ${pick === r ? 'on' : ''}`} onClick={() => setMyPick(g, r)}>
                      {r}
                    </button>
                  ))}
                </span>
              </div>
            )
          })}
        </div>

        <h3 className="tp-section">
          Results <span className="muted">· tap a game to open it in Game Day</span>
        </h3>
        <div className="tp-games">
          {played.map((g) => {
            const home = g.home === teamId
            const opp = home ? g.away : g.home
            const ours = home ? g.homeScore! : g.awayScore!
            const theirs = home ? g.awayScore! : g.homeScore!
            const r = ours > theirs ? 'W' : ours < theirs ? 'L' : 'T'
            return (
              <div
                key={g.id}
                className="tp-game played clickable"
                role="button"
                tabIndex={0}
                title="Open this game in Game Day"
                onClick={() => onOpenGame(g)}
                onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onOpenGame(g))}
              >
                <span className="tp-week">Wk {g.week}</span>
                <span className="tp-date">{shortDate(g)}</span>
                <span className={`ha ${home ? 'home' : 'away'}`}>{home ? 'HOME' : 'AWAY'}</span>
                <span className="tp-vs">{home ? 'vs' : '@'}</span>
                <TeamChip teamId={opp} label="name" size={22} />
                <span className={`tp-result ${r}`}>
                  {r} {ours}-{theirs}
                  {g.overtime ? ' OT' : ''}
                </span>
                <span className="tp-open" aria-hidden="true">
                  ›
                </span>
              </div>
            )
          })}
        </div>
      </aside>
    </div>
  )
}
