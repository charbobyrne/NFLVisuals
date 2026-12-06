import type { ReactNode } from 'react'
import { CONFERENCES, TEAM_BY_ID } from '../data/teams'
import { GOAL_LABEL, rankedClinch, type ClinchPath, type Goal, type Status, type TeamClinch } from '../lib/clinching'
import { formatWLT, type Standings } from '../lib/standings'
import { TeamChip } from './TeamChip'
import { TeamLogo } from './TeamLogo'

interface Props {
  standings: Standings
  clinch: Map<string, TeamClinch>
  week: number
  pickCount: number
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

export function ClinchingView({ standings, clinch, week, pickCount }: Props) {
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
                <th>Week {week} scenarios</th>
                <th>Blockers</th>
              </tr>
            </thead>
            <tbody>
              {rankedClinch(standings, clinch, conf).map(({ seed, clinch: c }) => (
                <tr key={c.standing.team.id} className={seed.seed === 7 ? 'cutline' : ''}>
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
                  <td><Scenarios c={c} /></td>
                  <td><Blockers c={c} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </>
  )
}
