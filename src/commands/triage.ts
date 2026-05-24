// `triage` - list jobs in `inbox` status, sorted by score desc. Quick view for daily review.

import { readJobs } from '../db.js';

export async function runTriage(): Promise<void> {
  const jobs = readJobs().filter((j) => j.status === 'inbox').sort((a, b) => b.score - a.score);
  if (jobs.length === 0) {
    console.log('inbox empty. run `scout scout` to find new roles.');
    return;
  }
  console.log(`${jobs.length} job(s) in inbox:\n`);
  for (const j of jobs) {
    console.log(`  [${j.score}] ${j.id}  ${j.co.padEnd(20)} ${j.title}`);
    console.log(`         ${j.url}`);
    if (j.tags) console.log(`         tags: ${j.tags}`);
    console.log('');
  }
  console.log(`\nNext: edit db/jobs.tsv to set status=todo for ones you want to pursue, or skip for the rest.`);
}
