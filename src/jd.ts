// Fetch a job description from any URL. Tries ATS JSON endpoints first
// (richer text), falls back to plain HTML fetch + tag strip.

import { fetch } from 'undici';

export async function fetchJD(url: string): Promise<string> {
  // Greenhouse: convert /jobs/<id> to API
  const ghMatch = url.match(/greenhouse\.io\/(?:embed\/job_app\?for=([\w-]+)|.*\/jobs\/(\d+))/);
  if (ghMatch) {
    const [, boardToken, jobId] = ghMatch;
    if (jobId) {
      try {
        const m = url.match(/greenhouse\.io\/([\w-]+)\//);
        const token = m?.[1] ?? boardToken;
        const r = await fetch(`https://boards-api.greenhouse.io/v1/boards/${token}/jobs/${jobId}?content=true`);
        if (r.ok) {
          const data = (await r.json()) as { content?: string; title?: string; location?: { name: string } };
          return strip(`${data.title ?? ''}\n${data.location?.name ?? ''}\n\n${data.content ?? ''}`);
        }
      } catch { /* fall through */ }
    }
  }

  // Plain fetch + strip
  try {
    const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; scout/1.0)' } });
    if (!r.ok) return `(could not fetch JD: ${r.status})`;
    return strip(await r.text());
  } catch (e: any) {
    return `(fetch error: ${e.message})`;
  }
}

function strip(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 6000);
}
