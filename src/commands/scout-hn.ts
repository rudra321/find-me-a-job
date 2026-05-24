// `scout-hn` - pull current month's HN "Who is Hiring" thread, score each post, append to jobs.tsv.

import { findLatestWhoIsHiringThread, fetchThread, parseHnComment } from '../sources/hn-hiring.js';
import { readJobs, appendJob, JobIdAllocator, appendRun, nextRunId } from '../db.js';
import { makeScoringProvider } from '../scoring/provider.js';
import type { Job } from '../types.js';

export async function runScoutHN(): Promise<void> {
  const started = new Date().toISOString();
  const today = started.slice(0, 10);

  console.log('finding latest HN Who-is-hiring thread...');
  const thread = await findLatestWhoIsHiringThread();
  if (!thread) {
    console.log('could not find a thread');
    return;
  }
  console.log(`thread: ${thread.title} (id=${thread.id})`);

  console.log('fetching comments...');
  const item = await fetchThread(thread.id);
  const comments = item.children ?? [];
  console.log(`${comments.length} top-level posts in thread`);

  const existing = readJobs();
  const existingUrls = new Set(existing.map((j) => j.url));
  const ids = new JobIdAllocator(existing);
  const scorer = makeScoringProvider();
  console.log(`scoring backend: ${scorer.name}`);

  let newCount = 0;
  for (const c of comments) {
    const posting = parseHnComment(c);
    if (!posting) continue;
    if (existingUrls.has(posting.url)) continue;

    const score = await scorer.score(posting, posting.company_id);
    // HN posts have less structured info, so trust the body more - score floor 30 to keep most posts
    const finalScore = Math.max(score.score, 30);

    const job: Job = {
      id: ids.next(),
      co: posting.company_id,
      title: posting.title,
      url: posting.url,
      score: finalScore,
      status: 'inbox',
      found: today,
      act: today,
      tags: ['hn-hiring', ...score.tags].join('|'),
      fit: '',
    };
    appendJob(job);
    existingUrls.add(posting.url);
    newCount++;
    if (newCount % 10 === 0) console.log(`  + ${newCount} posts processed...`);
  }

  appendRun({
    id: nextRunId(),
    started: started.slice(0, 16) + 'Z',
    ended: new Date().toISOString().slice(0, 16) + 'Z',
    sources: `hn-hiring:${thread.id}`,
    new_co: 0,
    new_jobs: newCount,
    notes: `hn-hiring|${thread.title}`,
  });

  console.log(`\ndone. ${newCount} new HN posts appended to jobs.tsv`);
}
