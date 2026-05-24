// Generic RSS 2.0 parser for job feeds. No external deps.
// Used by WeWorkRemotely + Remote OK + other RSS sources.

import { fetch } from 'undici';
import type { RawPosting } from '../types.js';

export interface RssItem {
  title: string;
  link: string;
  description: string;
  pubDate: string;
  category?: string;
  region?: string;
}

export async function fetchRss(url: string): Promise<RssItem[]> {
  const r = await fetch(url, {
    headers: {
      'user-agent': 'Mozilla/5.0 (compatible; scout/1.0; +mailto:rudra)',
      accept: 'application/rss+xml, application/xml, text/xml',
    },
    redirect: 'follow',
  });
  if (!r.ok) throw new Error(`rss ${url} → ${r.status}`);
  const xml = await r.text();
  return parseRss(xml);
}

function parseRss(xml: string): RssItem[] {
  const items: RssItem[] = [];
  const itemRe = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let m: RegExpExecArray | null;
  while ((m = itemRe.exec(xml)) !== null) {
    const body = m[1];
    items.push({
      title: decode(tag(body, 'title')),
      link: decode(tag(body, 'link')),
      description: decode(tag(body, 'description')),
      pubDate: decode(tag(body, 'pubDate')),
      category: decode(tag(body, 'category')),
      region: decode(tag(body, 'region')),
    });
  }
  return items;
}

function tag(xml: string, name: string): string {
  const re = new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)<\\/${name}>`, 'i');
  const m = xml.match(re);
  if (!m) return '';
  let v = m[1].trim();
  v = v.replace(/^<!\[CDATA\[/, '').replace(/\]\]>$/, '');
  return v.trim();
}

function decode(s: string): string {
  return s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Convert an RSS item to a normalized RawPosting. */
export function rssItemToPosting(item: RssItem, sourceId: string): RawPosting {
  // WWR titles are usually "Company: Role". Try to split.
  const colon = item.title.indexOf(':');
  const company = colon > 0 ? item.title.slice(0, colon).trim() : sourceId;
  const role = colon > 0 ? item.title.slice(colon + 1).trim() : item.title;

  return {
    company_id: slugify(company),
    title: role.slice(0, 200),
    url: item.link,
    location: item.region ?? '',
    department: sourceId,
    description: item.description.slice(0, 4000),
    updated_at: item.pubDate ? new Date(item.pubDate).toISOString() : '',
  };
}

function slugify(s: string): string {
  return s.toLowerCase().replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'unknown';
}
