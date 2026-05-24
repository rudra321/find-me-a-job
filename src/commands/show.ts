// `show <job-id>` - print a job's full metadata + cover + outreach to terminal.
// Lets you review without switching to an editor.

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { config } from '../config.js';
import { readJobs, readCompanies } from '../db.js';

export async function runShow(jobId: string): Promise<void> {
  if (!jobId) { console.log('usage: show <job-id>'); return; }

  const job = readJobs().find((j) => j.id === jobId);
  if (!job) { console.log(`job ${jobId} not found`); return; }

  const co = readCompanies().find((c) => c.id === job.co);

  console.log(`\n══════════════════════════════════════════`);
  console.log(`  ${job.id}  ${co?.name ?? job.co}`);
  console.log(`  ${job.title}`);
  console.log(`══════════════════════════════════════════`);
  console.log(`  Score:   ${job.score}`);
  console.log(`  Status:  ${job.status}`);
  console.log(`  Found:   ${job.found}  (last act: ${job.act})`);
  console.log(`  URL:     ${job.url}`);
  console.log(`  Tags:    ${job.tags}`);
  console.log();

  const dir = findApplyFolder(jobId);
  if (!dir) {
    console.log(`(no apply/ folder - run \`cover ${jobId}\` and \`outreach ${jobId}\` to generate drafts)`);
    return;
  }

  const cover = join(dir, 'cover.md');
  if (existsSync(cover)) {
    console.log('─── cover.md ─────────────────────────────');
    console.log(readFileSync(cover, 'utf8').replace(/^<!--[\s\S]*?-->\s*/g, '').trim());
    console.log();
  } else {
    console.log(`! no cover.md - run \`cover ${jobId}\``);
  }

  const outreach = join(dir, 'outreach.md');
  if (existsSync(outreach)) {
    console.log('─── outreach.md ──────────────────────────');
    console.log(readFileSync(outreach, 'utf8').replace(/^<!--[\s\S]*?-->\s*/g, '').trim());
    console.log();
  } else {
    console.log(`! no outreach.md - run \`outreach ${jobId}\``);
  }

  console.log('═════════════════════════════════════════');
  console.log(`Next: \`apply ${jobId}\`  or  \`status ${jobId} <stat>\``);
}

function findApplyFolder(jobId: string): string | null {
  if (!existsSync(config.applyDir)) return null;
  const entries = readdirSync(config.applyDir, { withFileTypes: true });
  const match = entries.find((e) => e.isDirectory() && e.name.startsWith(`${jobId}-`));
  return match ? join(config.applyDir, match.name) : null;
}
