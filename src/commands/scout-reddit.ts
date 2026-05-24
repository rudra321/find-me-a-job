// `scout-reddit` - pull job posts from several subreddits, score, append.

import {
  fetchSubreddit, parseRedditPost,
  findHiringThread, fetchThreadComments, parseRedditComment,
} from '../sources/reddit.js';
import { readJobs, appendJob, JobIdAllocator, appendRun, nextRunId } from '../db.js';
import { makeScoringProvider } from '../scoring/provider.js';
import type { Job } from '../types.js';

// Per-subreddit config: which parse style + whether to look for monthly thread.
// `scrapeNew: false` means don't grab from /new at all (Q&A subs); only check stickied thread.
const SUBS: Array<{ name: string; style: 'tagged' | 'all'; monthlyThread?: boolean; scrapeNew?: boolean }> = [
  { name: 'forhire', style: 'tagged', scrapeNew: true },          // [HIRING] tag required
  { name: 'remotejs', style: 'tagged', scrapeNew: true },         // [HIRING] tag required
  { name: 'IndianITHiring', style: 'all', scrapeNew: true },      // all posts are jobs
  { name: 'developersindia', style: 'tagged', scrapeNew: true },  // [Hiring] flair
  { name: 'cscareerquestions', style: 'all', monthlyThread: true, scrapeNew: false }, // Q&A - thread only
  { name: 'ExperiencedDevs', style: 'all', monthlyThread: true, scrapeNew: false },   // Q&A - thread only
];

export async function runScoutReddit(): Promise<void> {
  const started = new Date().toISOString();
  const today = started.slice(0, 10);

  const existing = readJobs();
  const existingUrls = new Set(existing.map((j) => j.url));
  const ids = new JobIdAllocator(existing);
  const scorer = makeScoringProvider();
  console.log(`scoring backend: ${scorer.name}`);

  let totalNew = 0;
  const sourcesHit: string[] = [];

  for (const sub of SUBS) {
    // Pattern 1: new posts in subreddit (only if scrapeNew enabled)
    if (sub.scrapeNew !== false) {
    try {
      const posts = await fetchSubreddit(sub.name, 'new', 100);
      sourcesHit.push(`r/${sub.name}:new`);
      let added = 0;
      for (const post of posts) {
        const posting = parseRedditPost(post, sub.name, sub.style);
        if (!posting) continue;
        if (existingUrls.has(posting.url)) continue;

        const score = await scorer.score(posting, posting.company_id);
        const job: Job = {
          id: ids.next(),
          co: posting.company_id,
          title: posting.title,
          url: posting.url,
          score: Math.max(score.score, 30),
          status: 'inbox',
          found: today,
          act: today,
          tags: ['reddit', `r-${sub.name}`, ...score.tags].join('|'),
          fit: '',
        };
        appendJob(job);
        existingUrls.add(posting.url);
        added++;
      }
      console.log(`r/${sub.name} (new): ${posts.length} posts, ${added} added`);
      totalNew += added;
    } catch (e: any) {
      console.warn(`! r/${sub.name} new: ${e.message}`);
    }
    }

    // Pattern 2: monthly stickied hiring thread
    if (sub.monthlyThread) {
      try {
        const thread = await findHiringThread(sub.name);
        if (!thread) {
          console.log(`r/${sub.name}: no current hiring thread`);
          continue;
        }
        sourcesHit.push(`r/${sub.name}:thread`);
        console.log(`r/${sub.name} thread: ${thread.title}`);
        const comments = await fetchThreadComments(thread.permalink);
        let added = 0;
        for (const c of comments) {
          const posting = parseRedditComment(c, sub.name);
          if (!posting) continue;
          if (existingUrls.has(posting.url)) continue;
          const score = await scorer.score(posting, posting.company_id);
          const job: Job = {
            id: ids.next(),
            co: posting.company_id,
            title: posting.title,
            url: posting.url,
            score: Math.max(score.score, 30),
            status: 'inbox',
            found: today,
            act: today,
            tags: ['reddit', `r-${sub.name}`, 'monthly-thread', ...score.tags].join('|'),
            fit: '',
          };
          appendJob(job);
          existingUrls.add(posting.url);
          added++;
        }
        console.log(`r/${sub.name} thread: ${comments.length} comments, ${added} added`);
        totalNew += added;
      } catch (e: any) {
        console.warn(`! r/${sub.name} thread: ${e.message}`);
      }
    }
  }

  appendRun({
    id: nextRunId(),
    started: started.slice(0, 16) + 'Z',
    ended: new Date().toISOString().slice(0, 16) + 'Z',
    sources: sourcesHit.join('|'),
    new_co: 0,
    new_jobs: totalNew,
    notes: 'reddit',
  });

  console.log(`\ndone. ${totalNew} new posts appended.`);
}
