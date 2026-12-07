// Every time on the site is shown in US Central time, 12-hour clock
// ("Sun, Dec 6 · 12:00 PM CST"). nflverse kickoff times are Eastern.

import type { Game } from '../types'

export const SITE_TZ = 'America/Chicago'

/** Minutes `tz` is ahead of UTC at `date` (e.g. -300 for EST). */
function tzOffset(date: Date, tz: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  )
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second)
  return (asUtc - date.getTime()) / 60000
}

/** Kickoff instant for an nflverse game (gameday + gametime are US Eastern). */
export function kickoffDate(g: Pick<Game, 'gameday' | 'gametime'>): Date {
  const [y, m, d] = g.gameday.split('-').map(Number)
  const [h, min] = (g.gametime || '13:00').split(':').map(Number)
  const guess = Date.UTC(y, m - 1, d, h, min)
  return new Date(guess - tzOffset(new Date(guess), 'America/New_York') * 60000)
}

const toDate = (v: Date | string | number) => (v instanceof Date ? v : new Date(v))

/** "12:00 PM CST" */
export const timeCT = (v: Date | string | number, zone = true) =>
  toDate(v).toLocaleTimeString('en-US', {
    timeZone: SITE_TZ,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    ...(zone ? { timeZoneName: 'short' } : {}),
  })

/** "Sun, Dec 6" */
export const dateCT = (v: Date | string | number, opts: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' }) =>
  toDate(v).toLocaleDateString('en-US', { timeZone: SITE_TZ, ...opts })

/** "Sun, Dec 6 · 12:00 PM CST" */
export const dateTimeCT = (v: Date | string | number) => `${dateCT(v)} · ${timeCT(v)}`

/** "Sun 12:00 PM CST" — compact, for lists. */
export const dayTimeCT = (v: Date | string | number) => `${dateCT(v, { weekday: 'short' })} ${timeCT(v)}`

/** Kickoff of an nflverse game in Central time. */
export const kickoffCT = (g: Pick<Game, 'gameday' | 'gametime'>) => dateTimeCT(kickoffDate(g))
