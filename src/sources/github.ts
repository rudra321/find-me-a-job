// Thin GitHub REST client for scout. Used by oss-PR finder + GitHub-events scout.
// Auth: optional GITHUB_TOKEN env var. Unauthed = 60 req/hr; authed = 5000 req/hr.

import { fetch } from 'undici';

const API = 'https://api.github.com';

export interface GhOrg { login: string; description: string; type: string; }
export interface GhRepo {
  full_name: string;
  name: string;
  description: string;
  stargazers_count: number;
  open_issues_count: number;
  pushed_at: string;
  topics: string[];
  language: string;
  html_url: string;
  archived: boolean;
  fork: boolean;
}
export interface GhIssue {
  title: string;
  html_url: string;
  number: number;
  labels: Array<{ name: string }>;
  body: string;
  comments: number;
  created_at: string;
  updated_at: string;
}

function authHeaders(): Record<string, string> {
  const token = process.env.GITHUB_TOKEN ?? '';
  const h: Record<string, string> = {
    'user-agent': 'scout-cli',
    accept: 'application/vnd.github+json',
    'x-github-api-version': '2022-11-28',
  };
  if (token) h.authorization = `Bearer ${token}`;
  return h;
}

async function gh<T>(path: string): Promise<T> {
  const r = await fetch(`${API}${path}`, { headers: authHeaders() });
  if (r.status === 403 || r.status === 429) {
    const reset = r.headers.get('x-ratelimit-reset');
    const resetIn = reset ? Math.max(0, Math.floor(Number(reset) - Date.now() / 1000)) : '?';
    throw new Error(`github rate-limited (${r.status}). reset in ~${resetIn}s. set GITHUB_TOKEN in .env for 5000 req/hr.`);
  }
  if (!r.ok) throw new Error(`github ${path} -> ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r.json() as Promise<T>;
}

/** Search for an org by company name. Returns the most-likely match (top result). */
export async function findOrg(companyName: string): Promise<GhOrg | null> {
  const q = encodeURIComponent(`${companyName} type:org`);
  const data = await gh<{ items: GhOrg[] }>(`/search/users?q=${q}&per_page=5`);
  if (!data.items?.length) return null;
  // Prefer exact-name match if present
  const slug = companyName.toLowerCase().replace(/[^\w]+/g, '');
  const exact = data.items.find((o) => o.login.toLowerCase().replace(/[^\w]+/g, '') === slug);
  return exact ?? data.items[0];
}

/** List an org's public repos sorted by recent activity. */
export async function listOrgRepos(org: string, limit = 30): Promise<GhRepo[]> {
  const data = await gh<GhRepo[]>(`/orgs/${encodeURIComponent(org)}/repos?sort=pushed&per_page=${limit}`);
  return data.filter((r) => !r.archived && !r.fork);
}

/**
 * Search for beginner-friendly open issues in a repo.
 * Uses the GH search API which respects standard labels.
 */
export async function findBeginnerIssues(orgRepo: string, max = 5): Promise<GhIssue[]> {
  const labels = ['"good first issue"', '"help wanted"', '"good-first-issue"', '"help-wanted"'];
  const q = encodeURIComponent(`repo:${orgRepo} is:issue is:open (${labels.map((l) => `label:${l}`).join(' OR ')})`);
  const data = await gh<{ items: GhIssue[] }>(`/search/issues?q=${q}&per_page=${max}&sort=updated`);
  return data.items ?? [];
}
