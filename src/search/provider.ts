// Abstract search backend. Swap implementations by changing SEARCH_PROVIDER env var.

import type { SearchResult } from '../types.js';

export interface SearchProvider {
  readonly name: string;
  search(query: string, opts?: { maxResults?: number }): Promise<SearchResult[]>;
  fetchUrl(url: string): Promise<string>;
}

import { config } from '../config.js';
import { ClaudeSearch } from './claude.js';
import { TavilySearch } from './tavily.js';
import { BraveSearch } from './brave.js';

export function makeSearchProvider(): SearchProvider {
  switch (config.searchProvider) {
    case 'tavily':
      return new TavilySearch(config.tavilyKey);
    case 'brave':
      return new BraveSearch(config.braveKey);
    case 'google':
      throw new Error('Google CSE not yet implemented - add src/search/google.ts');
    case 'claude':
    default:
      return new ClaudeSearch(config.anthropicApiKey);
  }
}
