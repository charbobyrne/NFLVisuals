// Full injury report for one player: ESPN's live status and estimated
// return, the latest injury news, how long similar injuries usually keep
// players out (from past NFL injury reports), and the player's prior injuries.

import { useEffect, useState } from 'react'
import { INJURIES, INJURY_HISTORY } from '../data/context'
import { fetchPlayerInjury, fetchPlayerNews, findEspnId, type PlayerInjury, type PlayerNews } from '../lib/espnPlayer'
import { nameKey } from '../lib/names'
import { dateCT, timeCT } from '../lib/time'
import type { InjuryTypical } from '../types'

/** Who the report is for. `id` is the ESPN athlete id when known (fantasy players). */
export interface InjuryPerson {
  id?: number
  name: string
  pos: string
  injury?: string | null // last known status or injury, e.g. QUESTIONABLE
}

const pct = (x: number) => `${Math.round(x * 100)}%`
const games = (n: number) => `${n} game${n === 1 ? '' : 's'}`

/** Injury type for the estimate: ESPN's live report, else the latest nflverse report. */
function injuryType(p: InjuryPerson, live: PlayerInjury | null): string | null {
  const raw =
    live?.type ??
    Object.values(INJURIES.teams)
      .flat()
      .find((i) => i.name === p.name)
      ?.injury.split(',')[0] ??
    null
  if (!raw) return null
  const t = raw.replace(/^(right|left)\s+/i, '').trim()
  const key = Object.keys(INJURY_HISTORY.typical).find((k) => k.toLowerCase() === t.toLowerCase() || (k === 'Quad' && /quad/i.test(t)))
  return key ?? t
}

function TypicalLine({ label, t }: { label: string; t: InjuryTypical }) {
  const someMissedNone = t.playedThrough >= 0.02
  return (
    <li>
      <b>{label}</b> ({t.n} cases): {someMissedNone && <>{pct(t.playedThrough)} missed no games. When they did miss time, </>}
      {someMissedNone ? 'the' : 'The'} median was <b>{games(t.medianIfMissed)}</b> missed and 75% were back within {games(t.p75IfMissed)}.
      {t.seasonEnding >= 0.03 && <> {pct(t.seasonEnding)} didn’t return that season.</>}
    </li>
  )
}

