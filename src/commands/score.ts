// `score` - re-score all jobs in `inbox` status against current profile. Use after editing profile/.

import { makeScoringProvider } from '../scoring/provider.js';
import { readJobs, writeJobs } from '../db.js';
import type { Job } from '../types.js';

export async function runRescore(): Promise<void> {
  const jobs = readJobs();
  const scorer = makeScoringProvider();
  console.log(`scoring backend: ${scorer.name}`);
  const updated: Job[] = [];
  for (const j of jobs) {
    if (j.status !== 'inbox') { updated.push(j); continue; }
    const r = await scorer.score(
      { company_id: j.co, title: j.title, url: j.url, description: '' },
      j.co,
    );
    updated.push({ ...j, score: r.score, tags: r.tags.join('|'), act: new Date().toISOString().slice(0, 10) });
    console.log(`${j.id} ${j.score} -> ${r.score}  ${j.title}`);
  }
  writeJobs(updated);
}
