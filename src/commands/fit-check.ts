// `fit-check [N]` - LLM-based realistic-fit filter. For each unchecked top-N job:
// reads JD + your profile, asks LLM "would this candidate pass the resume screen?",
// stores fit verdict (yes | stretch | no) in jobs.tsv.
//
// This is the "no wasted applications" layer.

import { readJobs, writeJobs, readCompanies } from '../db.js';
import { complete } from '../llm.js';
import { fetchJD } from '../jd.js';
import { isSkipCompany } from '../policy.js';
import { buildFitCheckSystem, loadProfileText } from '../promptBuilder.js';
import type { Fit } from '../types.js';

const DEFAULT_N = 50;
const DELAY_MS = 4500;
const MAX_CONSECUTIVE_429 = 3;

export async function runFitCheck(arg?: string): Promise<void> {
  const n = Math.max(1, Math.min(300, Number(arg) || DEFAULT_N));

  const jobs = readJobs();
  const cosById = new Map(readCompanies().map((c) => [c.id, c.name]));

  // Hard-skip: companies in skip_companies → set fit='no' without burning LLM call
  const hardSkipUpdates = new Map<string, { fit: Fit; reason: string }>();
  for (const j of jobs) {
    if (j.status !== 'inbox' || j.fit) continue;
    if (isSkipCompany(cosById.get(j.co) ?? '', j.co)) {
      hardSkipUpdates.set(j.id, { fit: 'no' as Fit, reason: `hard-skip: ${j.co} is in skip_companies` });
    }
  }
  if (hardSkipUpdates.size) {
    flushUpdates(hardSkipUpdates);
    console.log(`✓ hard-skipped ${hardSkipUpdates.size} jobs from skip_companies (no LLM call)`);
  }

  const candidates = readJobs()
    .filter((j) => j.status === 'inbox' && !j.fit)
    .sort((a, b) => b.score - a.score)
    .slice(0, n);

  if (!candidates.length) {
    console.log('all top inbox jobs already fit-checked. nothing to do.');
    return;
  }

  console.log(`fit-checking ${candidates.length} jobs...`);
  console.log(`estimated time: ~${Math.round((candidates.length * DELAY_MS) / 1000 / 60)} min (rate-limited)\n`);

  const profile = loadProfileText();
  const system = buildFitCheckSystem();
  const updates = new Map<string, { fit: Fit; reason: string }>();
  let consecutive429 = 0;
  let yes = 0, stretch = 0, no = 0, err = 0;

  for (let i = 0; i < candidates.length; i++) {
    const job = candidates[i];
    process.stdout.write(`[${i + 1}/${candidates.length}] ${job.id} (${job.score}) ${job.title.slice(0, 55)}...`);

    try {
      const jd = await fetchJD(job.url);
      const userMsg = [
        `# CANDIDATE PROFILE`, profile, ``,
        `# JOB`,
        `Company: ${job.co}`,
        `Title: ${job.title}`,
        `URL: ${job.url}`,
        ``, `JD:`, jd.slice(0, 3500),
      ].join('\n');
      const result = await complete(system, userMsg, { maxTokens: 250, temperature: 0.2 });
      const parsed = parseFit(result);
      updates.set(job.id, parsed);
      consecutive429 = 0;
      const icon = parsed.fit === 'yes' ? '✅' : parsed.fit === 'stretch' ? '🟡' : parsed.fit === 'no' ? '❌' : '❓';
      console.log(` ${icon} ${parsed.fit}: ${parsed.reason.slice(0, 70)}`);
      if (parsed.fit === 'yes') yes++;
      else if (parsed.fit === 'stretch') stretch++;
      else if (parsed.fit === 'no') no++;
      else err++;

      if ((i + 1) % 5 === 0) flushUpdates(updates);
    } catch (e: any) {
      err++;
      console.log(` ! ${e.message.slice(0, 80)}`);
      if (/429|quota|rate/i.test(e.message)) {
        consecutive429++;
        if (consecutive429 >= MAX_CONSECUTIVE_429) {
          console.log(`\n⛔ Hit ${MAX_CONSECUTIVE_429} consecutive rate-limits. Stopping. Flushing partial results.`);
          break;
        }
        await sleep(30000);
      }
    }
    await sleep(DELAY_MS);
  }

  flushUpdates(updates);
  console.log(`\n✓ fit-check done`);
  console.log(`  ✅ yes:     ${yes}`);
  console.log(`  🟡 stretch: ${stretch}`);
  console.log(`  ❌ no:      ${no}`);
  console.log(`  ❓ errors:  ${err}`);
}

function flushUpdates(updates: Map<string, { fit: Fit; reason: string }>): void {
  if (!updates.size) return;
  const jobs = readJobs();
  const today = new Date().toISOString().slice(0, 10);
  const updated = jobs.map((j) => {
    const u = updates.get(j.id);
    if (!u) return j;
    return {
      ...j,
      fit: u.fit,
      act: today,
      tags: appendTag(j.tags, `why:${u.reason.replace(/\|/g, '/').slice(0, 90)}`),
    };
  });
  writeJobs(updated);
}

function parseFit(text: string): { fit: Fit; reason: string } {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return { fit: '' as Fit, reason: 'parse failed' };
  try {
    const obj = JSON.parse(m[0]);
    const fitVal = String(obj.fit ?? '').toLowerCase();
    const fit: Fit = (fitVal === 'yes' || fitVal === 'stretch' || fitVal === 'no') ? fitVal as Fit : '' as Fit;
    return { fit, reason: String(obj.reason ?? '').slice(0, 200) };
  } catch {
    return { fit: '' as Fit, reason: 'json error' };
  }
}

function appendTag(existing: string, tag: string): string {
  const tags = existing.split('|').filter((t) => t && !t.startsWith('why:'));
  tags.push(tag);
  return tags.join('|');
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
