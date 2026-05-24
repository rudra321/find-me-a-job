// Search via Anthropic's server-side web_search tool. Default when no other provider is configured.

import Anthropic from '@anthropic-ai/sdk';
import { fetch } from 'undici';
import type { SearchProvider } from './provider.js';
import type { SearchResult } from '../types.js';

export class ClaudeSearch implements SearchProvider {
  readonly name = 'claude';
  private client: Anthropic;

  constructor(apiKey: string) {
    if (!apiKey) throw new Error('ANTHROPIC_API_KEY required for ClaudeSearch');
    this.client = new Anthropic({ apiKey });
  }

  async search(query: string, opts: { maxResults?: number } = {}): Promise<SearchResult[]> {
    const maxResults = opts.maxResults ?? 5;
    const response = await this.client.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 2048,
      tools: [
        {
          type: 'web_search_20250305',
          name: 'web_search',
          max_uses: 1,
        } as any,
      ],
      messages: [
        {
          role: 'user',
          content: `Search the web for: ${query}\n\nReturn up to ${maxResults} results as a JSON array of {title, url, snippet}. Reply with ONLY the JSON array, no prose.`,
        },
      ],
    });

    // Walk content blocks for the final text
    const textBlock = response.content.find((b) => b.type === 'text') as { text: string } | undefined;
    if (!textBlock) return [];
    return parseResultsFromText(textBlock.text);
  }

  async fetchUrl(url: string): Promise<string> {
    const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (scout)' } });
    if (!r.ok) throw new Error(`fetch ${url} → ${r.status}`);
    return await r.text();
  }
}

function parseResultsFromText(text: string): SearchResult[] {
  const match = text.match(/\[[\s\S]*\]/);
  if (!match) return [];
  try {
    const parsed = JSON.parse(match[0]);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((r) => r && typeof r === 'object')
      .map((r) => ({ title: String(r.title ?? ''), url: String(r.url ?? ''), snippet: String(r.snippet ?? '') }));
  } catch {
    return [];
  }
}
