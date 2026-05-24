// Fallback HTML scrape for `custom` careers pages (Sarvam, Krutrim, etc.).
// Strategy: fetch page, extract anything that looks like a job link via regex heuristics.
// Lower precision than ATS APIs but covers the long tail.

import { fetch } from 'undici';
import type { ATSAdapter } from './adapter.js';
import type { Company, RawPosting } from '../types.js';

export class ScrapeAdapter implements ATSAdapter {
  readonly name = 'scrape';

  supports(company: Company): boolean {
    return company.ats === 'custom';
  }

  async list(company: Company): Promise<RawPosting[]> {
    const r = await fetch(company.careers_url, {
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; scout/1.0)' },
    });
    if (!r.ok) throw new Error(`scrape ${company.id} → ${r.status}`);
    const html = await r.text();

    // Heuristic: find <a> tags whose href looks like a job URL.
    // Job-link patterns: /careers/jobs/<uuid>, /jobs/<slug>, /careers/<slug>, /apply/<id>, etc.
    const jobLinkRe = /<a[^>]+href=["']([^"']*\/(?:jobs|careers|apply|positions|openings|listing)\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    const seen = new Set<string>();
    const out: RawPosting[] = [];
    let m: RegExpExecArray | null;
    while ((m = jobLinkRe.exec(html)) !== null) {
      const rawHref = m[1];
      const text = stripHtml(m[2]).trim();
      if (!text || text.length > 200) continue;
      const url = resolveUrl(rawHref, company.careers_url);
      if (seen.has(url)) continue;
      seen.add(url);
      out.push({
        company_id: company.id,
        title: text,
        url,
        location: '',
        department: '',
        description: '',
      });
    }
    return out;
  }
}

function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function resolveUrl(href: string, base: string): string {
  try {
    return new URL(href, base).toString();
  } catch {
    return href;
  }
}
