// Weather for finished outdoor games, so Home can keep showing it after ESPN
// drops the forecast at the final whistle. nflverse only fills in temp/wind
// after the season, so this uses Open-Meteo's free historical forecast archive
// (no key), at the stadium, over the game window (kickoff + 2 hours).

import type { GameWeather, GameWeatherData } from '../../src/types.ts'

/** Open-air (or retractable) stadiums by nflverse stadium_id. */
const STADIUMS: Record<string, [number, number]> = {
  ATL97: [33.755, -84.401],
  BAL00: [39.278, -76.623],
  BOS00: [42.091, -71.264],
  BUF00: [42.774, -78.787],
  CAR00: [35.226, -80.853],
  CHI98: [41.862, -87.617],
  CIN00: [39.095, -84.516],
  CLE00: [41.506, -81.7],
  DAL00: [32.748, -97.093],
  DEN00: [39.744, -105.02],
  GNB00: [44.501, -88.062],
  HOU00: [29.685, -95.411],
  IND00: [39.76, -86.164],
  JAX00: [30.324, -81.637],
  KAN00: [39.049, -94.484],
  LON00: [51.556, -0.28],
  LON02: [51.604, -0.066],
  MEX00: [19.303, -99.15],
  MIA00: [25.958, -80.239],
  NAS00: [36.166, -86.771],
  NYC01: [40.813, -74.074],
  PHI00: [39.901, -75.168],
  PHO00: [33.528, -112.263],
  PIT00: [40.447, -80.016],
  RIO00: [-22.912, -43.23],
  SEA00: [47.595, -122.332],
  SFO01: [37.403, -121.97],
  TAM00: [27.976, -82.503],
  WAS00: [38.908, -76.864],
}

/** WMO weather codes -> words (matched by the icon picker on Home). */
export function wmoText(code: number): string {
  if (code === 0) return 'Clear'
  if (code === 1) return 'Mostly clear'
  if (code === 2) return 'Partly cloudy'
  if (code === 3) return 'Cloudy'
  if (code === 45 || code === 48) return 'Fog'
  if (code >= 51 && code <= 57) return 'Drizzle'
  if (code === 66 || code === 67) return 'Freezing rain'
  if (code === 61 || code === 80) return 'Light rain'
  if (code === 65 || code === 82) return 'Heavy rain'
  if (code >= 61 && code <= 82) return 'Rain'
  if (code === 71 || code === 85) return 'Light snow'
  if (code === 75 || code === 86) return 'Heavy snow'
  if (code >= 71 && code <= 86) return 'Snow'
  if (code >= 95) return 'Thunderstorms'
  return 'Cloudy'
}

/** Rough severity, so the game's worst conditions win over its kickoff sky. */
const severity = (code: number) =>
  code >= 95 ? 9 : code >= 71 && code <= 86 && code !== 80 && code !== 81 && code !== 82 ? 8 : code >= 51 ? 7 : code >= 45 ? 4 : code

export async function buildGameWeather(
  rows: Record<string, string>[],
  season: number,
  previous: GameWeatherData | null,
): Promise<GameWeatherData> {
  const games: Record<string, GameWeather> = { ...(previous?.games ?? {}) }
  const today = new Date().toISOString().slice(0, 10)
  const todo = rows.filter(
    (r) =>
      Number(r.season) === season &&
      r.home_score !== '' &&
      r.home_score !== 'NA' &&
      (r.roof === 'outdoors' || r.roof === 'open') &&
      STADIUMS[r.stadium_id] &&
      r.gameday <= today &&
      !games[r.game_id],
  )
  const byStadium = new Map<string, Record<string, string>[]>()
  for (const r of todo) (byStadium.get(r.stadium_id) ?? byStadium.set(r.stadium_id, []).get(r.stadium_id)!).push(r)

  for (const [id, list] of byStadium) {
    const [lat, lon] = STADIUMS[id]
    const days = list.map((r) => r.gameday).sort()
    // Hourly times come back in US Eastern, the same clock as nflverse's gametime.
    const url =
      `https://historical-forecast-api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&start_date=${days[0]}&end_date=${days.at(-1)}&hourly=temperature_2m,wind_speed_10m,weather_code,precipitation` +
      `&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch&timezone=America%2FNew_York`
    const res = await fetch(url)
    if (!res.ok) throw new Error(`open-meteo ${id}: HTTP ${res.status}`)
    const h = (await res.json()).hourly as {
      time: string[]
      temperature_2m: number[]
      wind_speed_10m: number[]
      weather_code: number[]
      precipitation: number[]
    }
    const at = new Map(h.time.map((t, i) => [t, i]))
    for (const r of list) {
      const hour = Number(r.gametime.slice(0, 2))
      const idx = [0, 1, 2].map((k) => at.get(`${r.gameday}T${String(hour + k).padStart(2, '0')}:00`)).filter((i): i is number => i != null)
      if (!idx.length || h.temperature_2m[idx[0]] == null) continue
      const code = idx.map((i) => h.weather_code[i] ?? 0).reduce((a, b) => (severity(b) > severity(a) ? b : a))
      games[r.game_id] = {
        temp: Math.round(h.temperature_2m[idx[0]]),
        wind: Math.round(h.wind_speed_10m[idx[0]] ?? 0),
        text: wmoText(code),
        precip: Math.round(idx.reduce((s, i) => s + (h.precipitation[i] ?? 0), 0) * 100) / 100,
      }
    }
  }
  const indoor = rows
    .filter(
      (r) => Number(r.season) === season && r.home_score !== '' && r.home_score !== 'NA' && (r.roof === 'dome' || r.roof === 'closed'),
    )
    .map((r) => r.game_id)
  return { season, source: 'Open-Meteo historical forecast (open-meteo.com)', games, indoor }
}
