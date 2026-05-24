// Tavily - search API built for AI agents. Free tier ~1K queries/month.
// https://docs.tavily.com

import { fetch } from 'undici';
import type { SearchProvider } from './provider.js';
import type { SearchResult } from '../types.js';

export class TavilySearch implements SearchProvider {
  readonly name = 'tavily';
  constructor(private apiKey: string) {
    if (!apiKey) throw new Error('TAVILY_API_KEY required for TavilySearch');
  }

  async search(query: string, opts: { maxResults?: number } = {}): Promise<SearchResult[]> {
    const r = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        api_key: this.apiKey,
        query,
        max_results: opts.maxResults ?? 5,
        search_depth: 'basic',
      }),
    });
    if (!r.ok) throw new Error(`tavily ${r.status}`);
    const data = (await r.json()) as { results?: Array<{ title: string; url: string; content: string }> };
    return (data.results ?? []).map((x) => ({ title: x.title, url: x.url, snippet: x.content }));
  }

  async fetchUrl(url: string): Promise<string> {
    const r = await fetch('https://api.tavily.com/extract', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ api_key: this.apiKey, urls: [url] }),
    });
    if (!r.ok) {
      // fall back to plain GET
      const direct = await fetch(url);
      return await direct.text();
    }
    const data = (await r.json()) as { results?: Array<{ raw_content: string }> };
    return data.results?.[0]?.raw_content ?? '';
  }
}
