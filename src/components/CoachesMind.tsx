// Coaches Mind (Game Day): the next play call predicted from the situation and
// the offense's calling pattern, drawn on a field, plus how those predictions
// did on every play of this game so far.

import { useMemo } from 'react'
import { TEAM_BY_ID } from '../data/teams'
import {
  CALL_LABEL,
  GROUP_LABEL,
  PLAY_CALLING,
  PLAY_MODEL,
  gradeGame,
  needs,
  nextSnap,
  type CallGroup,
  type CallType,
  type GameIds,
  type GradedPlay,
  type NextUp,
} from '../lib/coachesMind'
import { GAME_WEATHER } from '../data/context'
import type { Drive, LiveGame } from '../lib/espnLive'
import type { Game } from '../types'
import { TeamLogo } from './TeamLogo'

const pct = (x: number) => `${Math.round(x * 100)}%`
const CALL_ORDER: CallType[] = ['run', 'passShort', 'passDeep', 'punt', 'fg', 'kneel', 'spike']

function useMind(game: LiveGame, drives: Drive[], ours?: Game) {
  // The pregame line and the wind feed the trained models (wind is only known after the game, or 0 indoors).
  const wind = game.indoor ? 0 : ours ? (GAME_WEATHER.games[ours.id]?.wind ?? null) : null
  const ids: GameIds = {
    away: game.away.team,
    home: game.home.team,
    awayEspn: game.away.espnId,
    homeEspn: game.home.espnId,
    spread: ours?.spread ?? 0,
    wind,
  }
  const { graded, state } = useMemo(() => gradeGame(drives, ids), [drives, ids.away, ids.home, ids.spread, ids.wind]) // eslint-disable-line react-hooks/exhaustive-deps
  const next = useMemo(() => nextSnap(drives, game, ids, state), [drives, game, state]) // eslint-disable-line react-hooks/exhaustive-deps
  return { graded, next }
}

/** The second most likely call group, for "· Run 30%". */
const runnerUp = (groups: Record<CallGroup, number>, top: CallGroup) =>
  (Object.entries(groups) as [CallGroup, number][]).filter(([g]) => g !== top).sort((a, b) => b[1] - a[1])[0]

function Record({ graded }: { graded: GradedPlay[] }) {
  if (!graded.length) return <span className="muted small">No plays to grade yet.</span>
  const right = graded.filter((g) => g.correct).length
  const crit = graded.filter((g) => g.critical)
  const critRight = crit.filter((g) => g.correct).length
  return (
    <span className="cm-record">
      Called <b>{right}</b> of {graded.length} plays right ({pct(right / graded.length)})
      {crit.length > 0 && (
        <>
          {' '}
          · critical plays <b>{critRight}</b>/{crit.length}
        </>
      )}
    </span>
  )
}

/** Horizontal field, offense always going right. Arrows show run and pass options, weighted by probability. */
function Field({ n }: { n: NextUp }) {
  const W = 600
  const H = 200
  const x = (yd: number) => 30 + (yd / 100) * (W - 60) // yd 0 = own goal line
  const ball = 100 - n.s.yardsToEndzone
  const toGain = Math.min(100, ball + n.s.distance)
  const team = TEAM_BY_ID.get(n.offense)
  const { probs, runDir, passDir } = n.pred
  const lanes = { left: 50, middle: 100, right: 150 }
  const arrow = (yards: number, lane: keyof typeof lanes, w: number, color: string, key: string) => {
    if (w < 0.01) return null
    const x2 = x(Math.min(100, ball + yards))
    const y2 = lanes[lane]
    return (
      <g key={key} opacity={0.25 + Math.min(0.75, w * 3)}>
        <path
          d={`M ${x(ball)} 100 Q ${(x(ball) + x2) / 2} ${(100 + y2) / 2 - 18} ${x2} ${y2}`}
          fill="none"
          stroke={color}
          strokeWidth={2 + w * 22}
          strokeLinecap="round"
        />
        <circle cx={x2} cy={y2} r={3 + w * 10} fill={color} />
      </g>
    )
  }
  const short = Math.min(8, n.s.yardsToEndzone)
  const deep = Math.min(25, n.s.yardsToEndzone)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="cm-field" role="img" aria-label={`${n.spotText}: predicted plays`}>
      <rect x={0} y={0} width={W} height={H} rx={8} className="cm-turf" />
      <rect x={x(100)} y={0} width={30} height={H} className="cm-endzone" />
      <rect x={0} y={0} width={30} height={H} className="cm-endzone own" />
      {Array.from({ length: 9 }, (_, i) => (i + 1) * 10).map((yd) => (
        <g key={yd}>
          <line x1={x(yd)} x2={x(yd)} y1={0} y2={H} className="cm-yardline" />
          <text x={x(yd)} y={H - 6} className="cm-yardnum">
            {yd <= 50 ? yd : 100 - yd}
          </text>
        </g>
      ))}
      <line x1={x(toGain)} x2={x(toGain)} y1={0} y2={H} className="cm-togain" />
      {(['left', 'middle', 'right'] as const).map((l) => arrow(3, l, probs.run * runDir[l], '#34d399', `r${l}`))}
      {(['left', 'middle', 'right'] as const).map((l) => arrow(short, l, probs.passShort * passDir[l], '#60a5fa', `s${l}`))}
      {(['left', 'middle', 'right'] as const).map((l) => arrow(deep, l, probs.passDeep * passDir[l], '#a78bfa', `d${l}`))}
      <circle cx={x(ball)} cy={100} r={9} fill={team?.color ?? '#f5c542'} stroke="#fff" strokeWidth={2} />
      <text x={x(ball)} y={20} className="cm-ballnum">
        {n.offense} ball
      </text>
    </svg>
  )
}

