import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { HISTORY, INJURIES } from '../data/context'
import { TEAM_BY_ID } from '../data/teams'
import { favorite, fiveYear, spreadText, formatML, headToHead, impliedProbs, matchupNotes, ordinal, teamStats } from '../lib/matchup'
import { fetchWeekScoreboard, type LiveGame } from '../lib/espnLive'
import { sourcesDisagree, useEspnLine } from '../lib/lineCheck'
import { formatWLT, isFinal, type Standings } from '../lib/standings'
import { kickoffCT } from '../lib/time'
import { useIsPhone } from '../lib/useMediaQuery'
import { useLocalStorage } from '../lib/useLocalStorage'
import type { Game, InjuryEntry } from '../types'
import { LineDisagreement } from './LineCheck'
import { PickemPredictions } from './PickemPredictions'
import { started, type PredPick } from '../lib/pickemPredict'
import { TeamChip } from './TeamChip'
import { TeamLogo } from './TeamLogo'

interface Props {
  season: number
  games: Game[] // real games (no what-if picks)
  standings: Standings // real standings
  weeks: number[]
  currentWeek: number
  focusGame?: string // game to scroll to (opened from Home)
  onOpenGame?: (g: Game) => void // open a game in Game Day
  focusWeek?: number
}

type PickemPicks = Record<string, string> // game id -> team id

const pctText = (p: number) => `${Math.round(p * 100)}%`

function InjuryList({ team }: { team: string }) {
  const list = (INJURIES.teams[team] ?? []).filter((i) => i.status !== 'Questionable' || i.key)
  const [open, setOpen] = useState(false)
  if (!list.length) return <div className="inj-none">No significant injuries</div>
  const keyOnes = list.filter((i) => i.key).slice(0, 4)
  const preview = keyOnes.length ? keyOnes : list.slice(0, 3)
  const shown = open ? list : preview
  const rest = list.length - preview.length
  return (
    <div className="inj-list">
      {shown.map((i: InjuryEntry) => (
        <div key={i.name} className={`inj ${i.key ? 'key' : ''}`}>
          <span className={`inj-status ${i.status.toLowerCase()}`}>{i.status === 'Questionable' ? 'Q' : i.status}</span>
          <span className="inj-pos">{i.pos}</span>
          <span className="inj-name">{i.name}</span>
          <span className="inj-what">{i.injury}</span>
        </div>
      ))}
      {rest > 0 && (
        <button className="link-btn" onClick={() => setOpen((o) => !o)}>
          {open ? 'Show fewer' : `+${rest} more`}
        </button>
      )}
    </div>
  )
}

function TeamSide({
  id,
  game,
  standings,
  fav,
  prob,
  picked,
  result,
  onPick,
}: {
  id: string
  game: Game
  standings: Standings
  fav: boolean
  prob?: number
  picked: boolean
  result: 'won' | 'lost' | null
  onPick: () => void
}) {
  const team = TEAM_BY_ID.get(id)!
  const s = teamStats(id)
  const rec = standings.byId.get(id)?.record
  const home = game.home === id
  const ml = home ? game.homeMoneyline : game.awayMoneyline
  const final = isFinal(game)
  const mine = home ? game.homeScore : game.awayScore
  const theirs = home ? game.awayScore : game.homeScore
  // Finished games: tint the winner green and the loser red (ties stay neutral).
  const outcome = final && mine != null && theirs != null && mine !== theirs ? (mine > theirs ? 'game-won' : 'game-lost') : ''
  return (
    <div
      className={`pk-side ${fav ? 'fav' : ''} ${picked ? 'picked' : ''} ${result ?? ''} ${outcome}`}
      style={{ '--team': team.color } as CSSProperties}
    >
      {fav && <span className="fav-badge">FAVORED</span>}
      <div className="pk-team">
        <TeamLogo team={team} size={40} />
        <div>
          <div className="pk-name">
            <TeamChip teamId={id} label="name" size={16} />
          </div>
          <div className="muted small">
            {rec && formatWLT(rec)} · {home ? 'Home' : 'Away'}
          </div>
        </div>
        {final && <span className="pk-score">{home ? game.homeScore : game.awayScore}</span>}
      </div>
      <div className="pk-odds">
        <span>ML {formatML(ml)}</span>
        {prob !== undefined && <span>{pctText(prob)} to win</span>}
      </div>
      {s && (
        <div className="pk-ranks">
          <span title={`${s.ydsPg} yds/g`}>
            Off <b>#{s.rank.offense}</b>
          </span>
          <span title={`${s.ppg} ppg`}>
            Pts <b>#{s.rank.scoring}</b>
          </span>
          <span title={`${s.ydsAllowedPg} yds/g allowed`}>
            Def <b>#{s.rank.defense}</b>
          </span>
          <span title={`${s.papg} ppg allowed`}>
            Pts D <b>#{s.rank.scoringDefense}</b>
          </span>
        </div>
      )}
      <button className={`pk-pick ${picked ? 'on' : ''}`} onClick={onPick} disabled={final}>
        {picked ? (result === 'won' ? '✓ Correct' : result === 'lost' ? '✗ Missed' : '✓ Your pick') : final ? 'Final' : `Pick ${team.name}`}
      </button>
    </div>
  )
}

