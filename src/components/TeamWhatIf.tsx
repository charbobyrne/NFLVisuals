// Interactive Bracket › Team what-if: one team's season and playoff picture.
// Lock any of its remaining games (or any game around the league) and the
// season plays out 2,000 times around those results.

import { useMemo, type CSSProperties } from 'react'
import { CONFERENCES, TEAM_BY_ID, TEAMS } from '../data/teams'
import type { TeamClinch } from '../lib/clinching'
import { GOAL_LABEL, type Goal } from '../lib/clinching'
import { applyPicks, formatWLT, isFinal, type Standings } from '../lib/standings'
import { dayTimeCT, kickoffDate } from '../lib/time'
import { useLocalStorage } from '../lib/useLocalStorage'
import { useTeamWhatIf } from '../lib/useTeamWhatIf'
import type { Tally } from '../lib/teamWhatIf'
import type { Game, GamePick, GamePicks } from '../types'
import { Scenarios, StatusPill } from './ClinchingView'
import { TeamLogo } from './TeamLogo'

type Lock = GamePick | 'sim' // 'sim' = ignore a pick made on the Bracket view
const fmt = (p: number) => (p >= 0.995 ? '>99%' : p > 0 && p < 0.005 ? '<1%' : `${Math.round(p * 100)}%`)
const rate = (t: Tally | undefined, k: 'playoffs' | 'division' | 'topSeed') => (t && t.n ? t[k] / t.n : 0)
const name = (id: string) => TEAM_BY_ID.get(id)?.name ?? id

function Bar({ p, tone }: { p: number; tone?: string }) {
  return (
    <span className="wi-bar">
      <span className={`wi-bar-fill ${tone ?? ''}`} style={{ width: `${Math.max(1.5, p * 100)}%` }} />
    </span>
  )
}

