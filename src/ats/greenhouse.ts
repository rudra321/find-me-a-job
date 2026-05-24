// Greenhouse public job-board API. No auth.
//   https://boards-api.greenhouse.io/v1/boards/{board_token}/jobs
// board_token is usually the company's slug - we extract from the careers URL or use the company id.

import { fetch } from 'undici';
import type { ATSAdapter } from './adapter.js';
import type { Company, RawPosting } from '../types.js';

export class GreenhouseAdapter implements ATSAdapter {
  readonly name = 'greenhouse';

  supports(company: Company): boolean {
    return company.ats === 'greenhouse';
  }

  async list(company: Company): Promise<RawPosting[]> {
    const token = extractBoardToken(company);
    const r = await fetch(`https://boards-api.greenhouse.io/v1/boards/${token}/jobs?content=true`);
    if (!r.ok) {
      // some companies use boards-api with token = job-boards subdomain
      // try alternate
      const altR = await fetch(`https://job-boards.greenhouse.io/api/v1/boards/${token}/jobs`);
      if (!altR.ok) throw new Error(`greenhouse ${company.id} → ${r.status}`);
      return parseGreenhouseJobs((await altR.json()) as any, company.id);
    }
    return parseGreenhouseJobs((await r.json()) as any, company.id);
  }
}

function extractBoardToken(c: Company): string {
  // jobs URL like https://boards.greenhouse.io/{token} or https://job-boards.greenhouse.io/{token}
  const m = c.careers_url.match(/greenhouse\.io\/(?:embed\/)?(?:job_board\?for=|jobs\/)?([\w-]+)/);
  if (m) return m[1];
  // Default to company id
  return c.id;
}

function parseGreenhouseJobs(data: { jobs?: any[] }, companyId: string): RawPosting[] {
  const jobs = data.jobs ?? [];
  return jobs.map((j) => ({
    company_id: companyId,
    title: String(j.title ?? ''),
    url: String(j.absolute_url ?? ''),
    location: j.location?.name ?? '',
    department: (j.departments ?? []).map((d: any) => d.name).join(', '),
    updated_at: j.updated_at ?? '',
    description: stripHtml(j.content ?? ''),
  }));
}

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 4000);
}
