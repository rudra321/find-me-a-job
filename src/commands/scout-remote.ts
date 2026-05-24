// `scout-remote` - aggregate from WeWorkRemotely, Remote OK, Himalayas.

import { fetchRss, rssItemToPosting } from '../sources/rss.js';
import { fetchHimalayas, himalayasToPosting } from '../sources/himalayas.js';
import { readJobs, appendJob, JobIdAllocator, appendRun, nextRunId } from '../db.js';
import { config } from '../config.js';
import { makeScoringProvider } from '../scoring/provider.js';
import type { Job, RawPosting } from '../types.js';

// Maps user.level -> which seniority strings Himalayas tags we want to keep.
// Himalayas tags roles with one of: entry, junior, mid, senior, staff, director, executive.
const LEVEL_TO_HIMALAYAS_TAGS: Record<string, RegExp> = {
  junior: /entry|junior|associate/,
  mid: /mid|junior|associate|entry/,
  senior: /senior|mid|lead/,
  staff: /staff|principal|senior|lead|director|architect/,
};

// WeWorkRemotely category feeds - programming-focused only
const WWR_FEEDS = [
  'https://weworkremotely.com/categories/remote-programming-jobs.rss',
  'https://weworkremotely.com/categories/remote-full-stack-programming-jobs.rss',
  'https://weworkremotely.com/categories/remote-back-end-programming-jobs.rss',
  'https://weworkremotely.com/categories/remote-front-end-programming-jobs.rss',
];

// Remote OK - they have several RSS feeds
const REMOTEOK_FEEDS = [
  'https://remoteok.com/remote-jobs.rss',
  'https://remoteok.com/remote-dev-jobs.rss',
  'https://remoteok.com/remote-ai-jobs.rss',
];

export async function runScoutRemote(): Promise<void> {
  const started = new Date().toISOString();
  const today = started.slice(0, 10);
  const existing = readJobs();
  const existingUrls = new Set(existing.map((j) => j.url));
  const ids = new JobIdAllocator(existing);
  const scorer = makeScoringProvider();
  console.log(`scoring backend: ${scorer.name}`);

  let totalAdded = 0;
  const sources: string[] = [];

  // 1. WeWorkRemotely
  for (const url of WWR_FEEDS) {
    const feedName = url.split('/').pop()?.replace('.rss', '') ?? 'wwr';
    try {
      const items = await fetchRss(url);
      sources.push(`wwr:${feedName}`);
      const added = await ingestPostings(items.map((i) => rssItemToPosting(i, 'wwr')), 'wwr', existingUrls, ids, scorer, today);
      console.log(`wwr/${feedName}: ${items.length} items, ${added} added`);
      totalAdded += added;
    } catch (e: any) {
      console.warn(`! wwr ${feedName}: ${e.message}`);
    }
  }

  // 2. Remote OK
  for (const url of REMOTEOK_FEEDS) {
    const feedName = url.split('/').pop()?.replace('.rss', '') ?? 'remoteok';
    try {
      const items = await fetchRss(url);
      sources.push(`remoteok:${feedName}`);
      const added = await ingestPostings(items.map((i) => rssItemToPosting(i, 'remoteok')), 'remoteok', existingUrls, ids, scorer, today);
      console.log(`remoteok/${feedName}: ${items.length} items, ${added} added`);
      totalAdded += added;
    } catch (e: any) {
      console.warn(`! remoteok ${feedName}: ${e.message}`);
    }
  }

  // 3. Himalayas (JSON API - has built-in seniority tags we can filter on)
  // Filter respects user.level so a senior dev gets senior roles, not just mid.
  try {
    const jobs = await fetchHimalayas({ limit: 200 });
    sources.push('himalayas');
    const levelFilter = LEVEL_TO_HIMALAYAS_TAGS[config.user.user.level] ?? /./;
    const postings = jobs
      .filter((j) => {
        const sen = (j.seniority ?? []).join(' ').toLowerCase();
        if (!sen) return true; // untagged: let the heuristic scorer decide
        return levelFilter.test(sen);
      })
      .map(himalayasToPosting);
    const added = await ingestPostings(postings, 'himalayas', existingUrls, ids, scorer, today);
    console.log(`himalayas: ${jobs.length} jobs, ${postings.length} matched user.level=${config.user.user.level}, ${added} added`);
    totalAdded += added;
  } catch (e: any) {
    console.warn(`! himalayas: ${e.message}`);
  }

  appendRun({
    id: nextRunId(),
    started: started.slice(0, 16) + 'Z',
    ended: new Date().toISOString().slice(0, 16) + 'Z',
    sources: sources.join('|'),
    new_co: 0,
    new_jobs: totalAdded,
    notes: 'scout-remote',
  });

  console.log(`\ndone. ${totalAdded} new posts from remote feeds.`);
}

async function ingestPostings(
  postings: RawPosting[],
  sourceTag: string,
  existingUrls: Set<string>,
  ids: JobIdAllocator,
  scorer: { name: string; score: (p: RawPosting, c: string) => Promise<{ score: number; tags: string[] }> },
  today: string,
): Promise<number> {
  let added = 0;
  for (const p of postings) {
    if (existingUrls.has(p.url)) continue;
    const r = await scorer.score(p, p.company_id);
    const job: Job = {
      id: ids.next(),
      co: p.company_id,
      title: p.title,
      url: p.url,
      score: r.score,
      status: 'inbox',
      found: today,
      act: today,
      tags: [sourceTag, ...r.tags].join('|'),
      fit: '',
    };
    appendJob(job);
    existingUrls.add(p.url);
    added++;
  }
  return added;
}
