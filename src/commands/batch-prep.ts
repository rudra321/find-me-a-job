// `batch-prep [N]` - generate cover + outreach for the top N inbox jobs that don't have them yet.
// Rate-limited to ~12 calls/min so Gemini free tier doesn't 429.

import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { config } from '../config.js';
import { readJobs } from '../db.js';
import { runCover } from './cover.js';
import { runOutreach } from './outreach.js';

const DEFAULT_N = 25;
const DELAY_MS = 4500; // ~13 calls/min - under Gemini's 15 RPM free-tier limit
const MAX_CONSECUTIVE_429 = 3; // bail out if rate-limited 3× in a row (daily quota likely dead)

export async function runBatchPrep(arg?: string): Promise<void> {
  const n = Math.max(1, Math.min(50, Number(arg) || DEFAULT_N));

  // ONLY generate covers for fit-checked "yes" jobs - no wasted drafts on stretches/nos.
  const jobs = readJobs()
    .filter((j) => (j.status === 'inbox' || j.status === 'todo') && j.fit === 'yes')
    .sort((a, b) => b.score - a.score);

  if (!jobs.length) {
    console.log(`no fit:yes jobs in inbox. run \`fit-check\` first to identify realistic targets.`);
    return;
  }

  // Top N that need either cover or outreach generated
  const candidates = jobs
    .filter((j) => {
      const folder = findApplyFolder(j.id);
      const hasCover = folder && existsSync(join(folder, 'cover.md'));
      const hasOutreach = folder && existsSync(join(folder, 'outreach.md'));
      return !hasCover || !hasOutreach;
    })
    .slice(0, n);

  if (!candidates.length) {
    console.log(`all top ${n} jobs already have cover + outreach. nothing to do.`);
    return;
  }

  console.log(`generating cover + outreach for ${candidates.length} top job(s)...`);
  console.log(`estimated time: ~${Math.round((candidates.length * 2 * DELAY_MS) / 1000 / 60)} min (rate-limited)\n`);

  let consecutive429 = 0;
  let generated = 0;

  for (let i = 0; i < candidates.length; i++) {
    const job = candidates[i];
    const folder = findApplyFolder(job.id);
    const hasCover = folder && existsSync(join(folder, 'cover.md'));
    const hasOutreach = folder && existsSync(join(folder, 'outreach.md'));

    console.log(`[${i + 1}/${candidates.length}] ${job.id} (${job.score}) - ${job.title.slice(0, 60)}`);

    for (const [name, fn, skip] of [
      ['cover', runCover, hasCover],
      ['outreach', runOutreach, hasOutreach],
    ] as const) {
      if (skip) continue;
      try {
        await fn(job.id);
        consecutive429 = 0;
        generated++;
      } catch (e: any) {
        console.warn(`  ! ${name} failed: ${e.message.slice(0, 100)}`);
        if (/429|quota|rate/i.test(e.message)) {
          consecutive429++;
          if (consecutive429 >= MAX_CONSECUTIVE_429) {
            console.log(`\n⛔ Hit ${MAX_CONSECUTIVE_429} consecutive 429s. Gemini daily quota is exhausted.`);
            console.log(`   Options:`);
            console.log(`     1. Wait until midnight UTC (quota resets daily)`);
            console.log(`     2. Get a free Groq key (https://console.groq.com), set GROQ_API_KEY in .env`);
            console.log(`     3. Manually draft covers via Claude Code conversation\n`);
            console.log(`✓ generated ${generated} file(s) before quota hit. run \`scout queue\` to see what's ready.`);
            return;
          }
          console.log(`   …rate limit hit (${consecutive429}/${MAX_CONSECUTIVE_429}), sleeping 30s`);
          await sleep(30000);
        }
      }
      await sleep(DELAY_MS);
    }
  }

  console.log(`\n✓ done. ${generated} file(s) generated. run \`scout queue\` to see the updated queue.`);
}

function findApplyFolder(jobId: string): string | null {
  if (!existsSync(config.applyDir)) return null;
  const entries = readdirSync(config.applyDir, { withFileTypes: true });
  const match = entries.find((e) => e.isDirectory() && e.name.startsWith(`${jobId}-`));
  return match ? join(config.applyDir, match.name) : null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
