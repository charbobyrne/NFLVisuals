import { useState } from 'react'
import { CONFERENCES } from '../data/teams'
import { clinchMarker, type TeamClinch } from '../lib/clinching'
import { conferenceRanking, formatWLT, type Standings } from '../lib/standings'
import type { Conference, PlayoffSeed } from '../types'
import { TeamChip } from './TeamChip'

function Row({ s, marker }: { s: PlayoffSeed; marker: string }) {
  const { team, record } = s.standing
  const sub = s.divisionWinner ? `${team.conference} ${team.division} leader` : s.seed <= 7 ? 'Wild Card' : ''
  return (
    <div className={`ps-row ${marker === 'e' ? 'eliminated' : ''}`}>
      <span className={`ps-seed ${s.divisionWinner ? 'gold' : ''}`}>{s.seed}</span>
      <TeamChip teamId={team.id} size={26} label="none" />
      <div className="ps-info">
        <div className="ps-abbr">
          {team.id} {marker && <span className={`marker marker-${marker}`}>{marker}</span>}
        </div>
        {sub && <div className="ps-sub">{sub}</div>}
      </div>
      <span className="ps-rec">{formatWLT(record)}</span>
    </div>
  )
}

interface Props {
  standings: Standings
  clinch: Map<string, TeamClinch>
}

export function PlayoffSidebar({ standings, clinch }: Props) {
  const [conf, setConf] = useState<Conference>('AFC')
  const ranking = conferenceRanking(standings, conf)
  return (
    <section className="panel dash-col playoff-sidebar">
      <div className="picker-head">
        <h2 className="caps">Playoff Picture</h2>
        <div className="seg">
          {CONFERENCES.map((c) => (
            <button key={c} className={c === conf ? 'on' : ''} onClick={() => setConf(c)}>
              {c}
            </button>
          ))}
        </div>
      </div>
      <div className="ps-list">
        {ranking.slice(0, 7).map((s) => (
          <Row key={s.standing.team.id} s={s} marker={clinchMarker(clinch.get(s.standing.team.id))} />
        ))}
      </div>
      <div className="round-title hunt-title">In the hunt</div>
      <div className="ps-list hunt">
        {ranking.slice(7, 11).map((s) => (
          <Row key={s.standing.team.id} s={s} marker={clinchMarker(clinch.get(s.standing.team.id))} />
        ))}
      </div>
    </section>
  )
}
