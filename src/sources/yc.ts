// YC public jobs page: ycombinator.com/jobs - lists all current YC-startup openings.
// HTML, parseable. URLs follow pattern /companies/<slug>/jobs/<jobId>-<role-slug>.

import { fetch } from 'undici';
import type { RawPosting } from '../types.js';

interface YcJobLink {
  companySlug: string;
  jobId: string;
  roleSlug: string;
  url: string;
  title: string;
}

export async function fetchYcJobs(): Promise<YcJobLink[]> {
  const r = await fetch('https://www.ycombinator.com/jobs', {
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; scout/1.0)' },
  });
  if (!r.ok) throw new Error(`yc jobs page → ${r.status}`);
  const html = await r.text();

  // Extract /companies/<slug>/jobs/<id>-<role> hrefs
  const jobLinkRe = /href="(\/companies\/([\w-]+)\/jobs\/([\w-]+))"/g;
  const seen = new Set<string>();
  const out: YcJobLink[] = [];
  let m: RegExpExecArray | null;
  while ((m = jobLinkRe.exec(html)) !== null) {
    const [, path, companySlug, idAndRole] = m;
    if (seen.has(path)) continue;
    seen.add(path);
    const dash = idAndRole.indexOf('-');
    const jobId = dash > 0 ? idAndRole.slice(0, dash) : idAndRole;
    const roleSlug = dash > 0 ? idAndRole.slice(dash + 1) : '';
    out.push({
      companySlug,
      jobId,
      roleSlug,
      url: `https://www.ycombinator.com${path}`,
      title: roleSlug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
    });
  }
  return out;
}

/** Fetch full JD for a YC job by URL (HTML scrape). */
export async function fetchYcJobDetail(url: string): Promise<{ title: string; description: string; location: string }> {
  const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; scout/1.0)' } });
  if (!r.ok) return { title: '', description: '', location: '' };
  const html = await r.text();
  // YC jobs page has __NEXT_DATA__ JSON blob with structured data
  const nextDataMatch = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
  if (nextDataMatch) {
    try {
      const data = JSON.parse(nextDataMatch[1]);
      const job = findJobInProps(data);
      if (job) {
        return {
          title: String(job.title ?? ''),
          description: stripHtml(String(job.description ?? job.body ?? '')).slice(0, 4000),
          location: String(job.location ?? ''),
        };
      }
    } catch { /* fall through */ }
  }
  // Fallback to raw HTML strip
  return {
    title: '',
    description: stripHtml(html).slice(0, 4000),
    location: '',
  };
}

function findJobInProps(data: any): any {
  // Recursive search for an object that looks like a job
  const queue: any[] = [data];
  while (queue.length) {
    const node = queue.shift();
    if (!node || typeof node !== 'object') continue;
    if (node.title && (node.description || node.body || node.responsibilities)) return node;
    for (const v of Object.values(node)) queue.push(v);
    if (queue.length > 500) break; // bound search
  }
  return null;
}

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function ycLinkToPosting(link: YcJobLink, detail?: { title: string; description: string; location: string }): RawPosting {
  return {
    company_id: link.companySlug,
    title: detail?.title || link.title || 'Untitled',
    url: link.url,
    location: detail?.location ?? '',
    department: 'yc-public',
    description: detail?.description ?? '',
  };
}
