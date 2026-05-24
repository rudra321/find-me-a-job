// `find-people <job-id>` - discovers 2-5 humans at the company via LLM search grounding.
// Appends to people.tsv with status='found' and links to the job via notes.

import { findPeopleForCompany } from '../sources/people-search.js';
import { readJobs, readCompanies, readPeople, appendPerson } from '../db.js';
import { config } from '../config.js';
import type { Person } from '../types.js';

export async function runFindPeople(jobId: string): Promise<void> {
  if (!jobId) { console.log('usage: find-people <job-id>'); return; }

  const job = readJobs().find((j) => j.id === jobId);
  if (!job) { console.log(`job ${jobId} not found`); return; }

  const co = readCompanies().find((c) => c.id === job.co);
  const companyName = co?.name ?? job.co;

  console.log(`finding people at ${companyName} for "${job.title}"...`);

  if (!config.geminiApiKey) {
    console.log(`! GEMINI_API_KEY not set - people search needs Gemini's Google Search grounding`);
    console.log(`   workaround: search LinkedIn manually:`);
    console.log(`   https://www.google.com/search?q=site:linkedin.com/in+"${encodeURIComponent(companyName)}"+("engineering manager" OR "founding engineer" OR "tech lead")`);
    return;
  }

  let found: Awaited<ReturnType<typeof findPeopleForCompany>>;
  try {
    found = await findPeopleForCompany(companyName, job.title);
  } catch (e: any) {
    console.warn(`! search failed: ${e.message.slice(0, 150)}`);
    console.log(`\n  manual workaround:`);
    console.log(`  https://www.google.com/search?q=site:linkedin.com/in+"${encodeURIComponent(companyName)}"+("engineering manager" OR "founding engineer" OR "tech lead")`);
    return;
  }

  if (!found.length) {
    console.log(`no people found. try the manual search:`);
    console.log(`  https://www.google.com/search?q=site:linkedin.com/in+"${encodeURIComponent(companyName)}"+hiring`);
    return;
  }

  const existing = readPeople();
  const existingKeys = new Set(existing.map((p) => `${p.co}:${p.name.toLowerCase()}`));
  const today = new Date().toISOString().slice(0, 10);

  let nextId = nextPersonId(existing);
  let added = 0;
  for (const p of found) {
    const key = `${job.co}:${p.name.toLowerCase()}`;
    if (existingKeys.has(key)) {
      console.log(`  (already known) ${p.name} - ${p.title}`);
      continue;
    }
    const person: Person = {
      id: nextId,
      name: p.name,
      co: job.co,
      title: p.title,
      linkedin: p.linkedin_url,
      email: '',
      status: 'found',
      last_contact: '',
      notes: `${p.context} | for-job:${jobId}`,
    };
    appendPerson(person);
    existingKeys.add(key);
    nextId = bumpId(nextId);
    added++;
    console.log(`  + ${person.id} ${person.name} - ${person.title}`);
    if (person.linkedin) console.log(`      ${person.linkedin}`);
  }

  console.log(`\n✓ ${added} new people added to db/people.tsv`);
  console.log(`\nnext steps:`);
  console.log(`  scout find-email <person-id>    # generate email pattern guesses`);
  console.log(`  scout email <person-id>         # draft email + copy to clipboard`);
}

function nextPersonId(existing: Person[]): string {
  const nums = existing
    .map((p) => p.id.match(/^p(\d+)$/)?.[1])
    .filter((s): s is string => !!s)
    .map(Number);
  const max = nums.length ? Math.max(...nums) : 0;
  return `p${String(max + 1).padStart(3, '0')}`;
}

function bumpId(id: string): string {
  const n = Number(id.slice(1)) + 1;
  return `p${String(n).padStart(3, '0')}`;
}
