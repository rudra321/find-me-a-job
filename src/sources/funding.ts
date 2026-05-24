// Funding-signal source. Pulls TechCrunch's funding + venture RSS feeds,
// extracts the lead company name + round + amount + date from each headline.
// Recently-funded companies are 5-10x more likely to be actively hiring than
// the baseline, so this layer becomes a "warm signal" we cross-match against
// job postings in jobs.tsv.

import { fetchRss, type RssItem } from './rss.js';

export interface FundingEvent {
  company: string;       // best-effort extracted name (e.g. "Acme")
  slug: string;          // normalized lower-kebab for matching
  amount: string;        // raw amount string e.g. "$25M", "$1.2B" (empty if not detected)
  round: string;         // "Seed", "Series A", "Series B", etc. (empty if not detected)
  date: string;          // ISO date (YYYY-MM-DD)
  source: string;        // 'techcrunch-funding' / 'techcrunch-venture'
  url: string;
  headline: string;
}

// TechCrunch publishes funding stories at these RSS endpoints (verified live May 2026).
const FEEDS: Array<{ url: string; tag: string }> = [
  { url: 'https://techcrunch.com/category/venture/feed/', tag: 'techcrunch-venture' },
  { url: 'https://techcrunch.com/tag/funding/feed/',      tag: 'techcrunch-funding' },
];

// TC headlines come in a few shapes. Strip these noise prefixes before pattern-matching.
const PREFIX_STRIP = /^(?:How\s+|Why\s+|Meet\s+|Inside\s+|At\s+|This\s+|Exclusive:\s+|Update:\s+|Breaking:\s+|Report:\s+|Op-Ed:\s+|\d+\s+(?:UC\s+|MIT\s+|Stanford\s+|Harvard\s+)?(?:Berkeley\s+)?(?:college\s+|university\s+)?(?:dropouts?|grads?|alumni|founders?|engineers?|students?)\s+(?:just\s+|have\s+|are\s+)?)/i;

// Pattern: "<Company>, ... raises $X[M|B] in Series Y" / "...closes $X[M|B] [Series Y]" / "Acme nabs $25M"
// Company is the leading capitalized token sequence before the raise verb.
const RAISE_RE = /^(?<company>[A-Z][\w&\-.\s]{1,60}?)(?:[,.]\s+the\s+[^,]+,?)?\s+(?:has\s+|just\s+)?(?:raised|closed|nabs?|nabbed|banks?|locked\s+up|secured?|landed|picks?\s+up)\s+(?:up\s+to\s+|nearly\s+|around\s+|over\s+)?\$(?<amount>[\d.]+\s*[BbMmKk])(?:\s+(?:in|at|on|to)\s+(?:a\s+|its\s+|the\s+)?(?<round>[A-Za-z\s-]+?(?:round|funding|seed|series\s+[A-Z]|extension)))?/;

const SLUG_BLACKLIST = new Set([
  'announces', 'launches', 'unveils', 'introduces', 'this', 'that', 'these', 'those',
  'the', 'a', 'an', 'startup', 'startups', 'companies', 'firm', 'fund',
  'how', 'why', 'meet', 'inside', 'at', 'exclusive', 'update', 'breaking', 'report',
  'i', 'we', 'they', 'you', 'it',
]);

export async function fetchFundingEvents(): Promise<FundingEvent[]> {
  const seen = new Set<string>();
  const out: FundingEvent[] = [];

  for (const f of FEEDS) {
    let items: RssItem[] = [];
    try {
      items = await fetchRss(f.url);
    } catch (e: any) {
      console.warn(`! ${f.tag}: ${e.message}`);
      continue;
    }
    for (const item of items) {
      const event = parseFundingHeadline(item, f.tag);
      if (!event) continue;
      if (seen.has(event.url)) continue;
      seen.add(event.url);
      out.push(event);
    }
  }
  return out;
}

export function parseFundingHeadline(item: RssItem, sourceTag: string): FundingEvent | null {
  const headline = item.title.trim();
  if (!headline) return null;

  // Strip noise prefixes ("How Lucra raised..." → "Lucra raised...")
  const cleaned = headline.replace(PREFIX_STRIP, '');
  const m = cleaned.match(RAISE_RE);
  if (!m || !m.groups) return null;

  const companyRaw = m.groups.company.trim().replace(/[.,]+$/, '');
  const slug = slugCompany(companyRaw);
  if (!slug || SLUG_BLACKLIST.has(slug)) return null;

  return {
    company: companyRaw,
    slug,
    amount: `$${m.groups.amount.replace(/\s+/g, '')}`,
    round: (m.groups.round ?? '').trim().toLowerCase(),
    date: item.pubDate ? new Date(item.pubDate).toISOString().slice(0, 10) : '',
    source: sourceTag,
    url: item.link,
    headline,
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

/**
 * Fuzzy-matches a company name (eg from companies.tsv) against a funding-event slug.
 * Returns true if either is a prefix/contains-relation of the other after slugification.
 * Conservative on purpose - false positives waste cover-letter LLM calls.
 */
export function fundingMatch(coName: string, eventSlug: string): boolean {
  const a = slugCompany(coName);
  if (!a || !eventSlug) return false;
  if (a === eventSlug) return true;
  // Loose containment for things like "acme-ai" vs "acme"
  const aShort = a.replace(/-?(ai|labs?|inc|hq|app)$/, '');
  const eShort = eventSlug.replace(/-?(ai|labs?|inc|hq|app)$/, '');
  if (aShort === eShort && aShort.length >= 4) return true;
  return false;
}
