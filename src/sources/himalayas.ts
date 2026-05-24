// Himalayas - remote job aggregator. Has a clean public JSON API.
// 101K+ jobs, supports seniority filter (we want "Mid-level").

import { fetch } from 'undici';
import type { RawPosting } from '../types.js';

interface HimalayasJob {
  title: string;
  excerpt: string;
  companyName: string;
  companySlug: string;
  employmentType: string;
  minSalary?: number;
  maxSalary?: number;
  seniority?: string[];
  currency?: string;
  locationRestrictions?: string[];
  categories?: string[];
  applicationLink?: string;
  guid?: string;
  pubDate?: string;
}

export async function fetchHimalayas(opts: { limit?: number } = {}): Promise<HimalayasJob[]> {
  const limit = opts.limit ?? 100;
  // Their API supports limit + offset. We pull recent mid-level / entry-level / senior jobs.
  const r = await fetch(`https://himalayas.app/jobs/api?limit=${limit}`, {
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; scout/1.0)' },
  });
  if (!r.ok) throw new Error(`himalayas ${r.status}`);
  const data = (await r.json()) as { jobs?: HimalayasJob[] };
  return data.jobs ?? [];
}

export function himalayasToPosting(job: HimalayasJob): RawPosting {
  return {
    company_id: slugify(job.companyName),
    title: job.title.slice(0, 200),
    url: job.applicationLink ?? job.guid ?? `https://himalayas.app/companies/${job.companySlug}`,
    location: (job.locationRestrictions ?? []).join(', '),
    department: `himalayas:${(job.seniority ?? []).join('|')}`,
    description: [
      `Seniority: ${(job.seniority ?? []).join(', ')}`,
      `Categories: ${(job.categories ?? []).join(', ')}`,
      job.minSalary ? `Salary: ${job.minSalary}-${job.maxSalary} ${job.currency ?? ''}` : '',
      '',
      job.excerpt,
    ].filter(Boolean).join('\n').slice(0, 4000),
    updated_at: job.pubDate ? new Date(job.pubDate).toISOString() : '',
  };
}

function slugify(s: string): string {
  return s.toLowerCase().replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'unknown';
}
