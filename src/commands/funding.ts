// `scout funding` - pull TechCrunch venture+funding RSS, record fresh raises to db/funding.tsv.
//
// Companies that just raised are actively hiring in 80%+ of cases. Cross-matching
// funding events against jobs.tsv lets us badge "fresh capital" on roles that
// are genuinely warm.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { config } from '../config.js';
import { fetchFundingEvents, type FundingEvent } from '../sources/funding.js';

const FILE = () => join(config.dbDir, 'funding.tsv');
const HEADERS = ['date', 'company', 'slug', 'amount', 'round', 'source', 'url', 'headline'] as const;

export async function runFunding(): Promise<void> {
  console.log('fetching TechCrunch funding feeds...');
  const events = await fetchFundingEvents();
  console.log(`found ${events.length} funding events`);

  const existing = readFunding();
  const existingUrls = new Set(existing.map((e) => e.url));
  const fresh = events.filter((e) => !existingUrls.has(e.url));

  if (!fresh.length) {
    console.log('no new funding events since last run.');
    return;
  }

  const merged = [...existing, ...fresh];
  writeFunding(merged);

  console.log(`✓ wrote ${fresh.length} new event(s) to db/funding.tsv`);
  console.log('\nlatest:');
  for (const e of fresh.slice(0, 10)) {
    const amt = e.amount.padEnd(8);
    const round = e.round.padEnd(15);
    console.log(`  ${e.date}  ${amt}  ${round}  ${e.company.slice(0, 50)}`);
  }
  if (fresh.length > 10) console.log(`  ... and ${fresh.length - 10} more`);
}

export function readFunding(): FundingEvent[] {
  const path = FILE();
  if (!existsSync(path)) return [];
  const text = readFileSync(path, 'utf8').trim();
  if (!text) return [];
  const lines = text.split('\n');
  if (lines.length < 2) return [];
  const rows: FundingEvent[] = [];
  for (const line of lines.slice(1)) {
    const cells = line.split('\t');
    rows.push({
      date: cells[0] ?? '',
      company: cells[1] ?? '',
      slug: cells[2] ?? '',
      amount: cells[3] ?? '',
      round: cells[4] ?? '',
      source: cells[5] ?? '',
      url: cells[6] ?? '',
      headline: cells[7] ?? '',
    });
  }
  return rows;
}

function writeFunding(events: FundingEvent[]): void {
  const sorted = events.sort((a, b) => b.date.localeCompare(a.date));
  const lines = [HEADERS.join('\t')];
  for (const e of sorted) {
    lines.push([e.date, e.company, e.slug, e.amount, e.round, e.source, e.url, e.headline.replace(/\t/g, ' ')].join('\t'));
  }
  writeFileSync(FILE(), lines.join('\n') + '\n');
}