export function TeamWhatIf({
  seasonGames,
  picks,
  standings,
  clinch,
}: {
  seasonGames: Game[] // real results only
  picks: GamePicks // picks from the Bracket view
  standings: Standings // with picks
  clinch: Map<string, TeamClinch>
}) {
  const firstSeed = useMemo(() => [...standings.list].sort((a, b) => b.winPct - a.winPct)[0]?.team.id ?? 'KC', [standings])
  const [saved, setTeam] = useLocalStorage<string>('nflv.whatif.team', '')
  const team = TEAM_BY_ID.has(saved) ? saved : firstSeed
  const [locks, setLocks] = useLocalStorage<Record<string, Lock>>(`nflv.whatif.locks`, {})

  // Scenario: real results, Bracket-view picks, then this view's locks on top.
  const scenario = useMemo(() => {
    const merged: GamePicks = { ...picks }
    for (const [id, l] of Object.entries(locks)) {
      if (l === 'sim') delete merged[id]
      else merged[id] = l
    }
    return applyPicks(seasonGames, merged)
  }, [seasonGames, picks, locks])
  const { result: r, running } = useTeamWhatIf(scenario, team)

  const t = TEAM_BY_ID.get(team)!
  const st = standings.byId.get(team)
  const c = clinch.get(team)
  const lockOf = (g: Game): Lock | undefined => locks[g.id] ?? (picks[g.id] ? picks[g.id] : undefined)
  const setLock = (id: string, l: Lock | null) =>
    setLocks((prev) => {
      const next = { ...prev }
      if (l == null) delete next[id]
      else next[id] = l
      return next
    })

  const remaining = seasonGames
    .filter((g) => g.gameType === 'REG' && !isFinal(g) && (g.home === team || g.away === team))
    .sort((a, b) => kickoffDate(a).getTime() - kickoffDate(b).getTime())
  const lockAll = (win: boolean | null) =>
    setLocks((prev) => {
      const next = { ...prev }
      for (const g of remaining) {
        if (win == null) delete next[g.id]
        else next[g.id] = (g.home === team) === win ? 'home' : 'away'
      }
      return next
    })

  // Which odds to talk about: the playoffs, unless that's settled, then the #1 seed.
  const all = r?.all
  const metric: 'playoffs' | 'topSeed' = all && rate(all, 'playoffs') >= 0.97 && rate(all, 'topSeed') < 0.995 ? 'topSeed' : 'playoffs'
  const metricLabel = metric === 'playoffs' ? 'playoff odds' : '#1 seed odds'

  const rooting = useMemo(() => {
    if (!r) return []
    return Object.entries(r.games)
      .map(([id, x]) => {
        const g = seasonGames.find((y) => y.id === id)!
        if (!g || g.home === team || g.away === team || x.home.n < 40 || x.away.n < 40) return null
        const swing = rate(x.home, metric) - rate(x.away, metric)
        return { g, swing, root: swing > 0 ? g.home : g.away, over: swing > 0 ? g.away : g.home }
      })
      .filter((x): x is NonNullable<typeof x> => !!x && Math.abs(x.swing) >= 0.01)
      .sort((a, b) => Math.abs(b.swing) - Math.abs(a.swing))
      .slice(0, 8)
  }, [r, seasonGames, team, metric])

  const records = r
    ? Object.entries(r.byRecord)
        .filter(([, x]) => x.n / r.n >= 0.005)
        .sort((a, b) => b[1].wins - a[1].wins)
    : []
  const lockedOthers = Object.entries(locks).filter(([id, l]) => {
    const g = seasonGames.find((x) => x.id === id)
    return l !== 'sim' && g && g.home !== team && g.away !== team && !isFinal(g)
  })
  const made = r?.rounds.made ?? 0
  const opps = r
    ? Object.entries(r.firstOpp)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
    : []

  return (
    <div className="wi" style={{ '--team': t.color } as CSSProperties}>
      <section className="panel wi-head">
        <TeamLogo team={team} size={48} />
        <div className="wi-head-main">
          <select value={team} onChange={(e) => setTeam(e.target.value)} aria-label="Team">
            {CONFERENCES.map((conf) => (
              <optgroup key={conf} label={conf}>
                {TEAMS.filter((x) => x.conference === conf)
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
          <div className="muted small">
            {st && formatWLT(st.record)} · {t.conference} {t.division}
            {Object.keys(picks).length > 0 && ' · includes your Bracket picks'}
          </div>
        </div>
        <div className="wi-pills">
          {c &&
            (['playoffs', 'division', 'topSeed'] as Goal[]).map((g) => (
              <span key={g} className="wi-pill">
                {GOAL_LABEL[g]} <StatusPill status={c.status[g]} />
              </span>
            ))}
        </div>
      </section>

      <section className="panel">
        <div className="wi-title">
          <h2>Season what-if</h2>
          <span className="muted small">{running ? 'Simulating…' : r ? `${r.n.toLocaleString()} simulated seasons` : ''}</span>
        </div>
        {all && (
          <div className="wi-odds">
            {(
              [
                ['Playoffs', rate(all, 'playoffs')],
                ['Win division', rate(all, 'division')],
                ['#1 seed', rate(all, 'topSeed')],
                ['Win Super Bowl', r.champion / r.n],
              ] as const
            ).map(([label, p]) => (
              <div key={label} className="wi-odd">
                <b>{fmt(p)}</b>
                <span>{label}</span>
              </div>
            ))}
          </div>
        )}
        {r && (
          <div className="wi-seeds">
            {[1, 2, 3, 4, 5, 6, 7, 0].map((sd) => (
              <div key={sd} className={`wi-seed ${sd === 0 ? 'out' : ''}`}>
                <span className="wi-seed-col">
                  <span className="wi-seed-fill" style={{ height: `${(r.seeds[sd] / r.n) * 100}%` }} />
                </span>
                <b>{sd ? `#${sd}` : 'Out'}</b>
                <span className="muted">{fmt(r.seeds[sd] / r.n)}</span>
              </div>
            ))}
          </div>
        )}
        {c && c.scenarios.length > 0 && (
          <div className="wi-clinch small">
            <b>This week:</b> <Scenarios c={c} />
          </div>
        )}

        <h3 className="wi-sub">{name(team)} games left</h3>
        {remaining.length === 0 ? (
          <p className="muted small">No regular-season games left.</p>
        ) : (
          <>
            <div className="btn-row wi-btns">
              <button onClick={() => lockAll(true)}>Win out</button>
              <button className="secondary" onClick={() => lockAll(false)}>
                Lose out
              </button>
              <button className="secondary" onClick={() => lockAll(null)}>
                Reset
              </button>
            </div>
            <ul className="wi-games">
              {remaining.map((g) => {
                const home = g.home === team
                const opp = home ? g.away : g.home
                const lock = lockOf(g)
                const result: 'W' | 'L' | 'T' | null =
                  lock === 'tie' ? 'T' : lock === 'home' ? (home ? 'W' : 'L') : lock === 'away' ? (home ? 'L' : 'W') : null
                const x = r?.games[g.id]
                const pWin = x ? (home ? x.pHome : 1 - x.pHome) : null
                const ifWin = x && (home ? x.home : x.away)
                const ifLose = x && (home ? x.away : x.home)
                const set = (v: 'W' | 'L' | null) =>
                  setLock(g.id, v == null ? (picks[g.id] ? 'sim' : null) : (v === 'W') === home ? 'home' : 'away')
                return (
                  <li key={g.id} className="wi-game">
                    <div className="wi-game-top">
                      <span className="muted small">Wk {g.week}</span>
                      <TeamLogo team={opp} size={22} />
                      <b>
                        {home ? 'vs' : '@'} {opp}
                      </b>
                      <span className="muted small wi-when">{dayTimeCT(kickoffDate(g))}</span>
                      <span className="wi-seg" role="group">
                        {(['W', 'L'] as const).map((v) => (
                          <button key={v} className={result === v ? `on ${v}` : ''} onClick={() => set(result === v ? null : v)}>
                            {v}
                          </button>
                        ))}
                      </span>
                    </div>
                    <div className="small muted">
                      {result
                        ? `Locked as a ${result === 'W' ? 'win' : result === 'L' ? 'loss' : 'tie'}${locks[g.id] ? '' : ' (Bracket pick)'}`
                        : pWin != null
                          ? `${fmt(pWin)} to win`
                          : ''}
                      {!result && ifWin && ifLose && ifWin.n > 0 && ifLose.n > 0 && (
                        <>
                          {' · '}
                          {metricLabel}: <b className="wi-good">{fmt(rate(ifWin, metric))}</b> with a win,{' '}
                          <b className="wi-bad">{fmt(rate(ifLose, metric))}</b> with a loss
                        </>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          </>
        )}

        {records.length > 0 && (
          <>
            <h3 className="wi-sub">What record gets them there</h3>
            <table className="wi-table">
              <thead>
                <tr>
                  <th>Final record</th>
                  <th>How likely</th>
                  <th>Playoffs</th>
                  <th>Division</th>
                  <th>#1 seed</th>
                </tr>
              </thead>
              <tbody>
                {records.map(([rec, x]) => (
                  <tr key={rec}>
                    <td>
                      <b>{rec}</b>
                    </td>
                    <td className="muted">{fmt(x.n / r!.n)}</td>
                    <td>{fmt(rate(x, 'playoffs'))}</td>
                    <td>{fmt(rate(x, 'division'))}</td>
                    <td>{fmt(rate(x, 'topSeed'))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}

        {rooting.length > 0 && (
          <>
            <h3 className="wi-sub">Root for</h3>
            <p className="muted small">
              Other games that move {name(team)}’s {metricLabel} the most. Lock one to see the effect.
            </p>
            <ul className="wi-root">
              {rooting.map(({ g, swing, root, over }) => (
                <li key={g.id}>
                  <TeamLogo team={root} size={20} />
                  <span>
                    <b>{root}</b> over {over} <span className="muted small">Wk {g.week}</span>
                  </span>
                  <span className="wi-good">+{Math.round(Math.abs(swing) * 100)} pts</span>
                  <button className="link-btn small" onClick={() => setLock(g.id, root === g.home ? 'home' : 'away')}>
                    Lock
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {lockedOthers.length > 0 && (
          <p className="small wi-locked">
            Locked around the league:{' '}
            {lockedOthers.map(([id, l], i) => {
              const g = seasonGames.find((x) => x.id === id)!
              const w = l === 'home' ? g.home : l === 'away' ? g.away : null
              return (
                <span key={id}>
                  {i > 0 && ' · '}
                  {w ? `${w} over ${w === g.home ? g.away : g.home}` : `${g.away}–${g.home} tie`}{' '}
                  <button className="link-btn" onClick={() => setLock(id, null)} aria-label="Unlock">
                    ✕
                  </button>
                </span>
              )
            })}
          </p>
        )}
      </section>

      <section className="panel">
        <div className="wi-title">
          <h2>Playoff what-if</h2>
          <span className="muted small">Playoff games use team strength (point margin); home field to the higher seed</span>
        </div>
        {r && made === 0 ? (
          <p className="muted">{name(team)} didn’t make the playoffs in any simulated season.</p>
        ) : (
          r && (
            <>
              <div className="wi-funnel">
                {(
                  [
                    ['Make playoffs', r.rounds.made],
                    ['Divisional round', r.rounds.divisional],
                    [`${t.conference} Championship`, r.rounds.conference],
                    ['Super Bowl', r.rounds.superBowl],
                    ['Win it all', r.rounds.champion],
                  ] as const
                ).map(([label, count]) => (
                  <div key={label} className="wi-step">
                    <span className="wi-step-label">{label}</span>
                    <Bar p={count / r.n} />
                    <b>{fmt(count / r.n)}</b>
                    <span className="muted small">{label === 'Make playoffs' ? '' : `${fmt(count / (made || 1))} if in`}</span>
                  </div>
                ))}
              </div>

              <h3 className="wi-sub">By seed</h3>
              <table className="wi-table">
                <thead>
                  <tr>
                    <th>As the</th>
                    <th>How likely</th>
                    <th>Conf. title game</th>
                    <th>Super Bowl</th>
                    <th>Win it</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(r.bySeed)
                    .filter(([, x]) => x.n / r.n >= 0.005)
                    .sort((a, b) => Number(a[0]) - Number(b[0]))
                    .map(([sd, x]) => (
                      <tr key={sd}>
                        <td>
                          <b>#{sd} seed</b>
                          {sd === '1' && <span className="muted small"> (bye)</span>}
                        </td>
                        <td className="muted">{fmt(x.n / r.n)}</td>
                        <td>{fmt(x.conference / x.n)}</td>
                        <td>{fmt(x.superBowl / x.n)}</td>
                        <td>
                          <b>{fmt(x.champion / x.n)}</b>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>

              {opps.length > 0 && (
                <>
                  <h3 className="wi-sub">Most likely first playoff opponent</h3>
                  <ul className="wi-opps">
                    {opps.map(([id, count]) => (
                      <li key={id}>
                        <TeamLogo team={id} size={22} />
                        <span>{name(id)}</span>
                        <Bar p={count / made} />
                        <b>{fmt(count / made)}</b>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )
        )}
      </section>
    </div>
  )
}
