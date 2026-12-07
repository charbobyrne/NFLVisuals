// ENDZONE: every game in the current window on one screen, for busy days like
// Sunday afternoon. Red-zone and close games float to the top; tap a game to
// open it.

import { TEAM_BY_ID } from '../data/teams'
import type { LiveGame } from '../lib/espnLive'
import { dayTimeCT } from '../lib/time'
import { TeamLogo } from './TeamLogo'

/** Higher = more worth watching right now. */
function urgency(g: LiveGame) {
  if (g.state === 'post') return -100
  if (g.state === 'pre') return -50
  const margin = Math.abs(g.home.score - g.away.score)
  return (g.isRedZone ? 100 : 0) + (g.period >= 4 ? 20 : 0) - Math.min(margin, 28)
}

function Tile({ g, onOpen }: { g: LiveGame; onOpen: () => void }) {
  const live = g.state === 'in'
  const wp = g.homeWinProb
  const side = (t: LiveGame['home']) => {
    const lead = g.state !== 'pre' && t.score > (t === g.home ? g.away.score : g.home.score)
    return (
      <div className={`ez-team ${lead ? 'lead' : ''} ${g.state === 'post' && !lead ? 'lost' : ''}`}>
        <TeamLogo team={t.team} size={24} />
        <span className="ez-abbr">{t.team}</span>
        {live && g.possession === t.team && (
          <span className="ez-ball" title="Has the ball">
            🏈
          </span>
        )}
        <span className="ez-score">{g.state === 'pre' ? '' : t.score}</span>
      </div>
    )
  }
  const ballX = g.yardsToEndzone != null && g.possession ? 100 - g.yardsToEndzone : null
  // Draw the field from the possession team's direction: home attacks right, away attacks left.
  const pos = ballX == null ? null : g.possession === g.home.team ? ballX : 100 - ballX
  return (
    <button className={`ez-tile ${g.state} ${live && g.isRedZone ? 'redzone' : ''}`} onClick={onOpen}>
      <div className="ez-top">
        <span className={live ? 'ez-clock' : ''}>{g.state === 'pre' ? dayTimeCT(g.date) : g.detail}</span>
        {live && g.isRedZone && <span className="ez-rz">RED ZONE</span>}
        {!live && g.broadcast && <span className="muted">{g.broadcast}</span>}
      </div>
      {side(g.away)}
      {side(g.home)}
      {live && (
        <>
          <div className="ez-dd">{g.downDistance ?? '—'}</div>
          {pos != null && (
            <div className="ez-field" aria-hidden="true">
              <span className="ez-ez left" />
              <span className="ez-ez right" />
              <span className="ez-mark" style={{ left: `${pos}%`, borderColor: TEAM_BY_ID.get(g.possession!)?.color }} />
            </div>
          )}
        </>
      )}
      {wp != null && g.state !== 'pre' && (
        <div className="ez-wp" title={`Win probability: ${g.home.team} ${Math.round(wp * 100)}%`}>
          <span className="ez-wp-bar">
            <span style={{ width: `${Math.round((1 - wp) * 100)}%`, background: TEAM_BY_ID.get(g.away.team)?.color }} />
            <span style={{ width: `${Math.round(wp * 100)}%`, background: TEAM_BY_ID.get(g.home.team)?.color }} />
          </span>
          <span className="ez-wp-txt">
            {g.away.team} {Math.round((1 - wp) * 100)}% · {g.home.team} {Math.round(wp * 100)}%
          </span>
        </div>
      )}
      {live && g.lastPlay && <div className="ez-last">{g.lastPlay}</div>}
    </button>
  )
}

export function Endzone({ games, onOpen }: { games: LiveGame[]; onOpen: (id: string) => void }) {
  const list = [...games].sort((a, b) => urgency(b) - urgency(a) || a.date.localeCompare(b.date))
  const live = games.filter((g) => g.state === 'in').length
  const rz = games.filter((g) => g.state === 'in' && g.isRedZone).length
  return (
    <section className="ez">
      <div className="ez-head">
        <h2>
          ENDZONE <span className="muted small">every game at once</span>
        </h2>
        <span className="muted small">
          {live} live{rz ? ` · ${rz} in the red zone` : ''} · red-zone and close games first · tap a game to open it
        </span>
      </div>
      <div className="ez-grid">
        {list.map((g) => (
          <Tile key={g.id} g={g} onOpen={() => onOpen(g.id)} />
        ))}
      </div>
    </section>
  )
}
