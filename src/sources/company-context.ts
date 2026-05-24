// Company-context fetchers. Used by `scout context <id>` to build a pack of
// "what's happening at this company right now" that gets injected into cover
// letter drafts. The "1% details" (recent launch, public engineering blog
// reference) are what hiring managers actually respond to.

import { fetch } from 'undici';
import { fetchRss } from './rss.js';

export interface BlogPost {
  title: string;
  link: string;
  date: string;        // YYYY-MM-DD
  snippet: string;
}

const UA = 'Mozilla/5.0 (compatible; scout/1.0)';

/** Fetch homepage HTML and find any <link rel="alternate"> RSS/Atom feed URLs. */
export async function discoverFeeds(domain: string): Promise<string[]> {
  const url = domain.startsWith('http') ? domain : `https://${domain}`;
  try {
    const r = await fetch(url, { headers: { 'user-agent': UA }, redirect: 'follow' });
    if (!r.ok) return guessFeedUrls(url);
    const html = await r.text();
    const feeds = new Set<string>();
    // <link rel="alternate" type="application/rss+xml" href="...">
    const re = /<link\s+[^>]*rel=["']alternate["'][^>]*>/gi;
    for (const m of html.match(re) ?? []) {
      const typeMatch = m.match(/type=["']([^"']+)["']/i);
      const hrefMatch = m.match(/href=["']([^"']+)["']/i);
      if (!hrefMatch) continue;
      if (typeMatch && !/rss|atom|xml/i.test(typeMatch[1])) continue;
      feeds.add(absoluteUrl(hrefMatch[1], url));
    }
    if (feeds.size === 0) return guessFeedUrls(url);
    return [...feeds];
  } catch {
    return guessFeedUrls(url);
  }
}

function guessFeedUrls(base: string): string[] {
  const stripped = base.replace(/\/$/, '');
  return [
    `${stripped}/blog/feed`,
    `${stripped}/blog/rss`,
    `${stripped}/blog/feed.xml`,
    `${stripped}/blog/rss.xml`,
    `${stripped}/feed`,
    `${stripped}/rss`,
    `${stripped}/feed.xml`,
    `${stripped}/blog`,
  ];
}

function absoluteUrl(href: string, base: string): string {
  try { return new URL(href, base).toString(); }
  catch { return href; }
}

/** Try each candidate feed URL until one parses with items. Returns up to N posts. */
export async function fetchRecentBlogPosts(domain: string, maxPosts = 10, maxAgeDays = 60): Promise<BlogPost[]> {
  const candidates = await discoverFeeds(domain);
  const cutoff = Date.now() - maxAgeDays * 86400 * 1000;
  for (const url of candidates) {
    try {
      const items = await fetchRss(url);
      if (!items.length) continue;
      const posts: BlogPost[] = items
        .map((it) => ({
          title: it.title,
          link: it.link,
          date: it.pubDate ? new Date(it.pubDate).toISOString().slice(0, 10) : '',
          snippet: it.description.slice(0, 300),
        }))
        .filter((p) => {
          if (!p.date) return true;
          return new Date(p.date).getTime() >= cutoff;
        })
        .slice(0, maxPosts);
      if (posts.length) return posts;
    } catch {
      continue;
    }
  }
  return [];
}

export interface GhRelease { name: string; tag: string; published_at: string; url: string; }

/** Fetch the org's most recent GitHub releases across all repos. */
export async function fetchRecentReleases(org: string, maxRepos = 5, maxAgeDays = 60): Promise<GhRelease[]> {
  // Light dependency on github.ts (avoid circular): inline the calls.
  const apiHeaders: Record<string, string> = {
    'user-agent': 'scout-cli',
    accept: 'application/vnd.github+json',
  };
  if (process.env.GITHUB_TOKEN) apiHeaders.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

  let repos: Array<{ name: string }> = [];
  try {
    const r = await fetch(`https://api.github.com/orgs/${encodeURIComponent(org)}/repos?sort=pushed&per_page=${maxRepos}`, { headers: apiHeaders });
    if (!r.ok) return [];
    repos = (await r.json() as Array<{ name: string; archived: boolean; fork: boolean }>).filter((x) => !x.archived && !x.fork);
  } catch { return []; }

  const cutoff = Date.now() - maxAgeDays * 86400 * 1000;
  const out: GhRelease[] = [];
  for (const repo of repos.slice(0, maxRepos)) {
    try {
      const r = await fetch(`https://api.github.com/repos/${org}/${repo.name}/releases?per_page=3`, { headers: apiHeaders });
      if (!r.ok) continue;
      const rels = await r.json() as Array<{ name: string; tag_name: string; published_at: string; html_url: string }>;
      for (const rel of rels) {
        if (!rel.published_at) continue;
        if (new Date(rel.published_at).getTime() < cutoff) continue;
        out.push({
          name: rel.name || rel.tag_name,
          tag: rel.tag_name,
          published_at: rel.published_at.slice(0, 10),
          url: rel.html_url,
        });
      }
    } catch {
      continue;
    }
  }
  return out.sort((a, b) => b.published_at.localeCompare(a.published_at)).slice(0, 10);
}
