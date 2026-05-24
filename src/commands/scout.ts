// `scout` - for every known company, fetch postings via ATS adapter, score new ones, append to jobs.tsv.

import { config } from '../config.js';
import {
  readCompanies, readJobs, appendJob, appendRun, JobIdAllocator, nextRunId, updateCompanyChecked,
} from '../db.js';
import { makeAdapters, findAdapter } from '../ats/adapter.js';
import { makeScoringProvider } from '../scoring/provider.js';
import type { Job, RawPosting } from '../types.js';

export async function runScout(): Promise<void> {
  const started = new Date().toISOString();
  const startedShort = started.slice(0, 16) + 'Z';
  const today = started.slice(0, 10);

  const companies = readCompanies();
  const existingJobs = readJobs();
  const existingUrls = new Set(existingJobs.map((j) => j.url));
  const ids = new JobIdAllocator(existingJobs);

  const adapters = makeAdapters();
  const scorer = makeScoringProvider();
  console.log(`scoring backend: ${scorer.name}`);

  let newJobsCount = 0;
  const sourcesHit = new Set<string>();

  // Prioritize: Tier A first, then by score
  const toCheck = companies
    .filter((c) => c.tier !== 'E' || c.score >= 70) // skip E-tier low-score unless explicit
    .sort((a, b) => a.tier.localeCompare(b.tier) || b.score - a.score)
    .slice(0, config.maxCompaniesPerRun);

  for (const co of toCheck) {
    const adapter = findAdapter(co, adapters);
    if (!adapter) {
      console.log(`skip ${co.id} (ats=${co.ats}, no adapter)`);
      continue;
    }
    sourcesHit.add(`${co.id}:${adapter.name}`);
    let postings: RawPosting[] = [];
    try {
      postings = await adapter.list(co);
    } catch (e: any) {
      console.warn(`! ${co.id} ${adapter.name}: ${e.message}`);
      continue;
    }
    updateCompanyChecked(co.id);

    const newPostings = postings.filter((p) => !existingUrls.has(p.url)).slice(0, config.maxJobsPerCompany);
    console.log(`${co.id}: ${postings.length} total, ${newPostings.length} new`);

    for (const p of newPostings) {
      const scoreResult = await scorer.score(p, co.name);
      const id = ids.next();
      const job: Job = {
        id,
        co: co.id,
        title: p.title,
        url: p.url,
        score: scoreResult.score,
        status: 'inbox',
        found: today,
        act: today,
        tags: scoreResult.tags.join('|'),
        fit: '',
      };
      appendJob(job);
      newJobsCount++;
      existingUrls.add(p.url);
      console.log(`  + ${id} ${scoreResult.score} ${p.title}`);
    }
  }

  appendRun({
    id: nextRunId(),
    started: startedShort,
    ended: new Date().toISOString().slice(0, 16) + 'Z',
    sources: Array.from(sourcesHit).join('|'),
    new_co: 0,
    new_jobs: newJobsCount,
    notes: `scout-tools|providers=${adapters.map((a) => a.name).join(',')}`,
  });

  console.log(`\ndone. ${newJobsCount} new job(s) appended to jobs.tsv`);
}
