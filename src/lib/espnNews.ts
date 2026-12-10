// ESPN's public NFL news feed (stories, game recaps, highlight videos,
// fantasy clips), sorted into categories for the Fantasy tab's news roundup.
// Used by the build script (bundled fallback) and live in the browser.

import { safeUrl } from './safeUrl.ts'

const NEWS_URL = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl/news?limit=50'

/** ESPN abbreviations that differ from nflverse. */
const ABBR_FIX: Record<string, string> = { WSH: 'WAS', LAR: 'LA' }

export type NewsKind = 'Recap' | 'Story' | 'Media' | 'HeadlineNews' | string

export interface NewsItem {
  id: string
  headline: string
  description: string
  link: string
  published: string
  kind: NewsKind
  image?: string
  teams: string[]
  /** ESPN topic / league / editorial tags, lowercased. */
  tags: string[]
}

/* eslint-disable @typescript-eslint/no-explicit-any -- raw ESPN JSON */
export function parseNews(j: any): NewsItem[] {
  return (j.articles ?? []).map((a: any): NewsItem => ({
    id: String(a.id ?? a.headline),
    headline: a.headline ?? '',
    description: String(a.description ?? '').replace(/^\s*[—–-]\s*/, ''),
    link: safeUrl(a.links?.web?.href) ?? '',
    published: a.published ?? a.lastModified ?? '',
    kind: a.type ?? 'Story',
    image: safeUrl(a.images?.[0]?.url),
    teams: (a.categories ?? [])
      .filter((c: any) => c.type === 'team' && c.team?.abbreviation)
      .map((c: any) => ABBR_FIX[c.team.abbreviation] ?? c.team.abbreviation),
    tags: (a.categories ?? [])
      .filter((c: any) => c.type !== 'team' && c.type !== 'athlete' && c.description)
      .map((c: any) => String(c.description).toLowerCase()),
  }))
}

export async function fetchNews(signal?: AbortSignal): Promise<NewsItem[]> {
  const res = await fetch(NEWS_URL, { signal, cache: 'no-store' })
  if (!res.ok) throw new Error(`ESPN news ${res.status}`)
  return parseNews(await res.json())
}

// ---------- categories ----------

export type NewsCategory = 'injuries' | 'performances' | 'recaps' | 'plays' | 'fantasy' | 'league'

export const CATEGORY_INFO: Record<NewsCategory, { label: string; icon: string; noun: [string, string] }> = {
  injuries: { label: 'Injuries', icon: '🏥', noun: ['injury update', 'injury updates'] },
  performances: { label: 'Big performances', icon: '⭐', noun: ['standout performance', 'standout performances'] },
  recaps: { label: 'Game recaps & scoring drives', icon: '🏈', noun: ['game recap', 'game recaps'] },
  plays: { label: 'Highlights & top plays', icon: '🎬', noun: ['highlight', 'highlights'] },
  fantasy: { label: 'Fantasy advice', icon: '📈', noun: ['fantasy take', 'fantasy takes'] },
  league: { label: 'Around the league', icon: '📰', noun: ['headline', 'headlines'] },
}

const INJURY =
  /\binjur|\bir\b|injured reserve|\bacl\b|achilles|concussion|hamstring|ankle|knee|fractur|torn|\btear\b|sprain|surgery|carted|ruled out|exits?\b.*\bwith\b|out for (the )?(season|game|week)|day-to-day|questionable|inactive/i
const TOP_PLAYS =
  /top\s*(10|ten)\b|top plays|best plays|plays? of the (week|day|game)|\bwow\b|one-hand|circus catch|incredible|unbelievable|must-see|sc top/i
const BIG_GAME =
  /\b\d{3}\s*(-|\s)?(yard|yds)|\b[3-9]\s*(td|touchdown)s?\b|\b[3-9] td passes|career[- ]high|franchise record|nfl record|leading scorers|1,000 yards|hat trick|\b[4-9](\.\d)? sacks/i

/** One primary category per item (first match wins). */
export function categorize(n: NewsItem): NewsCategory {
  const text = `${n.headline} ${n.description}`
  if (TOP_PLAYS.test(text)) return 'plays'
  if (n.kind === 'Recap') return 'recaps'
  if (INJURY.test(text)) return 'injuries'
  if (n.tags.some((t) => t.includes('fantasy')) || /fantasy/i.test(n.headline)) {
    return BIG_GAME.test(text) && n.kind !== 'Media' ? 'performances' : 'fantasy'
  }
  if (n.kind === 'Media' && (/highlight/i.test(text) || n.tags.some((t) => t.includes('highlight')))) return 'plays'
  if (BIG_GAME.test(text)) return 'performances'
  return 'league'
}

export const isTopPlays = (n: NewsItem) => TOP_PLAYS.test(`${n.headline} ${n.description}`)

/** One-sentence digest of a category built from its newest headlines. */
export function summarize(cat: NewsCategory, items: NewsItem[]): string {
  if (!items.length) return `No ${CATEGORY_INFO[cat].noun[1]} right now.`
  const [one, many] = CATEGORY_INFO[cat].noun
  const lead = `${items.length} ${items.length === 1 ? one : many}`
  const tops = items
    .slice(0, 3)
    .map((n) => n.headline.replace(/\s*[:|–-]\s*(Game )?Highlights?$/i, '').trim())
    .join('; ')
  return `${lead}. Latest: ${tops}.`
}