function Bars({ n }: { n: NextUp }) {
  const rows = CALL_ORDER.map((c) => ({ c, p: n.pred.probs[c] }))
    .filter((r) => r.p >= 0.01)
    .sort((a, b) => b.p - a.p)
  return (
    <div className="cm-bars">
      {rows.map(({ c, p }) => (
        <div key={c} className={`cm-bar ${c === n.pred.top ? 'top' : ''}`}>
          <span className="cm-bar-label">{CALL_LABEL[c]}</span>
          <span className="cm-bar-track">
            <span className={`cm-bar-fill ${c}`} style={{ width: pct(p) }} />
          </span>
          <b>{pct(p)}</b>
        </div>
      ))}
    </div>
  )
}

function Situation({ n, game }: { n: NextUp; game: LiveGame }) {
  return (
    <div className="cm-sit">
      <TeamLogo team={n.offense} size={28} />
      <div>
        <div className="cm-sit-main">{n.spotText || `${n.s.down} & ${n.s.distance}`}</div>
        <div className="muted small">
          {game.detail} · {game.away.team} {game.away.score} – {game.home.team} {game.home.score}
        </div>
      </div>
    </div>
  )
}

function Pattern({ team }: { team: string }) {
  const t = PLAY_CALLING.teams[team]
  if (!t) return null
  const sign = (x: number) => `${x > 0 ? '+' : ''}${Math.round(x * 100)}`
  return (
    <div className="cm-block">
      <div className="cm-head">
        {team} calling pattern{t.coach ? ` · ${t.coach}` : ''}
      </div>
      <div className="cm-chips">
        <span title="Pass rate over expected, from nflverse's expected-pass model">Pass over expected {sign(t.proe)}%</span>
        {t.proeByDown.slice(0, 3).map((v, i) => (
          <span key={i}>
            {['1st', '2nd', '3rd'][i]} down {sign(v)}%
          </span>
        ))}
        <span>Early-down pass {pct(t.earlyPassRate)}</span>
        <span>Red zone pass {pct(t.redZonePassRate)}</span>
        <span>Deep shots {pct(t.deepRate)}</span>
        {t.fourthGoRate != null && <span>Go on 4th & short {pct(t.fourthGoRate)}</span>}
        <span>Shotgun {pct(t.shotgun)}</span>
        {t.noHuddle >= 0.05 && <span>No-huddle {pct(t.noHuddle)}</span>}
      </div>
      <div className="cm-people">
        {t.rushers.length > 0 && (
          <div>
            <span className="muted small">Carries (last 6 wks): </span>
            {t.rushers.map((r) => `${r.name} ${pct(r.share)}`).join(' · ')}
          </div>
        )}
        {t.targets.length > 0 && (
          <div>
            <span className="muted small">Targets: </span>
            {t.targets.map((r) => `${r.name} ${pct(r.share)}`).join(' · ')}
          </div>
        )}
      </div>
    </div>
  )
}

function CriticalList({ graded, limit }: { graded: GradedPlay[]; limit: number }) {
  const crit = graded
    .filter((g) => g.critical)
    .slice(-limit)
    .reverse()
  if (!crit.length) return <p className="muted small">No critical plays yet (3rd and 4th downs, red zone, two-minute drill).</p>
  return (
    <ul className="cm-crit">
      {crit.map((g) => (
        <li key={g.play.id} className={g.correct ? 'right' : 'wrong'}>
          <span className="cm-mark">{g.correct ? '✓' : '✗'}</span>
          <span className="cm-crit-body">
            <span className="cm-crit-head">
              <TeamLogo team={g.offense} size={14} /> {g.play.start?.text} · <span className="muted">{g.why}</span>
            </span>
            <span className="small">
              Predicted <b>{GROUP_LABEL[g.pred.topGroup]}</b> ({pct(g.pred.groups[g.pred.topGroup])}) · Called{' '}
              <b>{GROUP_LABEL[groupOfCall(g.actual)]}</b>
            </span>
          </span>
        </li>
      ))}
    </ul>
  )
}
const groupOfCall = (c: CallType): CallGroup => (c === 'passShort' || c === 'passDeep' ? 'pass' : c)

