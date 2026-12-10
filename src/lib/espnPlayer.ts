// One player's live injury status and latest news from ESPN's public APIs
// (keyless, CORS-enabled). Ids are ESPN athlete ids, as in fantasy.json.

import { safeUrl } from './safeUrl.ts'

/* eslint-disable @typescript-eslint/no-explicit-any -- raw ESPN JSON */
type Json = any

export interface PlayerInjury {
  status: string // "Out", "Questionable", "Injured Reserve"...
  type: string | null // body part, e.g. "Ankle"
  detail: string | null // e.g. "Sprain" (null when ESPN says "Not Specified")
  side: string | null
  returnDate: string | null // ESPN's estimated return, ISO
  date: string | null // when ESPN last updated it, ISO
  comment: string | null
}

export interface PlayerNews {
  id: string
  published: string
  text: string
  link: string | null
}

const spec = (v: unknown) => (typeof v === 'string' && v && v !== 'Not Specified' ? v : null)

export async function fetchPlayerInjury(id: number, signal?: AbortSignal): Promise<PlayerInjury | null> {
  const res = await fetch(`https://site.web.api.espn.com/apis/common/v3/sports/football/nfl/athletes/${id}`, { signal })
  if (!res.ok) throw new Error(`ESPN athlete ${res.status}`)
  const j: Json = await res.json()
  const i = j.athlete?.injuries?.[0]
  if (!i) return null
  const comment = spec(i.longComment) ?? spec(i.shortComment)
  return {
    status: i.status ?? i.type?.description ?? 'Injured',
    type: spec(i.details?.type),
    detail: spec(i.details?.detail),
    side: spec(i.details?.side),
    returnDate: i.details?.returnDate ?? null,
    date: i.date ?? null,
    // ESPN often just repeats the status ("out"); only keep a real note.
    comment: comment && comment.toLowerCase() !== String(i.status ?? '').toLowerCase() ? comment : null,
  }
}

export async function fetchPlayerNews(id: number, signal?: AbortSignal): Promise<PlayerNews[]> {
  const res = await fetch(`https://site.api.espn.com/apis/fantasy/v2/games/ffl/news/players?playerId=${id}&limit=8`, { signal })
  if (!res.ok) throw new Error(`ESPN player news ${res.status}`)
  const j: Json = await res.json()
  return (j.feed ?? [])
    .map((n: Json): PlayerNews => ({
      id: String(n.id ?? n.dataSourceIdentifier ?? n.published),
      published: n.published ?? n.lastModified ?? '',
      text: n.story && n.story.length < 600 && !/<[a-z]/i.test(n.story) ? n.story : (n.headline ?? n.description ?? ''),
      link: safeUrl(n.links?.web?.href) ?? null,
    }))
    .filter((n: PlayerNews) => n.text)
}

/** ESPN athlete id for an NFL player found by name (for players outside fantasy.json). */
export async function findEspnId(name: string, signal?: AbortSignal): Promise<number | null> {
  const q = encodeURIComponent(name)
  const res = await fetch(`https://site.web.api.espn.com/apis/common/v3/search?query=${q}&limit=5&type=player&sport=football&league=nfl`, {
    signal,
  })
  if (!res.ok) throw new Error(`ESPN search ${res.status}`)
  const j: Json = await res.json()
  const hit = (j.items ?? []).find((i: Json) => i.league === 'nfl' && i.type === 'player')
  return hit ? Number(hit.id) : null
}
