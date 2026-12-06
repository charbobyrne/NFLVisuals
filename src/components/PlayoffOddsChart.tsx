import type { PlayoffOdds } from '../lib/bracket'
import { TeamChip } from './TeamChip'

const pct = (p: number) => (p >= 0.995 ? '>99' : p > 0 && p < 0.005 ? '<1' : String(Math.round(p * 100)))

/** Bar chart of how far each playoff team got across many simulated playoffs. */
export function PlayoffOddsChart({ odds, runs }: { odds: PlayoffOdds[]; runs: number }) {
  const max = Math.max(...odds.map((o) => o.champion), 0.01)
  return (
    <div className="odds-chart">
      <div className="oc-row oc-head">
        <span>Team</span>
        <span>Div %</span>
        <span>Conf %</span>
        <span>SB %</span>
        <span>Win Super Bowl</span>
      </div>
      {odds.map((o) => (
        <div key={o.teamId} className="oc-row">
          <span className="oc-team">
            <span className="cb-seed">{o.seed}</span>
            <TeamChip teamId={o.teamId} size={20} />
            <span className={`oc-conf ${o.conference.toLowerCase()}`}>{o.conference}</span>
          </span>
          <span>{pct(o.divisional)}</span>
          <span>{pct(o.confGame)}</span>
          <span>{pct(o.superBowl)}</span>
          <span className="oc-bar">
            <span style={{ width: `${(o.champion / max) * 100}%` }} />
            <strong>{pct(o.champion)}%</strong>
          </span>
        </div>
      ))}
      <div className="muted small oc-foot">
        {runs.toLocaleString()} simulated playoffs with these seeds. Win chances come from point-differential ratings plus
        home field for the higher seed.
      </div>
    </div>
  )
}
