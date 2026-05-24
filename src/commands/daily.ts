// `daily` - one command for your morning routine. Hits every source, then filters/scores.

import { runScout } from './scout.js';
import { runScoutHN } from './scout-hn.js';
import { runScoutReddit } from './scout-reddit.js';
import { runScoutRemote } from './scout-remote.js';
import { runScoutYc } from './scout-yc.js';
import { runCleanup } from './cleanup.js';
import { runFitCheck } from './fit-check.js';
import { runBatchPrep } from './batch-prep.js';
import { runQueue } from './queue.js';
import { readJobs } from '../db.js';

export async function runDaily(arg?: string): Promise<void> {
  const batchN = arg ?? '25';
  const t0 = Date.now();

  console.log('\n══════════════════════════════════════════');
  console.log('  DAILY REFRESH');
  console.log(`  ${new Date().toISOString().slice(0, 10)}`);
  console.log('══════════════════════════════════════════\n');

  const beforeJobs = readJobs().length;

  console.log('━━━ 1/9 scout (89 company ATS APIs) ━━━');
  try { await runScout(); } catch (e: any) { console.warn(`! scout failed: ${e.message}`); }

  console.log('\n━━━ 2/9 scout-hn (HN monthly thread) ━━━');
  try { await runScoutHN(); } catch (e: any) { console.warn(`! scout-hn failed: ${e.message}`); }

  console.log('\n━━━ 3/9 scout-reddit (r/forhire, r/remotejs, monthly threads) ━━━');
  try { await runScoutReddit(); } catch (e: any) { console.warn(`! scout-reddit failed: ${e.message}`); }

  console.log('\n━━━ 4/9 scout-remote (WeWorkRemotely + Remote OK + Himalayas) ━━━');
  try { await runScoutRemote(); } catch (e: any) { console.warn(`! scout-remote failed: ${e.message}`); }

  console.log('\n━━━ 5/9 scout-yc (every current YC startup opening) ━━━');
  try { await runScoutYc(); } catch (e: any) { console.warn(`! scout-yc failed: ${e.message}`); }

  console.log('\n━━━ 6/9 cleanup (drop noise) ━━━');
  try { await runCleanup(); } catch (e: any) { console.warn(`! cleanup failed: ${e.message}`); }

  console.log(`\n━━━ 7/9 fit-check 80 (LLM realistic-fit filter - only yes goes to apply) ━━━`);
  try { await runFitCheck('80'); } catch (e: any) { console.warn(`! fit-check failed: ${e.message}`); }

  console.log(`\n━━━ 8/9 batch-prep ${batchN} (generate covers for fit:yes only) ━━━`);
  try { await runBatchPrep(batchN); } catch (e: any) { console.warn(`! batch-prep failed: ${e.message}`); }

  console.log('\n━━━ 9/9 queue (update QUEUE.md) ━━━');
  try { await runQueue(); } catch (e: any) { console.warn(`! queue failed: ${e.message}`); }

  const afterJobs = readJobs().length;
  const elapsed = Math.round((Date.now() - t0) / 1000);

  console.log('\n══════════════════════════════════════════');
  console.log(`  ✓ DAILY DONE in ${Math.floor(elapsed / 60)}m ${elapsed % 60}s`);
  console.log(`  +${afterJobs - beforeJobs} new job(s) in db`);
  console.log(`  see apply/QUEUE.md for what to apply to today`);
  console.log('══════════════════════════════════════════\n');
}
