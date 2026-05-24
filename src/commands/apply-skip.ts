// `apply-skip` - one-shot: re-applies the skip_companies rule from scout.config.yaml to ALL existing jobs.
// Marks any job from a skip-listed company with fit='no'. Use after editing the config.

import { readJobs, writeJobs, readCompanies } from '../db.js';
import { isSkipCompany } from '../policy.js';
import type { Fit } from '../types.js';

export async function runApplySkip(): Promise<void> {
  const jobs = readJobs();
  const cosById = new Map(readCompanies().map((c) => [c.id, c.name]));
  const today = new Date().toISOString().slice(0, 10);

  let changed = 0;
  const updated = jobs.map((j) => {
    if (isSkipCompany(cosById.get(j.co) ?? '', j.co)) {
      if (j.fit !== 'no') {
        changed++;
        return {
          ...j,
          fit: 'no' as Fit,
          act: today,
          tags: appendTag(j.tags, 'why:hard-skip-company'),
        };
      }
    }
    return j;
  });

  if (changed > 0) writeJobs(updated);
  console.log(`✓ applied skip_companies rule: ${changed} jobs marked fit='no'`);

  // Show breakdown
  const byCo: Record<string, number> = {};
  for (const j of updated) {
    if (j.fit === 'no' && j.tags.includes('hard-skip-company')) {
      byCo[j.co] = (byCo[j.co] ?? 0) + 1;
    }
  }
  if (Object.keys(byCo).length) {
    console.log('\nbreakdown:');
    for (const [co, n] of Object.entries(byCo).sort((a, b) => b[1] - a[1])) {
      console.log(`  ${co.padEnd(25)} ${n} jobs`);
    }
  }
}

function appendTag(existing: string, tag: string): string {
  const tags = existing.split('|').filter((t) => t && !t.startsWith('why:'));
  tags.push(tag);
  return tags.join('|');
}
