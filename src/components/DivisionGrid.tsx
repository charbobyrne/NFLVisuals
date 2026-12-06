import { CONFERENCES, DIVISIONS } from '../data/teams'
import { clinchMarker, type TeamClinch } from '../lib/clinching'
import { divisionStandings, formatWLT, type Standings } from '../lib/standings'
import { TeamChip } from './TeamChip'

interface Props {
  standings: Standings
  clinch: Map<string, TeamClinch>
}

/** All 8 divisions side by side: logo, record, and record vs division. */
export function DivisionGrid({ standings, clinch }: Props) {
  return (
    <div className="division-strip">
      {CONFERENCES.map((conf) =>
        DIVISIONS.map((div) => (
          <div key={conf + div} className="ds-col">
            <div className={`ds-head ${conf.toLowerCase()}`}>
              {conf} {div}
            </div>
            {divisionStandings(standings, conf, div).map((s) => {
              const marker = clinchMarker(clinch.get(s.team.id))
              return (
                <div key={s.team.id} className={`ds-row ${marker === 'e' ? 'eliminated' : ''}`}>
                  <TeamChip teamId={s.team.id} label="none" size={22} />
                  <span className="ds-rec">{formatWLT(s.record)}</span>
                  <span className="ds-div" title="Record vs division">
                    {formatWLT(s.divRecord)}
                  </span>
                  {marker && <span className={`marker marker-${marker}`}>{marker}</span>}
                </div>
              )
            })}
          </div>
        )),
      )}
      <div className="ds-legend">
        Record · <span className="ds-div">division record</span>
      </div>
    </div>
  )
}
