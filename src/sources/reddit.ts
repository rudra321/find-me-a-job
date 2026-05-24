// Reddit public JSON API - append `.json` to any URL and you get the data.
// No auth needed for read. User-agent header is required (or you get 429).
//
// Two patterns:
//   1. NEW posts from a subreddit (good for r/forhire, r/IndianITHiring - direct posts)
//   2. Monthly STICKIED hiring thread (r/cscareerquestions, r/ExperiencedDevs - like HN)

import { fetch } from 'undici';
import type { RawPosting } from '../types.js';

const UA = 'scout/1.0 (job-search helper)';

export interface RedditPost {
  title: string;
  selftext: string;
  url: string;
  permalink: string;
  created_utc: number;
  author: string;
  link_flair_text?: string;
  stickied?: boolean;
}

export async function fetchSubreddit(sub: string, sort: 'new' | 'hot' = 'new', limit = 100): Promise<RedditPost[]> {
  const r = await fetch(`https://www.reddit.com/r/${sub}/${sort}.json?limit=${limit}`, {
    headers: { 'user-agent': UA },
  });
  if (!r.ok) throw new Error(`reddit r/${sub} → ${r.status}`);
  const data = (await r.json()) as { data?: { children?: Array<{ data: RedditPost }> } };
  return (data.data?.children ?? []).map((c) => c.data);
}

/** Find the most recent stickied "hiring"/"who's hiring" thread in a subreddit. */
export async function findHiringThread(sub: string): Promise<RedditPost | null> {
  // Stickied threads appear in `hot`. Get the hot feed and look for hiring-related titles.
  const posts = await fetchSubreddit(sub, 'hot', 25);
  const candidates = posts.filter(
    (p) => p.stickied && /(hiring|who['']?s hiring|recruitment|jobs? thread)/i.test(p.title),
  );
  return candidates[0] ?? null;
}

/** Fetch a thread's top-level comments via Reddit's JSON API. */
export async function fetchThreadComments(permalink: string): Promise<Array<{ body: string; author: string; permalink: string }>> {
  const url = `https://www.reddit.com${permalink}.json?limit=500`;
  const r = await fetch(url, { headers: { 'user-agent': UA } });
  if (!r.ok) throw new Error(`reddit thread ${permalink} → ${r.status}`);
  const data = (await r.json()) as Array<{ data?: { children?: Array<{ kind: string; data: any }> } }>;
  // data[0] is the post itself, data[1] is the comments listing
  const comments = data[1]?.data?.children ?? [];
  return comments
    .filter((c) => c.kind === 't1')
    .map((c) => ({ body: String(c.data.body ?? ''), author: String(c.data.author ?? ''), permalink: String(c.data.permalink ?? '') }));
}

/**
 * Parse a subreddit post into a RawPosting. Returns null if it's not a job.
 * Convention varies per sub - we pass `style` to choose the right filter.
 */
export function parseRedditPost(post: RedditPost, sub: string, style: 'tagged' | 'all'): RawPosting | null {
  // Skip mod / meta posts
  if (post.author === 'AutoModerator' || post.stickied) return null;

  let title = post.title.trim();
  if (style === 'tagged') {
    // Require [HIRING] tag (or flair) - skip [SEEKING], [TASK], etc.
    const isHiring = /\[hiring\]/i.test(title) || /^hiring$/i.test(post.link_flair_text ?? '');
    if (!isHiring) return null;
    title = title.replace(/^\[hiring\]\s*/i, '').trim();
  }
  // For style=all (r/IndianITHiring etc), accept everything not a [SEEKING]/[ADVICE]
  if (style === 'all') {
    if (/\[(seeking|advice|discussion|meta)\]/i.test(title)) return null;
  }

  // Find first URL in selftext (often the apply link)
  const urlMatch = (post.selftext ?? '').match(/https?:\/\/[^\s)>"'\]]+/);
  const url = urlMatch ? urlMatch[0] : `https://reddit.com${post.permalink}`;

  return {
    company_id: `reddit-${sub}`,
    title: title.slice(0, 200),
    url,
    location: '',
    department: `r/${sub}`,
    description: (post.selftext ?? '').slice(0, 3000),
    updated_at: new Date(post.created_utc * 1000).toISOString(),
  };
}

/** Parse a comment in a monthly hiring thread (similar to HN format). */
export function parseRedditComment(comment: { body: string; permalink: string }, sub: string): RawPosting | null {
  const body = comment.body ?? '';
  if (body.length < 30) return null;
  const lines = body.split('\n').map((l) => l.trim()).filter(Boolean);
  const firstLine = lines[0] ?? '';

  // Skip non-job comments (questions, replies, etc.)
  if (/^(thanks|thank you|reply|good luck|same|interested|^remindme)/i.test(firstLine)) return null;

  // Try to extract company + role from first line via common separators
  const segments = firstLine.split(/\s*[|•·]\s*/);
  const company = (segments[0] ?? '').slice(0, 80);
  const title = (segments[1] ?? firstLine).slice(0, 200);

  const urlMatch = body.match(/https?:\/\/[^\s)>"'\]]+/);
  const url = urlMatch ? urlMatch[0] : `https://reddit.com${comment.permalink}`;

  return {
    company_id: slugify(company) || `reddit-${sub}`,
    title,
    url,
    location: '',
    department: `r/${sub}`,
    description: body.slice(0, 3000),
  };
}

function slugify(s: string): string {
  return s.toLowerCase().replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
}
