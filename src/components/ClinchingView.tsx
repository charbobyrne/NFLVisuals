import { Fragment, type ReactNode } from 'react'
import { CONFERENCES, TEAM_BY_ID } from '../data/teams'
import { GOAL_LABEL, rankedClinch, type ClinchPath, type Goal, type Status, type TeamClinch } from '../lib/clinching'
import type { SimResult, TeamOdds } from '../lib/simulate'
import { formatWLT, type Standings } from '../lib/standings'
import { TeamChip } from './TeamChip'
import { TeamLogo } from './TeamLogo'

interface Props {
  standings: Standings
  clinch: Map<string, TeamClinch>
  week: number
  pickCount: number
  sim: SimResult | null
  simRunning: boolean
}

const fmtPct = (p: number) => (p >= 0.995 ? '>99%' : p > 0 && p < 0.005 ? '<1%' : `${Math.round(p * 100)}%`)

function OddsBar({ p }: { p: number }) {
  return (
    <div className="odds-bar" title={fmtPct(p)}>
      <div style={{ width: `${Math.round(p * 100)}%` }} />
      <span>{fmtPct(p)}</span>
    </div>
  )
}

/** Simulated chance of having clinched by the end of week `k` (0 = this week, 1 = next). */
function ClinchChance({ c, o, k }: { c: TeamClinch; o?: TeamOdds; k: 0 | 1 }) {
  if (c.status.division === 'clinched') return <span className="pill pill-clinched">Div clinched</span>
  if (!o) return <span className="muted">…</span>
  const div = c.status.division === 'alive' ? o.clinchDivisionBy[k] : 0
  const po = c.status.playoffs === 'clinched' ? 1 : c.status.playoffs === 'alive' ? o.clinchPlayoffsBy[k] : 0
  if (c.status.playoffs === 'eliminated') return <span className="muted">—</span>
  return (
    <div className="clinch-chance">
      <span className={po > 0.005 ? '' : 'muted'}>PO {c.status.playoffs === 'clinched' ? '✓' : fmtPct(po)}</span>
      <span className={div > 0.005 ? '' : 'muted'}>Div {fmtPct(div)}</span>
    </div>
  )
}

const STATUS_TEXT: Record<Status, string> = { clinched: 'Clinched', eliminated: 'Out', alive: 'Alive' }

function StatusPill({ status }: { status: Status }) {
  return <span className={`pill pill-${status}`}>{STATUS_TEXT[status]}</span>
}

function PathText({ path, opponent }: { path: ClinchPath; opponent: string | null }) {
  const parts: ReactNode[] = []
  if (path.needsWin && opponent) parts.push(<span key="win">win vs {opponent}</span>)
  for (const id of path.needLosses) {
    parts.push(
      <span key={id} className="loss-req">
        <TeamLogo team={id} size={16} /> {id} loss
      </span>,
    )
  }
  return (
    <span className="path">
      {parts.map((p, i) => (
        <span key={i}>
          {i > 0 && ' + '}
          {p}
        </span>
      ))}
    </span>
  )
}

function Scenarios({ c }: { c: TeamClinch }) {
  if (!c.scenarios.length) {
    const anyAlive = Object.values(c.status).some((s) => s === 'alive')
    return <span className="muted">{anyAlive ? `Can't clinch anything in Week ${c.week}` : '—'}</span>
  }
  return (
    <div className="scenarios">
      {c.scenarios.map((sc) => (
        <div key={sc.goal} className="scenario">
          <strong>Clinches {GOAL_LABEL[sc.goal]}</strong> with:{' '}
          {sc.paths.map((p, i) => (
            <span key={i}>
              {i > 0 && <em className="or"> or </em>}
              <PathText path={p} opponent={c.opponent} />
            </span>
          ))}
        </div>
      ))}
    </div>
  )
}

function Blockers({ c }: { c: TeamClinch }) {
  const ids = [...new Set(c.scenarios.flatMap((s) => s.blockers))]
  if (!ids.length) return null
  return (
    <div className="blockers">
      {ids.map((id) => (
        <TeamLogo key={id} team={id} size={22} />
      ))}
    </div>
  )
}

