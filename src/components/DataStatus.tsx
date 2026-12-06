import { useEffect, useState } from 'react'
import type { SeasonData } from '../types'

const STALE_AFTER_HOURS = 24

function formatTime(iso: string) {
  return new Date(iso).toLocaleString(undefined, {
    weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
  })
}

function timeAgo(iso: string, now: number) {
  const mins = Math.round((now - new Date(iso).getTime()) / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min ago`
  const hrs = Math.round(mins / 60)
  if (hrs < 48) return `${hrs} hr${hrs === 1 ? '' : 's'} ago`
  return `${Math.round(hrs / 24)} days ago`
}

interface Props {
  data: SeasonData
  completedWeek: number
  finalGames: number
}

/** Banner at the very top of the page saying how fresh the data is. */
export function DataStatus({ data, completedWeek, finalGames }: Props) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(id)
  }, [])
  const hoursOld = (now - new Date(data.fetchedAt).getTime()) / 3_600_000
  const stale = hoursOld > STALE_AFTER_HOURS

  return (
    <div className={`data-status ${stale ? 'stale' : ''}`} role="status">
      <span className="dot" aria-hidden />
      <span>
        <strong>Data last updated:</strong> {formatTime(data.fetchedAt)} ({timeAgo(data.fetchedAt, now)})
      </span>
      <span className="sep">·</span>
      <span>
        {data.season} season, {finalGames} games final
        {completedWeek > 0 && <>, complete through Week {completedWeek}</>}
      </span>
      {data.sourceUpdatedAt && (
        <>
          <span className="sep">·</span>
          <span className="muted">
            source ({data.source}) updated {timeAgo(data.sourceUpdatedAt, now)}
          </span>
        </>
      )}
      {stale && <span className="stale-hint">Stale: run <code>npm run update-data</code></span>}
    </div>
  )
}
