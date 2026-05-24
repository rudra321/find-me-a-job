// `cleanup` - drop obvious-noise entries from jobs.tsv. Safe: only removes status=inbox + score<80
// AND title matches noise patterns (generic action labels, missing data, pure locations).

import { readJobs, writeJobs } from '../db.js';
import type { Job } from '../types.js';

const NOISE_PATTERNS = [
  /^apply now\b/i,
  /^join (the |our )?talent (pool|community|network)/i,
  /^see all (open )?(positions|roles|jobs)/i,
  /^view all/i,
  /^submit (application|resume|your)/i,
  /^posted (about |almost |over )?\d+/i,
  /^multiple roles?$/i,
  /^onsite$/i,
  /^remote(\s*\(.*\))?$/i,
  /^hybrid$/i,
  /^current opportunities$/i,
  /^open roles?$/i,
];

function isNoise(j: Job): boolean {
  if (j.status !== 'inbox') return false;        // never touch acted-on rows
  if (j.score >= 80) return false;               // protect high-score rows
  const t = j.title.trim();
  if (t.length < 8) return true;                 // too short to be a real title
  if (NOISE_PATTERNS.some((re) => re.test(t))) return true;
  return false;
}

export async function runCleanup(): Promise<void> {
  const jobs = readJobs();
  const droppedJobs = jobs.filter(isNoise);
  if (droppedJobs.length === 0) {
    console.log('no noise found. nothing to drop.');
    return;
  }

  const kept = jobs.filter((j) => !isNoise(j));
  writeJobs(kept);
  console.log(`✓ dropped ${droppedJobs.length} noise row(s). ${kept.length} jobs remain in db/jobs.tsv.`);

  console.log(`\nsample of dropped:`);
  for (const d of droppedJobs.slice(0, 10)) {
    console.log(`  [${d.score}] ${d.id}  ${d.co.padEnd(18)} ${d.title}`);
  }
  if (droppedJobs.length > 10) {
    console.log(`  ... and ${droppedJobs.length - 10} more`);
  }
}