function useLoad<T>(load: (signal: AbortSignal) => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data: T | null; error: boolean; done: boolean }>({ data: null, error: false, done: false })
  useEffect(() => {
    const ctrl = new AbortController()
    load(ctrl.signal)
      .then((data) => setState({ data, error: false, done: true }))
      .catch(() => !ctrl.signal.aborted && setState({ data: null, error: true, done: true }))
    return () => ctrl.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return state
}

export function InjuryReport({ p }: { p: InjuryPerson }) {
  // Players outside the fantasy list are looked up on ESPN by name.
  const found = useLoad<number | null>((s) => (p.id ? Promise.resolve(p.id) : findEspnId(p.name, s)), [p.id, p.name])
  const id = found.data
  const live = useLoad<PlayerInjury | null>(
    (s) => (id ? fetchPlayerInjury(id, s) : found.done ? Promise.reject() : new Promise(() => {})),
    [id, found.done],
  )
  const news = useLoad<PlayerNews[]>(
    (s) => (id ? fetchPlayerNews(id, s) : found.done ? Promise.reject() : new Promise(() => {})),
    [id, found.done],
  )
  const inj = live.data
  const type = injuryType(p, inj)
  const typical = type ? INJURY_HISTORY.typical[type] : undefined
  const ruledOut = /out|reserve/i.test(inj?.status ?? p.injury ?? '')
  const prior = (p.id ? INJURY_HISTORY.players[String(p.id)] : undefined) ?? INJURY_HISTORY.byName[nameKey(p.name, p.pos)] ?? []
  const [from, to] = INJURY_HISTORY.seasons
  const items = (news.data ?? []).slice(0, 5)

  return (
    <div className="inj-report">
      <div className="round-title">Injury report</div>

      <div className="ir-block">
        <div className="ir-head">Current status</div>
        {!live.done ? (
          <p className="muted small">Loading ESPN’s latest report…</p>
        ) : inj ? (
          <p>
            <span className={`ff-inj ${inj.status.toLowerCase().replace(/\s+/g, '_')}`}>{inj.status}</span>{' '}
            <b>{[inj.side, inj.type, inj.detail].filter(Boolean).join(' ') || 'Undisclosed injury'}</b>
            {inj.returnDate && (
              <>
                {' '}
                · ESPN estimated return: <b>{dateCT(inj.returnDate, { weekday: 'short', month: 'short', day: 'numeric' })}</b>
              </>
            )}
            {inj.date && <span className="muted small"> · updated {dateCT(inj.date, { month: 'short', day: 'numeric' })}</span>}
            {inj.comment && <span className="ir-comment">{inj.comment}</span>}
          </p>
        ) : (
          <p className="muted small">
            {live.error
              ? `ESPN’s injury report is unavailable right now.${p.injury ? ` Last listed as ${p.injury.replace('_', ' ').toLowerCase()}.` : ''}`
              : 'Not on ESPN’s injury report.'}
          </p>
        )}
      </div>

      <div className="ir-block">
        <div className="ir-head">Latest news &amp; injury updates</div>
        {!news.done ? (
          <p className="muted small">Loading…</p>
        ) : items.length ? (
          <ul className="ir-news">
            {items.map((n) => (
              <li key={n.id}>
                <span className="muted small">
                  {dateCT(n.published, { month: 'short', day: 'numeric' })} · {timeCT(n.published)}
                </span>
                {n.link ? (
                  <a href={n.link} target="_blank" rel="noreferrer">
                    {n.text}
                  </a>
                ) : (
                  <span>{n.text}</span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted small">{news.error ? 'ESPN news is unavailable right now.' : 'No recent news.'}</p>
        )}
        <div className="muted small">Source: ESPN Fantasy player news (beat reporters and team updates)</div>
      </div>

      {type && (
        <div className="ir-block">
          <div className="ir-head">Typical time missed: {type.toLowerCase()} injuries</div>
          {typical ? (
            <ul className="ir-typical">
              {ruledOut && typical.out && <TypicalLine label="Players ruled Out the first week" t={typical.out} />}
              <TypicalLine label={`All QB/RB/WR/TE ${type.toLowerCase()} injuries`} t={typical.all} />
            </ul>
          ) : (
            <p className="muted small">Not enough past {type.toLowerCase()} injuries to estimate.</p>
          )}
          <div className="muted small">
            From NFL injury reports {from}–{to}: games missed until the player next recorded stats. An estimate from similar cases, not a
            medical prognosis; severity varies a lot.
          </div>
        </div>
      )}

      <div className="ir-block">
        <div className="ir-head">
          Prior injuries ({from}–{to})
        </div>
        {prior.length ? (
          <table className="ir-table">
            <thead>
              <tr>
                <th>Season</th>
                <th>Wk</th>
                <th>Injury</th>
                <th>Listed</th>
                <th>Missed</th>
              </tr>
            </thead>
            <tbody>
              {prior.map((e) => (
                <tr key={`${e.season}-${e.week}-${e.injury}`}>
                  <td>{e.season}</td>
                  <td>{e.week}</td>
                  <td>{e.injury}</td>
                  <td>{e.status}</td>
                  <td>{e.seasonEnding ? `${games(e.missed)}, rest of season` : e.missed ? games(e.missed) : 'none'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="muted small">No injury-report listings found{p.pos === 'K' || p.pos === 'DST' ? ' (QB/RB/WR/TE only)' : ''}.</p>
        )}
      </div>
    </div>
  )
}
