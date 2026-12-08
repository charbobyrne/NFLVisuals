import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { TEAM_BY_ID } from '../data/teams'
import {
  PRESETS,
  buildPicks,
  pickNotes,
  pickStatus,
  readWeek,
  scoreWeek,
  started,
  suggestMoves,
  type GameRead,
  type PredPick,
  type PresetId,
} from '../lib/pickemPredict'
import { isFinal } from '../lib/standings'
import { dateTimeCT, kickoffCT } from '../lib/time'
import { useLocalStorage } from '../lib/useLocalStorage'
import type { Game } from '../types'
import { TeamChip } from './TeamChip'
import { TeamLogo } from './TeamLogo'

type WeekPicks = Record<PresetId, PredPick[]>
/** Orders locked the first time a week was opened, by week. */
type Locked = Record<string, { at: number; picks: WeekPicks }>

const allPresets = (reads: GameRead[]) => Object.fromEntries(PRESETS.map((p) => [p.id, buildPicks(p.id, reads)])) as WeekPicks

/** A stored order still matches the week (same games). */
const fits = (w: { picks: WeekPicks } | undefined, reads: GameRead[]) =>
  !!w && PRESETS.every((p) => w.picks[p.id]?.length === reads.length && w.picks[p.id].every((x) => reads.some((r) => r.g.id === x.gameId)))

const STATUS_LABEL = { won: '✓', lost: '✗', tie: 'Tie', live: 'Live', pending: '' }