/** Teams whose win this week stops someone else from clinching. */
function Spoilers({ clinch }: { clinch: Map<string, TeamClinch> }) {
  const byBlocker = new Map<string, { team: string; goal: Goal }[]>()
  for (const c of clinch.values()) {
    for (const sc of c.scenarios) {
      for (const b of sc.blockers) {
        if (!byBlocker.has(b)) byBlocker.set(b, [])
        byBlocker.get(b)!.push({ team: c.standing.team.id, goal: sc.goal })
      }
    }
  }
  const rows = [...byBlocker.entries()].sort((a, b) => b[1].length - a[1].length)
  if (!rows.length) return null
  return (
    <section className="panel">
      <h2>Clinching blockers</h2>
      <p className="picker-sub">A win by these teams this week stops (or makes harder) another team's clinch.</p>
      <div className="spoiler-grid">
        {rows.map(([blocker, targets]) => (
          <div key={blocker} className="spoiler">
            <TeamLogo team={blocker} size={28} />
            <div>
              <div className="spoiler-name">{TEAM_BY_ID.get(blocker)?.fullName}</div>
              <div className="spoiler-targets">
                blocks{' '}
                {targets.map((t, i) => (
                  <span key={i}>
                    {i > 0 && ', '}
                    {t.team} {GOAL_LABEL[t.goal]}
                  </span>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

export function ClinchingView({ standings, clinch, week, pickCount, sim, simRunning }: Props) {
  return (
    <>
      <section className="panel intro">
        <h2>Clinching scenarios: Week {week}</h2>
        <p>
          Based on real results{pickCount ? ` plus your ${pickCount} game pick${pickCount === 1 ? '' : 's'}` : ''}. Pick
          games on the main tab to move forward a week and see what changes.
        </p>
        <p className="muted small">
          Math is conservative: a team only shows as clinched when no combination of results can catch it, even if every
          tiebreaker went against it, so the NFL may announce some clinches a week earlier. Ties aren't considered in
          scenarios. Magic # = team wins + division-rival losses needed to lock the division.
        </p>
        <p className="muted small">
          <strong>Predictions</strong> come from simulating the rest of the season {sim ? sim.n.toLocaleString() : '1,000'}{' '}
          times (Vegas lines where available, otherwise point-differential ratings).{' '}
          {simRunning ? <em>Simulating…</em> : sim ? null : <em>Starting simulation…</em>}
        </p>
      </section>

      <Spoilers clinch={clinch} />

      {CONFERENCES.map((conf) => (
        <section key={conf} className="panel">
          <h2>{conf}</h2>
          <table className="clinch-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Team</th>
                <th>#1 Seed</th>
                <th>Division</th>
                <th>Playoffs</th>
                <th title="Wins + division-rival losses needed to clinch the division">Magic #</th>
                <th title="Simulated chance to make the playoffs">Playoff odds</th>
                <th title="Simulated chance of having clinched by the end of this week">Clinched by Wk {week}</th>
                <th title="Simulated chance of having clinched by the end of next week">Clinched by Wk {week + 1}</th>
                <th>Week {week} scenarios</th>
                <th>Blockers</th>
              </tr>
            </thead>
            <tbody>
              {rankedClinch(standings, clinch, conf).map(({ seed, clinch: c }) => (
                <Fragment key={c.standing.team.id}>
                  <tr className={seed.seed <= 7 ? 'in-playoffs' : ''}>
                    <td className="seed-num">{seed.seed}</td>
                    <td>
                      <div className="team-cell">
                        <TeamChip teamId={c.standing.team.id} label="name" size={22} />
                        <span className="muted small">{formatWLT(c.standing.record)}</span>
                      </div>
                    </td>
                    <td><StatusPill status={c.status.topSeed} /></td>
                    <td><StatusPill status={c.status.division} /></td>
                    <td><StatusPill status={c.status.playoffs} /></td>
                    <td className="magic">{c.divisionMagic ?? '—'}</td>
                    <td>{sim ? <OddsBar p={sim.odds[c.standing.team.id].playoffs} /> : <span className="muted">…</span>}</td>
                    <td><ClinchChance c={c} o={sim?.odds[c.standing.team.id]} k={0} /></td>
                    <td><ClinchChance c={c} o={sim?.odds[c.standing.team.id]} k={1} /></td>
                    <td><Scenarios c={c} /></td>
                    <td><Blockers c={c} /></td>
                  </tr>
                  {seed.seed === 7 && (
                    <tr className="playoff-line" aria-hidden="true">
                      <td colSpan={11}>
                        <span>Playoff line</span>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </>
  )
}