const bt = PLAY_MODEL.backtest
const SOURCE_NOTE = `Predictions come from models trained on ${PLAY_MODEL.plays.toLocaleString()} NFL plays (nflverse play-by-play ${PLAY_MODEL.trainedOn}): go-for-it/punt/kick on 4th down, pass vs run and deep vs short on every down. They weigh down, distance, field position and kicking range, score, clock and win probability, the pregame line and wind; each offense’s ${PLAY_CALLING.teamSeason} calling pattern (pass rate over expected, deep shots, 4th-down aggressiveness) and what’s been working for it (EPA per pass and per run); the defense’s weak spot; the QB in the game and how he’s played, including backups; and how pass-heavy this game has been. Tested on ${bt.season} weeks ${bt.weeks} without seeing them: ${pct(bt.acc)} of calls right (${pct(bt.fourthAcc)} on 4th down), vs ${pct(bt.oldAcc)} (${pct(bt.oldFourthAcc)}) for the situation table alone. Live situation and plays from ESPN. A model, not inside information.`

/** Condensed box for the game details: next call, record and recent critical plays. */
export function CoachesMindBox({ game, drives, ours, onOpen }: { game: LiveGame; drives: Drive[]; ours?: Game; onOpen: () => void }) {
  const { graded, next } = useMind(game, drives, ours)
  const alt = next && runnerUp(next.pred.groups, next.pred.topGroup)
  return (
    <section className="panel cm-box">
      <div className="cm-box-head">
        <h2 className="caps">🧠 Coaches Mind</h2>
        <button className="cm-enter" onClick={onOpen}>
          Enter Coaches Mind ›
        </button>
      </div>
      {next ? (
        <div className="cm-box-next">
          <TeamLogo team={next.offense} size={20} />
          <span>
            {next.spotText}: <b>{CALL_LABEL[next.pred.top]}</b> {pct(next.pred.probs[next.pred.top])}
            <span className="muted"> · {alt && `${GROUP_LABEL[alt[0]]} ${pct(alt[1])}`}</span>
          </span>
        </div>
      ) : (
        <p className="muted small">
          {game.state === 'pre'
            ? 'Predictions start at kickoff.'
            : game.state === 'post'
              ? 'Game over: how the predictions did.'
              : 'Waiting for the next snap…'}
        </p>
      )}
      <Record graded={graded} />
      <CriticalList graded={graded} limit={3} />
    </section>
  )
}

/** The full Coaches Mind view. */
export function CoachesMindFull({
  game,
  drives,
  ours,
  homeWinProb,
  onClose,
}: {
  game: LiveGame
  drives: Drive[]
  ours?: Game
  homeWinProb: number | null
  onClose: () => void
}) {
  const { graded, next } = useMind(game, drives, ours)
  const offense = next?.offense ?? graded.at(-1)?.offense ?? game.away.team
  return (
    <div className="cm-full">
      <div className="cm-full-head">
        <button className="secondary" onClick={onClose}>
          ← Back to game
        </button>
        <h2>🧠 Coaches Mind</h2>
      </div>

      {next ? (
        <section className="panel">
          <Situation n={next} game={game} />
          <Field n={next} />
          <div className="cm-legend small">
            <span className="run">● Run</span> <span className="short">● Short pass</span> <span className="deep">● Deep pass</span>
            <span className="muted"> · thicker = more likely · yellow line = line to gain</span>
          </div>
          <div className="cm-grid">
            <div className="cm-block">
              <div className="cm-head">Next play prediction</div>
              <Bars n={next} />
              <ul className="cm-reasons">
                {next.pred.reasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </div>
            <div className="cm-block">
              <div className="cm-head">What needs to happen</div>
              <ul className="cm-needs">
                {needs(next, homeWinProb, game.home.team).map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      ) : (
        <section className="panel">
          <p className="muted">
            {game.state === 'pre'
              ? 'The prediction appears once the game kicks off. Here is how each offense calls plays this season.'
              : game.state === 'post'
                ? 'This game is over. Below is how Coaches Mind did on every play.'
                : 'Waiting for the next snap…'}
          </p>
        </section>
      )}

      <section className="panel">
        <Pattern team={offense} />
        <Pattern team={offense === game.home.team ? game.away.team : game.home.team} />
      </section>

      <section className="panel">
        <div className="cm-head">Prediction record this game</div>
        <Record graded={graded} />
        <CriticalList graded={graded} limit={12} />
      </section>

      <p className="muted small cm-source">{SOURCE_NOTE}</p>
    </div>
  )
}