function GameCard({
  g,
  espn,
  focused,
  standings,
  pick,
  points,
  onPick,
  onOpen,
}: {
  g: Game
  espn?: LiveGame
  focused?: boolean
  standings: Standings
  pick?: string
  points?: number
  onPick: (team: string | null) => void
  onOpen?: () => void
}) {
  const fav = favorite(g)
  const probs = impliedProbs(g)
  const final = isFinal(g)
  const winner = final ? (g.homeScore! > g.awayScore! ? g.home : g.awayScore! > g.homeScore! ? g.away : null) : null
  const result = (id: string): 'won' | 'lost' | null => (final && pick === id ? (winner === id ? 'won' : 'lost') : null)
  const notes = matchupNotes(g.away, g.home)
  const h2h = headToHead(g.away, g.home)
  const fy = { away: fiveYear(g.away), home: fiveYear(g.home) }
  // Phones: the notes / history / injuries fold away so the pick buttons stay close together.
  const phone = useIsPhone()
  const [open, setOpen] = useState(false)
  const showDetails = !phone || open
  // Compare our line with ESPN's. Finished games only keep ESPN's line in the game summary,
  // so those are checked for upsets and close lines, where the sources are most likely to differ.
  const upset = !!(winner && fav && winner !== fav)
  const finalLine = useEspnLine(espn?.id, final && (upset || (g.spread != null && Math.abs(g.spread) <= 3)))
  const espnLine = final ? finalLine : espn?.line
  const disagree = !!espnLine && sourcesDisagree(g, espnLine)

  return (
    <article id={`pk-${g.id}`} className={`pk-card ${final ? 'final' : ''} ${focused ? 'focused' : ''}`}>
      <header className="pk-head">
        <span>
          {points != null && <span className="pk-conf">{points} pts</span>}
          {kickoffCT(g)}
        </span>
        <span className="pk-lines">
          <b>{spreadText(g)}</b>
          {g.total != null && <span>O/U {g.total}</span>}
          {final && <span className="tag">Final{g.overtime ? '/OT' : ''}</span>}
        </span>
      </header>

      {disagree && <LineDisagreement g={g} espnLine={espnLine!} winner={winner} />}

      {fav && probs && !final && (
        <div className="pk-suggest">
          Suggested pick: <TeamLogo team={fav} size={18} /> <b>{TEAM_BY_ID.get(fav)?.name}</b> (
          {pctText(fav === g.home ? probs.home : probs.away)} implied by the moneyline)
        </div>
      )}

      <div className="pk-sides">
        {(['away', 'home'] as const).map((side) => {
          const id = side === 'home' ? g.home : g.away
          return (
            <TeamSide
              key={id}
              id={id}
              game={g}
              standings={standings}
              fav={fav === id}
              prob={probs ? probs[side] : undefined}
              picked={pick === id}
              result={result(id)}
              onPick={() => onPick(pick === id ? null : id)}
            />
          )
        })}
      </div>

      {phone && (
        <button className="secondary pk-more" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          {open ? 'Hide matchup details ▴' : 'Matchup details: notes, history, injuries ▾'}
        </button>
      )}

      {showDetails && (
        <>
          <div className="pk-section">
            <div className="round-title">Good to know</div>
            <ul className="pk-notes">
              {notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
              {(['away', 'home'] as const).map((side) => {
                const id = side === 'home' ? g.home : g.away
                const s = teamStats(id)
                return (
                  s && (
                    <li key={side}>
                      <b>{TEAM_BY_ID.get(id)?.name}</b>: {ordinal(s.rank.offense)} offense ({s.ydsPg} yds/g), {ordinal(s.rank.defense)}{' '}
                      defense ({s.ydsAllowedPg} yds/g allowed), {s.turnoverDiff > 0 ? '+' : ''}
                      {s.turnoverDiff} turnovers
                    </li>
                  )
                )
              })}
            </ul>
          </div>

          <div className="pk-section pk-history">
            <div className="round-title">History (last 5 seasons)</div>
            <div className="pk-hist-grid">
              {(['away', 'home'] as const).map((side) => {
                const id = side === 'home' ? g.home : g.away
                const f = fy[side]
                return (
                  f && (
                    <div key={side}>
                      <b>{id}</b> {f.w}-{f.l}
                      {f.t ? `-${f.t}` : ''} · {f.playoffs} playoff trip{f.playoffs === 1 ? '' : 's'}
                      {f.titles ? ` · ${f.titles} title${f.titles > 1 ? 's' : ''}` : ''} · best: {f.bestFinish}
                    </div>
                  )
                )
              })}
              <div>
                <b>Head-to-head:</b>{' '}
                {h2h.aWins + h2h.bWins + h2h.ties === 0
                  ? `no meetings since ${HISTORY.seasons[0]}`
                  : `${g.away} ${h2h.aWins}-${h2h.bWins}${h2h.ties ? `-${h2h.ties}` : ''} vs ${g.home}`}
                {h2h.last && ` · last: ${h2h.last.season}, ${g.away} ${h2h.last.aScore}-${h2h.last.bScore}`}
              </div>
            </div>
          </div>

          <div className="pk-section">
            <div className="round-title">Injuries (Week {INJURIES.week} report)</div>
            <div className="pk-inj-grid">
              {[g.away, g.home].map((id) => (
                <div key={id}>
                  <div className="pk-inj-team">
                    <TeamLogo team={id} size={16} /> {id}
                  </div>
                  <InjuryList team={id} />
                </div>
              ))}
            </div>
          </div>
        </>
      )}
      {onOpen && (
        <button className="link-btn pk-open" onClick={onOpen}>
          {final ? 'Box score, drives & highlights in Game Day ›' : 'Open in Game Day ›'}
        </button>
      )}
    </article>
  )
}

export function PickemView({ season, games, standings, weeks, currentWeek, focusGame, focusWeek, onOpenGame }: Props) {
  const [week, setWeek] = useState(focusWeek ?? currentWeek)
  // Opened from Home with a game: scroll to its card and highlight it.
  useEffect(() => {
    if (!focusGame) return
    requestAnimationFrame(() => document.getElementById(`pk-${focusGame}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }, [focusGame])
  const [picks, setPicks] = useLocalStorage<PickemPicks>(`nflv.pickem.${season}`, {})
  // Confidence points per game, filled in when a prediction preset is copied over.
  const [points, setPoints] = useLocalStorage<Record<string, number>>(`nflv.pickem.pts.${season}`, {})
  // Sub tab: your picks (the normal view) or the preset predictions. Opening a game always shows the picks.
  const [savedSub, setSub] = useLocalStorage<'picks' | 'predictions'>('nflv.pickem.sub', 'picks')
  const sub = focusGame ? 'picks' : savedSub
  // ESPN's schedule for the week shown (its betting line, for the source check).
  const [espn, setEspn] = useState<{ week: number; games: LiveGame[] } | null>(null)
  useEffect(() => {
    const ctrl = new AbortController()
    fetchWeekScoreboard(season, week, ctrl.signal)
      .then((b) => setEspn({ week, games: b.games }))
      .catch(() => {})
    return () => ctrl.abort()
  }, [season, week])
  const espnByTeams = useMemo(
    () => new Map((espn?.week === week ? espn.games : []).map((x) => [`${x.away.team}@${x.home.team}`, x])),
    [espn, week],
  )
  const weekGames = games
    .filter((g) => g.gameType === 'REG' && g.week === week)
    .sort((a, b) => Number(isFinal(a)) - Number(isFinal(b)) || (a.gameday + a.gametime).localeCompare(b.gameday + b.gametime))

  // Season record across every finished game you picked.
  let right = 0
  let wrong = 0
  for (const g of games) {
    const p = picks[g.id]
    if (!p || !isFinal(g) || g.homeScore === g.awayScore) continue
    const winner = g.homeScore! > g.awayScore! ? g.home : g.away
    if (winner === p) right++
    else wrong++
  }

  const setPick = (id: string, team: string | null) =>
    setPicks((prev) => {
      const next = { ...prev }
      if (team) next[id] = team
      else delete next[id]
      return next
    })

  /** Copy a preset's picks and points into My picks, for games that haven't kicked off. Returns how many. */
  const copyPreset = (list: PredPick[]) => {
    const open = list.filter((p) => {
      const g = games.find((x) => x.id === p.gameId)
      return g && !started(g)
    })
    setPicks((prev) => ({ ...prev, ...Object.fromEntries(open.map((p) => [p.gameId, p.team])) }))
    setPoints((prev) => ({ ...prev, ...Object.fromEntries(open.map((p) => [p.gameId, p.points])) }))
    return open.length
  }

  const pickFavorites = () =>
    setPicks((prev) => {
      const next = { ...prev }
      for (const g of weekGames) {
        const f = favorite(g)
        if (f && !isFinal(g)) next[g.id] = f
      }
      return next
    })

  return (
    <div className="pickem">
      <div className="gd-viewtoggle pk-subtabs" role="tablist">
        <button role="tab" aria-selected={sub === 'picks'} className={sub === 'picks' ? 'on' : ''} onClick={() => setSub('picks')}>
          My picks
        </button>
        <button
          role="tab"
          aria-selected={sub === 'predictions'}
          className={sub === 'predictions' ? 'on' : ''}
          onClick={() => setSub('predictions')}
        >
          Predictions
        </button>
      </div>
      <section className="panel pk-toolbar">
        <div className="gp-head">
          <button className="icon-btn" disabled={week <= weeks[0]} onClick={() => setWeek(week - 1)} aria-label="Previous week">
            ‹
          </button>
          <select value={week} onChange={(e) => setWeek(Number(e.target.value))}>
            {weeks.map((w) => (
              <option key={w} value={w}>
                Week {w}
              </option>
            ))}
          </select>
          <button className="icon-btn" disabled={week >= weeks.at(-1)!} onClick={() => setWeek(week + 1)} aria-label="Next week">
            ›
          </button>
          {sub === 'picks' && (
            <>
              <span className="pk-record">
                Your pick’em record:{' '}
                <b>
                  {right}-{wrong}
                </b>
                {right + wrong > 0 && <span className="muted"> ({Math.round((right / (right + wrong)) * 100)}%)</span>}
              </span>
              <div className="btn-row" style={{ marginLeft: 'auto' }}>
                <button onClick={pickFavorites}>Pick all favorites</button>
                <button
                  className="secondary"
                  onClick={() => {
                    weekGames.forEach((g) => !isFinal(g) && setPick(g.id, null))
                    setPoints((prev) => {
                      const next = { ...prev }
                      for (const g of weekGames) if (!isFinal(g)) delete next[g.id]
                      return next
                    })
                  }}
                >
                  Clear week
                </button>
              </div>
            </>
          )}
        </div>
        {sub === 'picks' && (
          <p className="muted small">
            Lines and moneylines from nflverse (consensus sportsbook odds). The favored team is highlighted; suggested picks follow the
            betting favorite. Team ranks are this season’s yards per game (offense/defense) and points per game.
          </p>
        )}
      </section>

      {sub === 'predictions' ? (
        <PickemPredictions
          season={season}
          games={games}
          weeks={weeks}
          week={week}
          currentWeek={currentWeek}
          onOpenGame={onOpenGame}
          onCopy={copyPreset}
          onShowPicks={() => setSub('picks')}
        />
      ) : (
        <div className="pk-grid">
          {weekGames.map((g) => (
            <GameCard
              key={g.id}
              g={g}
              espn={espnByTeams.get(`${g.away}@${g.home}`)}
              focused={g.id === focusGame}
              standings={standings}
              pick={picks[g.id]}
              points={points[g.id]}
              onPick={(t) => setPick(g.id, t)}
              onOpen={onOpenGame && (() => onOpenGame(g))}
            />
          ))}
        </div>
      )}
    </div>
  )
}
