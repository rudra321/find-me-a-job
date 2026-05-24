// Ashby public job-board API. No auth.
//   https://api.ashbyhq.com/posting-api/job-board/{org_slug}
// Org slug is the subdomain on jobs.ashbyhq.com OR the path on a custom careers page.

import { fetch } from 'undici';
import type { ATSAdapter } from './adapter.js';
import type { Company, RawPosting } from '../types.js';

export class AshbyAdapter implements ATSAdapter {
  readonly name = 'ashby';

  supports(company: Company): boolean {
    return company.ats === 'ashby';
  }

  async list(company: Company): Promise<RawPosting[]> {
    const slug = extractSlug(company);
    const r = await fetch(`https://api.ashbyhq.com/posting-api/job-board/${slug}?includeCompensation=true`);
    if (!r.ok) throw new Error(`ashby ${company.id} → ${r.status}`);
    const data = (await r.json()) as { jobs?: any[] };
    return (data.jobs ?? []).map((j) => ({
      company_id: company.id,
      title: String(j.title ?? ''),
      url: String(j.jobUrl ?? j.applyUrl ?? ''),
      location: j.location ?? '',
      department: j.department ?? j.team ?? '',
      updated_at: j.publishedAt ?? '',
      description: stripHtml(j.descriptionHtml ?? j.descriptionPlain ?? ''),
    }));
  }
}

function extractSlug(c: Company): string {
  const m = c.careers_url.match(/jobs\.ashbyhq\.com\/([\w-]+)/);
  return m?.[1] ?? c.id;
}

function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 4000);
}
