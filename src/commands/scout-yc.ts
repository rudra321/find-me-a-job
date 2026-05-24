// `scout-yc` - pulls every current YC startup job from the public ycombinator.com/jobs page.

import { fetchYcJobs, fetchYcJobDetail, ycLinkToPosting } from '../sources/yc.js';
import { readJobs, appendJob, JobIdAllocator, appendRun, nextRunId } from '../db.js';
import { makeScoringProvider } from '../scoring/provider.js';
import type { Job } from '../types.js';

const FETCH_DETAIL_LIMIT = 30; // Per-run cap on JD detail fetches (to keep run fast)

export async function runScoutYc(): Promise<void> {
  const started = new Date().toISOString();
  const today = started.slice(0, 10);

  console.log('fetching YC jobs page...');
  const links = await fetchYcJobs();
  console.log(`${links.length} YC job URLs found`);

  const existing = readJobs();
  const existingUrls = new Set(existing.map((j) => j.url));
  const ids = new JobIdAllocator(existing);
  const newLinks = links.filter((l) => !existingUrls.has(l.url));
  console.log(`${newLinks.length} new (rest are dedup-skipped)`);

  const scorer = makeScoringProvider();
  console.log(`scoring backend: ${scorer.name}`);

  let added = 0;
  // For first N, fetch detail (better scoring + descriptions). For rest, score from title only.
  for (let i = 0; i < newLinks.length; i++) {
    const link = newLinks[i];
    let detail = undefined;
    if (i < FETCH_DETAIL_LIMIT) {
      try {
        detail = await fetchYcJobDetail(link.url);
      } catch { /* skip detail */ }
    }
    const posting = ycLinkToPosting(link, detail);
    const r = await scorer.score(posting, posting.company_id);

    const job: Job = {
      id: ids.next(),
      co: posting.company_id,
      title: posting.title,
      url: posting.url,
      score: r.score,
      status: 'inbox',
      found: today,
      act: today,
      tags: ['yc', ...r.tags].join('|'),
      fit: '',
    };
    appendJob(job);
    existingUrls.add(link.url);
    added++;
    if ((i + 1) % 25 === 0) console.log(`  + ${i + 1}/${newLinks.length} processed`);
  }

  appendRun({
    id: nextRunId(),
    started: started.slice(0, 16) + 'Z',
    ended: new Date().toISOString().slice(0, 16) + 'Z',
    sources: 'ycombinator.com/jobs',
    new_co: 0,
    new_jobs: added,
    notes: 'scout-yc',
  });

  console.log(`\ndone. ${added} new YC jobs appended.`);
}