export function PickemPredictions({
  season,
  games,
  weeks,
  week,
  currentWeek,
  onOpenGame,
  onCopy,
  onShowPicks,
}: {
  season: number
  games: Game[]
  weeks: number[]
  week: number
  currentWeek: number
  onOpenGame?: (g: Game) => void
  onCopy: (picks: PredPick[]) => number
  onShowPicks: () => void
}) {
  const [preset, setPreset] = useLocalStorage<PresetId>('nflv.pkpred.preset', 'safe')
  const [locked, setLocked] = useLocalStorage<Locked>(`nflv.pkpred.${season}`, {})
  const byId = useMemo(() => new Map(games.map((g) => [g.id, g])), [games])
  const reads = useMemo(() => readWeek(games, week), [games, week])
  const fresh = useMemo(() => allPresets(reads), [reads])
  const lock = fits(locked[week], reads) ? locked[week] : null
  const allFinal = reads.length > 0 && reads.every((r) => isFinal(r.g))

  // Lock this week's orders the first time it's opened (unless it's already over).
  useEffect(() => {
    if (lock || !reads.length || allFinal) return
    setLocked((prev) => ({ ...prev, [week]: { at: Date.now(), picks: fresh } }))
  }, [lock, reads.length, allFinal, week, fresh, setLocked])

  const weekPicks = lock?.picks ?? fresh
  const picks = weekPicks[preset]
  const moves = useMemo(() => (lock ? suggestMoves(preset, lock.picks[preset], reads) : []), [lock, preset, reads])
  const moveBy = new Map(moves.map((m) => [m.gameId, m]))
  const readBy = new Map(reads.map((r) => [r.g.id, r]))

  // Every preset's score, this week and for the season so far.
  const table = useMemo(() => {
    const rows = PRESETS.map((p) => ({ id: p.id, week: scoreWeek(weekPicks[p.id], byId), season: 0, weeks: 0, best: 0, through: 0 }))
    for (const w of weeks) {
      if (w > currentWeek) break
      const r = w === week ? reads : readWeek(games, w)
      if (!r.some((x) => isFinal(x.g))) continue
      const wp = fits(locked[w], r) ? locked[w].picks : w === week ? weekPicks : allPresets(r)
      const scores = rows.map((row) => scoreWeek(wp[row.id], byId).earned)
      const top = Math.max(...scores)
      rows.forEach((row, i) => {
        row.through = w
        row.season += scores[i]
        row.weeks++
        if (scores[i] === top) row.best++
      })
    }
    return rows
  }, [weeks, currentWeek, week, reads, games, locked, weekPicks, byId])
  const leader = Math.max(...table.map((t) => t.season))

  const sel = PRESETS.find((p) => p.id === preset)!
  const score = scoreWeek(picks, byId)
  const [copied, setCopied] = useState<string | null>(null)
  const openCount = picks.filter((p) => !started(byId.get(p.gameId)!)).length
  const copyToMine = () => {
    const n = onCopy(picks)
    setCopied(
      `${sel.label} copied to My picks: ${n} game${n === 1 ? '' : 's'}${n < picks.length ? ' (games already started were left as they were)' : ''}.`,
    )
  }
  // Plain list for entering picks on another site (CBS, ESPN, Yahoo...).
  const copyText = async () => {
    const lines = [...picks]
      .sort((a, b) => b.points - a.points)
      .map((p) => {
        const g = byId.get(p.gameId)!
        const opp = p.team === g.home ? g.away : g.home
        return `${p.points}  ${TEAM_BY_ID.get(p.team)?.name ?? p.team} (${p.team === g.home ? 'vs' : '@'} ${opp})`
      })
    const text = [`Week ${week} · ${sel.label}`, ...lines].join('\n')
    try {
      await navigator.clipboard.writeText(text)
      setCopied('List copied. Paste it into your notes and enter the picks on your pool’s site, top to bottom.')
    } catch {
      setCopied('Couldn’t reach the clipboard on this device.')
    }
  }
  const anyStarted = reads.some((r) => started(r.g))

  if (!reads.length) return <section className="panel muted">No games this week.</section>

  return (
    <div className="pp">
      <section className="panel pp-presets">
        <div className="pp-chips" role="tablist">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              role="tab"
              aria-selected={p.id === preset}
              className={`pp-chip ${p.id === preset ? 'on' : ''} ${p.id}`}
              onClick={() => setPreset(p.id)}
            >
              <b>{p.label}</b>
              <span>{p.risk}</span>
            </button>
          ))}
        </div>
        <p className="small pp-blurb">{sel.blurb}</p>
        <div className="btn-row pp-actions">
          <button onClick={copyToMine} disabled={openCount === 0}>
            Copy to My picks
          </button>
          <button className="secondary" onClick={copyText}>
            Copy as list
          </button>
        </div>
        {copied && (
          <p className="small pp-copied">
            {copied}{' '}
            {copied.includes('My picks') && (
              <button className="link-btn" onClick={onShowPicks}>
                View My picks ›
              </button>
            )}
          </p>
        )}
        <p className="muted small">
          Points run from {reads.length} (surest) down to 1. Win chances blend the betting market with each team’s point margin from earlier
          weeks, home field and key injuries.{' '}
          {lock
            ? `Order locked ${dateTimeCT(lock.at)}: picks don’t move after that, but ⚠ marks games worth moving before they kick off.`
            : allFinal
              ? 'Built from closing lines (this week wasn’t opened here before it was played).'
              : ''}
        </p>
      </section>

      <section className="panel pp-score">
        <div className="pp-score-head">
          <h2 className="caps">
            Week {week} · {sel.label}
          </h2>
          <span>
            <b>{score.earned}</b> pts
            <span className="muted">
              {' '}
              · {score.right}-{score.wrong} ·{' '}
              {score.open > 0 ? `${score.open} still in play · best case ${score.earned + score.open}` : `of ${score.max} possible`}
            </span>
          </span>
        </div>
        {anyStarted && score.open > 0 && (
          <p className="small pp-standing">
            {score.lost === 0
              ? 'Perfect so far. Keep the order as it is.'
              : score.lost >= score.max * 0.25
                ? `${score.lost} pts already lost. To catch up in a pool, a riskier order for the games left (Medium–High or Upsets) gives you a chance to make it back.`
                : `${score.lost} pts lost so far, still in good shape.`}
            {moves.length > 0 && ` ${moves.length} game${moves.length > 1 ? 's' : ''} worth moving below.`}
          </p>
        )}
        <table className="pp-table">
          <thead>
            <tr>
              <th>Preset</th>
              <th>Week {week}</th>
              <th>Season</th>
              <th className="pp-hide-phone">Avg / wk</th>
              <th className="pp-hide-phone">Top weeks</th>
            </tr>
          </thead>
          <tbody>
            {table.map((t) => {
              const p = PRESETS.find((x) => x.id === t.id)!
              return (
                <tr key={t.id} className={t.id === preset ? 'on' : ''} onClick={() => setPreset(t.id)}>
                  <td>{p.label}</td>
                  <td>
                    {t.week.earned}
                    {t.week.open > 0 && <span className="muted"> / {t.week.earned + t.week.open}</span>}
                  </td>
                  <td className={t.season === leader && leader > 0 ? 'pp-lead' : ''}>{t.season}</td>
                  <td className="pp-hide-phone">{t.weeks ? Math.round(t.season / t.weeks) : '—'}</td>
                  <td className="pp-hide-phone">{t.best}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <p className="muted small">
          Season totals count weeks {weeks[0]}–{table[0].through}; weeks not opened here are scored with the order the closing lines would
          have given. Week {week} shows earned / best case.
        </p>
      </section>

      <ol className="pp-list">
        {[...picks]
          .sort((a, b) => b.points - a.points)
          .map((p) => {
            const r = readBy.get(p.gameId)!
            const g = r.g
            const opp = p.team === g.home ? g.away : g.home
            const st = pickStatus(g, p.team)
            const mv = moveBy.get(p.gameId)
            const team = TEAM_BY_ID.get(p.team)
            return (
              <li key={p.gameId} className={`pp-row ${st}`} style={{ '--team': team?.color } as CSSProperties}>
                <div className="pp-pts">
                  <b>{p.points}</b>
                  <span>pts</span>
                </div>
                <div className="pp-body">
                  <div className="pp-line">
                    <TeamLogo team={p.team} size={26} />
                    <TeamChip teamId={p.team} label="name" size={0} className="pp-team" />
                    <span className="muted small">
                      {p.team === g.home ? 'vs' : '@'} {opp}
                    </span>
                    {p.upset && <span className="pp-tag">UPSET</span>}
                    <span className={`pp-status ${st}`}>
                      {st === 'won' || st === 'lost'
                        ? `${STATUS_LABEL[st]} ${g.awayScore}-${g.homeScore}`
                        : STATUS_LABEL[st] || `${Math.round(p.p * 100)}%`}
                    </span>
                  </div>
                  <div className="muted small">
                    {kickoffCT(g)}
                    {onOpenGame && (
                      <>
                        {' · '}
                        <button className="link-btn" onClick={() => onOpenGame(g)}>
                          Game Day ›
                        </button>
                      </>
                    )}
                  </div>
                  {mv && (
                    <div className="pp-move">
                      ⚠{' '}
                      {mv.switchSide
                        ? `Consider switching to ${TEAM_BY_ID.get(mv.team)?.name} at ${mv.to} pt${mv.to === 1 ? '' : 's'}`
                        : `Consider moving to ${mv.to} pt${mv.to === 1 ? '' : 's'}`}{' '}
                      <span className="muted">({mv.reason})</span>
                    </div>
                  )}
                  <ul className="pp-notes">
                    {pickNotes(preset, p, r, reads).map((n) => (
                      <li key={n}>{n}</li>
                    ))}
                  </ul>
                </div>
              </li>
            )
          })}
      </ol>
    </div>
  )
}
