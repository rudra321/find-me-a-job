// `scout layoffs` - pull TechCrunch layoffs RSS, record events to db/layoffs.tsv.
// Used as a REVERSE signal: jobs at companies in the layoff list within the last
// 90 days get a "📉 recent layoffs" warning in the queue.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { config } from '../config.js';
import { fetchLayoffEvents, type LayoffEvent } from '../sources/layoffs.js';

const FILE = () => join(config.dbDir, 'layoffs.tsv');
const HEADERS = ['date', 'company', 'slug', 'size', 'source', 'url', 'headline'] as const;

export async function runLayoffs(): Promise<void> {
  console.log('fetching TechCrunch layoffs feed...');
  const events = await fetchLayoffEvents();
  console.log(`found ${events.length} layoff events`);

  const existing = readLayoffs();
  const existingUrls = new Set(existing.map((e) => e.url));
  const fresh = events.filter((e) => !existingUrls.has(e.url));

  if (!fresh.length) {
    console.log('no new layoff events since last run.');
    return;
  }

  const merged = [...existing, ...fresh].sort((a, b) => b.date.localeCompare(a.date));
  writeLayoffs(merged);

  console.log(`✓ wrote ${fresh.length} new event(s) to db/layoffs.tsv`);
  console.log('\nlatest:');
  for (const e of fresh.slice(0, 10)) {
    const size = (e.size || '?').padEnd(20);
    console.log(`  ${e.date}  ${size}  ${e.company.slice(0, 50)}`);
  }
  if (fresh.length > 10) console.log(`  ... and ${fresh.length - 10} more`);

  console.log(`\nThese companies will be flagged with 📉 in your queue for 90 days.`);
}

export function readLayoffs(): LayoffEvent[] {
  const path = FILE();
  if (!existsSync(path)) return [];
  const text = readFileSync(path, 'utf8').trim();
  if (!text) return [];
  const lines = text.split('\n');
  if (lines.length < 2) return [];
  const rows: LayoffEvent[] = [];
  for (const line of lines.slice(1)) {
    const cells = line.split('\t');
    rows.push({
      date: cells[0] ?? '',
      company: cells[1] ?? '',
      slug: cells[2] ?? '',
      size: cells[3] ?? '',
      source: cells[4] ?? '',
      url: cells[5] ?? '',
      headline: cells[6] ?? '',
    });
  }
  return rows;
}

function writeLayoffs(events: LayoffEvent[]): void {
  const lines = [HEADERS.join('\t')];
  for (const e of events) {
    lines.push([e.date, e.company, e.slug, e.size, e.source, e.url, e.headline.replace(/\t/g, ' ')].join('\t'));
  }
  writeFileSync(FILE(), lines.join('\n') + '\n');
}
