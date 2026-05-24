// `discover <query>` - uses the configured SearchProvider to find new companies/jobs we don't know yet.

import { makeSearchProvider } from '../search/provider.js';
import { readCompanies } from '../db.js';

export async function runDiscover(query: string): Promise<void> {
  if (!query) {
    console.log('usage: discover "<search query>" - e.g. discover "founding engineer AI startup India May 2026"');
    return;
  }
  const provider = makeSearchProvider();
  const knownCos = new Set(readCompanies().map((c) => c.name.toLowerCase()));
  console.log(`searching via ${provider.name}: "${query}"`);
  const results = await provider.search(query, { maxResults: 10 });
  for (const r of results) {
    const known = Array.from(knownCos).some((c) => r.title.toLowerCase().includes(c) || r.snippet.toLowerCase().includes(c));
    const marker = known ? '[known]' : '[NEW]';
    console.log(`\n${marker} ${r.title}`);
    console.log(`        ${r.url}`);
    if (r.snippet) console.log(`        ${r.snippet.slice(0, 200)}`);
  }
  console.log(`\n${results.length} result(s). Manually review NEW ones and add to db/companies.tsv if relevant.`);
}
