// Brave Search API. Free tier 2000 queries/month, sign up at api.search.brave.com

import { fetch } from 'undici';
import type { SearchProvider } from './provider.js';
import type { SearchResult } from '../types.js';

export class BraveSearch implements SearchProvider {
  readonly name = 'brave';
  constructor(private apiKey: string) {
    if (!apiKey) throw new Error('BRAVE_SEARCH_API_KEY required for BraveSearch');
  }

  async search(query: string, opts: { maxResults?: number } = {}): Promise<SearchResult[]> {
    const params = new URLSearchParams({ q: query, count: String(opts.maxResults ?? 5) });
    const r = await fetch(`https://api.search.brave.com/res/v1/web/search?${params}`, {
      headers: { 'X-Subscription-Token': this.apiKey, accept: 'application/json' },
    });
    if (!r.ok) throw new Error(`brave ${r.status}`);
    const data = (await r.json()) as { web?: { results?: Array<{ title: string; url: string; description: string }> } };
    return (data.web?.results ?? []).map((x) => ({ title: x.title, url: x.url, snippet: x.description }));
  }

  async fetchUrl(url: string): Promise<string> {
    const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (scout)' } });
    if (!r.ok) throw new Error(`fetch ${url} → ${r.status}`);
    return await r.text();
  }
}
