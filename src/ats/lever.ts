// Lever public postings API. No auth.
//   https://api.lever.co/v0/postings/{company_slug}?mode=json
// API sometimes returns an array, sometimes a wrapped object {data: []} or {ok: 0, error: '...'}.
// We handle both shapes.

import { fetch } from 'undici';
import type { ATSAdapter } from './adapter.js';
import type { Company, RawPosting } from '../types.js';

export class LeverAdapter implements ATSAdapter {
  readonly name = 'lever';

  supports(company: Company): boolean {
    return company.ats === 'lever';
  }

  async list(company: Company): Promise<RawPosting[]> {
    const slug = extractSlug(company);
    const r = await fetch(`https://api.lever.co/v0/postings/${slug}?mode=json`);
    if (!r.ok) throw new Error(`lever ${company.id} → ${r.status}`);
    const raw = (await r.json()) as unknown;

    // Normalize: handle array, wrapped {data: [...]}, or error envelope {ok: 0, error: ...}
    let postings: any[] = [];
    if (Array.isArray(raw)) {
      postings = raw;
    } else if (raw && typeof raw === 'object') {
      const obj = raw as any;
      if (Array.isArray(obj.data)) postings = obj.data;
      else if (obj.ok === 0 || obj.error) throw new Error(`lever ${company.id}: ${obj.error || 'error'}`);
      else postings = []; // unknown shape - empty, don't throw
    }

    return postings.map((p) => ({
      company_id: company.id,
      title: String(p.text ?? p.title ?? ''),
      url: String(p.hostedUrl ?? p.applyUrl ?? ''),
      location: p.categories?.location ?? p.location ?? '',
      department: p.categories?.team ?? p.team ?? '',
      updated_at: p.createdAt ? new Date(p.createdAt).toISOString() : '',
      description: stripHtml(p.descriptionPlain ?? p.description ?? ''),
    })).filter((p) => p.title && p.url);
  }
}

function extractSlug(c: Company): string {
  const m = c.careers_url.match(/lever\.co\/([\w-]+)/);
  return m?.[1] ?? c.id;
}

function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 4000);
}
