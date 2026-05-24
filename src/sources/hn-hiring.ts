// HN "Ask HN: Who is hiring?" monthly thread. Highest-signal free source for senior tech.
//
// Strategy:
//   1. Find latest thread via Algolia search (free, no auth)
//   2. Fetch full comment tree from Algolia item endpoint (free)
//   3. Each top-level comment is a job post. Parse for company + URL + tags.
//
// Each comment's first line usually contains: "Company | Title | Location | Remote/Onsite"
// followed by description and links.

import { fetch } from 'undici';
import type { RawPosting } from '../types.js';

interface AlgoliaSearchHit {
  objectID: string;
  title: string;
  created_at: string;
}

interface AlgoliaItem {
  id: number;
  title?: string;
  text?: string;
  children?: AlgoliaItem[];
  author?: string;
  created_at?: string;
}

/** Find the most recent "Ask HN: Who is hiring?" thread by author whoishiring. */
export async function findLatestWhoIsHiringThread(): Promise<{ id: string; title: string } | null> {
  // search_by_date orders results newest-first. The whoishiring user posts both
  // "Who is hiring" and "Who wants to be hired" each month - we want the former.
  const url = 'https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&hitsPerPage=10';
  const r = await fetch(url);
  if (!r.ok) return null;
  const data = (await r.json()) as { hits: AlgoliaSearchHit[] };
  const match = (data.hits ?? []).find((h) => /Ask HN: Who is hiring\?/i.test(h.title));
  if (!match) return null;
  return { id: match.objectID, title: match.title };
}

/** Fetch a thread's full comment tree from Algolia. */
export async function fetchThread(threadId: string): Promise<AlgoliaItem> {
  const r = await fetch(`https://hn.algolia.com/api/v1/items/${threadId}`);
  if (!r.ok) throw new Error(`hn fetch ${threadId} → ${r.status}`);
  return (await r.json()) as AlgoliaItem;
}

/** Convert a single top-level comment into 1 or more RawPostings. */
export function parseHnComment(comment: AlgoliaItem): RawPosting | null {
  if (!comment.text) return null;

  // Strip HTML
  const text = comment.text
    .replace(/<p>/g, '\n\n')
    .replace(/<a [^>]*href="([^"]+)"[^>]*>([^<]*)<\/a>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#x2F;/g, '/')
    .replace(/&nbsp;/g, ' ');

  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return null;
  const firstLine = lines[0];

  // Common HN format: "Company | Title | Location | Tags"
  // We try to be lenient: pull company from first segment, title from second if present.
  const segments = firstLine.split(/\s*[|·•]\s*/);
  const company = (segments[0] ?? '').trim().slice(0, 80);
  const title = (segments[1] ?? firstLine).trim().slice(0, 200);

  // First URL we can find in the body - that's the apply link.
  const urlMatch = text.match(/https?:\/\/[^\s)>"'\]]+/);
  const url = urlMatch ? urlMatch[0] : `https://news.ycombinator.com/item?id=${comment.id}`;

  // Location guess: any segment matching common location patterns
  const locSeg = segments.find((s) => /remote|onsite|hybrid|sf|nyc|london|berlin|bangalore|bengaluru|india|usa|us/i.test(s));

  return {
    company_id: slugify(company),
    title,
    url,
    location: locSeg ?? '',
    department: 'hn-hiring',
    description: text.slice(0, 3000),
  };
}

function slugify(s: string): string {
  return s.toLowerCase().replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'unknown';
}
