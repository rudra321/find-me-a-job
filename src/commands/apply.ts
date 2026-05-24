// `apply <job-id>` - open job URL in browser, copy cover letter to clipboard,
// prompt user if submitted, mark status=sent in jobs.tsv.

import { exec, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { config } from '../config.js';
import { readJobs, writeJobs } from '../db.js';
import { applyFolder } from '../applyDir.js';
import type { Job } from '../types.js';

const execAsync = promisify(exec);

export async function runApply(jobId: string): Promise<void> {
  if (!jobId) { console.log('usage: apply <job-id>'); return; }

  const jobs = readJobs();
  const job = jobs.find((j) => j.id === jobId);
  if (!job) { console.log(`job ${jobId} not found`); return; }

  console.log(`${job.id}  ${job.title}  (${job.co})`);
  console.log(`url: ${job.url}`);
  console.log(`current status: ${job.status}`);

  // Timing nudge. St. Louis Fed data: applying inside the first 48h of a posting
  // gets up to 8x the interview rate; Mon/Tue 6-10am local is the empirical peak slot.
  printTimingHint(job.found);

  // 1) Copy cover letter to clipboard if it exists
  const dir = applyFolder(job.id, job.co, job.title);
  const coverPath = join(dir, 'cover.md');
  if (existsSync(coverPath)) {
    // Strip ALL leading HTML comments (metadata block) before copying to clipboard
    const cover = readFileSync(coverPath, 'utf8').replace(/^(?:<!--[\s\S]*?-->\s*)+/, '').trim();
    await copyToClipboard(cover);
    console.log(`✓ cover letter copied to clipboard (${cover.length} chars)`);
  } else {
    console.log(`! no cover letter at ${coverPath} - run \`scout cover ${jobId}\` first`);
  }

  // 2) Open URL in default browser
  console.log(`opening ${job.url}...`);
  await openUrl(job.url);

  // 3) Prompt user
  const rl = createInterface({ input: stdin, output: stdout });
  const answer = (await rl.question('\ndid you submit? [y/N/skip] ')).trim().toLowerCase();
  rl.close();

  if (answer === 'y' || answer === 'yes') {
    updateStatus(jobs, job, 'sent');
    console.log(`✓ marked ${job.id} as sent`);
  } else if (answer === 'skip') {
    updateStatus(jobs, job, 'skip');
    console.log(`✓ marked ${job.id} as skip`);
  } else {
    console.log(`status unchanged (${job.status})`);
  }
}

function updateStatus(jobs: Job[], target: Job, newStatus: Job['status']): void {
  const today = new Date().toISOString().slice(0, 10);
  const updated = jobs.map((j) => (j.id === target.id ? { ...j, status: newStatus, act: today } : j));
  writeJobs(updated);
}

async function copyToClipboard(text: string): Promise<void> {
  const cmd = process.platform === 'darwin' ? 'pbcopy' : process.platform === 'win32' ? 'clip' : 'xclip -selection clipboard';
  const child = spawn(cmd, [], { shell: true });
  child.stdin.write(text);
  child.stdin.end();
  await new Promise((resolve, reject) => {
    child.on('exit', (code) => (code === 0 ? resolve(null) : reject(new Error(`clipboard exit ${code}`))));
    child.on('error', reject);
  });
}

async function openUrl(url: string): Promise<void> {
  const cmd = process.platform === 'darwin' ? `open "${url}"` : process.platform === 'win32' ? `start "" "${url}"` : `xdg-open "${url}"`;
  try { await execAsync(cmd); } catch (e: any) { console.warn(`! could not open browser: ${e.message}`); }
}

function printTimingHint(foundDate: string): void {
  const now = new Date();
  const dow = now.getDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  const hour = now.getHours();
  const ageDays = foundDate ? Math.max(0, Math.floor((now.getTime() - new Date(foundDate).getTime()) / 86400000)) : 0;

  if (ageDays > 14) {
    console.log(`⚠ this posting was found ${ageDays}d ago. ~70% of postings hire from the first 2 weeks of applicants. Apply anyway, but expect a lower reply rate.`);
  } else if (ageDays > 2) {
    console.log(`⏰ posting is ${ageDays}d old. Inside the first 48h gets ~8x the interview rate; still worth sending now.`);
  } else {
    console.log(`🆕 posting is fresh (${ageDays}d). You're in the high-response window.`);
  }

  const isMonOrTue = dow === 1 || dow === 2;
  const isPeakHour = hour >= 6 && hour < 10;
  if (!isMonOrTue || !isPeakHour) {
    const tip = isMonOrTue ? '6-10am' : 'Mon or Tue, 6-10am';
    console.log(`   tip: empirical best submit window is ${tip} (employer local time). 20% lift over weekend submissions.`);
  }
}
