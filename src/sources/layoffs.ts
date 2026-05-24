// Layoffs source. Used as a REVERSE signal: companies in a layoff cycle are NOT a
// good warm target, even if their ATS is open. We downrank their roles for ~90 days.
//
// We use TechCrunch's layoffs RSS rather than scraping layoffs.fyi's Airtable embed
// (no official API, fragile). TC publishes most material layoff events under their
// dedicated tag, which gives us a stable RSS firehose.

import { fetchRss, type RssItem } from './rss.js';

export interface LayoffEvent {
  company: string;
  slug: string;
  date: string;          // YYYY-MM-DD
  size: string;          // raw size string, eg "200 employees" / "30% of staff" / ""
  url: string;
  headline: string;
  source: string;
}

const FEEDS: Array<{ url: string; tag: string }> = [
  { url: 'https://techcrunch.com/tag/layoffs/feed/', tag: 'techcrunch-layoffs' },
];

// Pattern: "<Company> lays off N" / "<Company> cuts N" / "<Company> slashes N" / "<Company> axes N"
// Captures: company (leading caps) + optional size (digits + unit).
const LAYOFF_RE = /^(?<company>[A-Z][\w&\-.\s]{1,60}?)(?:[,.]\s+[^,]+,?)?\s+(?:has\s+|just\s+|is\s+|to\s+|will\s+)?(?:lays?\s+off|laid\s+off|cuts?|cutting|slashes|slashed|axes|axed|trimm(?:ed|ing)|reduces|reducing)\s+(?<size>(?:up\s+to\s+|nearly\s+|around\s+|over\s+|about\s+)?(?:\d+(?:,\d+)?(?:%)?(?:\s+(?:employees?|staff|workers?|workforce|jobs?|people|of\s+(?:its|the))?)?))/i;

const PREFIX_STRIP = /^(?:How\s+|Why\s+|Inside\s+|Report:\s+|Exclusive:\s+|Update:\s+|Breaking:\s+)/i;

const SLUG_BLACKLIST = new Set([
  'the', 'a', 'an', 'this', 'that', 'how', 'why', 'inside', 'report', 'exclusive', 'update', 'breaking',
  'tech', 'startup', 'startups', 'companies', 'workers', 'employees',
]);

export async function fetchLayoffEvents(): Promise<LayoffEvent[]> {
  const seen = new Set<string>();
  const out: LayoffEvent[] = [];
  for (const f of FEEDS) {
    let items: RssItem[] = [];
    try {
      items = await fetchRss(f.url);
    } catch (e: any) {
      console.warn(`! ${f.tag}: ${e.message}`);
      continue;
    }
    for (const item of items) {
      const ev = parseLayoffHeadline(item, f.tag);
      if (!ev) continue;
      if (seen.has(ev.url)) continue;
      seen.add(ev.url);
      out.push(ev);
    }
  }
  return out;
}

export function parseLayoffHeadline(item: RssItem, sourceTag: string): LayoffEvent | null {
  const headline = item.title.trim();
  if (!headline) return null;
  const cleaned = headline.replace(PREFIX_STRIP, '');
  const m = cleaned.match(LAYOFF_RE);
  if (!m || !m.groups) return null;

  const companyRaw = m.groups.company.trim().replace(/[.,]+$/, '');
  const slug = slugCompany(companyRaw);
  if (!slug || SLUG_BLACKLIST.has(slug)) return null;

  return {
    company: companyRaw,
    slug,
    date: item.pubDate ? new Date(item.pubDate).toISOString().slice(0, 10) : '',
    size: (m.groups.size ?? '').trim(),
    url: item.link,
    headline,
    source: sourceTag,
  };
}

function slugCompany(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(inc|llc|ltd|corp|corporation|holdings|labs|technologies|technology|systems|software|ai)\b\.?/g, '')
    .replace(/[^\w]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

/** Re-used from funding.ts intent: conservative fuzzy match between TSV co name + event slug. */
export function layoffMatch(coName: string, eventSlug: string): boolean {
  const a = slugCompany(coName);
  if (!a || !eventSlug) return false;
  if (a === eventSlug) return true;
  const aShort = a.replace(/-?(ai|labs?|inc|hq|app)$/, '');
  const eShort = eventSlug.replace(/-?(ai|labs?|inc|hq|app)$/, '');
  if (aShort === eShort && aShort.length >= 4) return true;
  return false;
}

/** Days since a date string. Used to enforce the 90-day cooldown. */
export function daysSince(isoDate: string): number {
  if (!isoDate) return Infinity;
  const then = new Date(isoDate).getTime();
  if (Number.isNaN(then)) return Infinity;
  return Math.floor((Date.now() - then) / (24 * 60 * 60 * 1000));
}
