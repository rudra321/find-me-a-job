// `outreach <job-id>` - generate a cold LinkedIn DM / email draft, write to apply/<id>-<slug>/outreach.md

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readJobs, readCompanies } from '../db.js';
import { applyFolder } from '../applyDir.js';
import { complete } from '../llm.js';
import { fetchJD } from '../jd.js';
import { OUTREACH_SYSTEM, loadProfileText } from '../promptBuilder.js';
import { lint, formatReport } from '../linter.js';

export async function runOutreach(jobId: string): Promise<void> {
  if (!jobId) { console.log('usage: outreach <job-id>'); return; }

  const jobs = readJobs();
  const job = jobs.find((j) => j.id === jobId);
  if (!job) { console.log(`job ${jobId} not found`); return; }

  const cos = readCompanies();
  const co = cos.find((c) => c.id === job.co);
  const companyName = co?.name ?? job.co;

  const profile = loadProfileText();

  console.log(`fetching JD for context...`);
  const jd = await fetchJD(job.url);

  const userMsg = [
    `# CANDIDATE PROFILE`, profile, ``,
    `# TARGET ROLE`,
    `Company: ${companyName}`,
    `Title: ${job.title}`,
    `URL: ${job.url}`,
    `Notes: ${co?.notes ?? ''}`,
    ``,
    `# JOB DESCRIPTION (for context - to mention something specific)`,
    jd.slice(0, 2000),
  ].join('\n');

  console.log('drafting outreach...');
  const draft = await complete(OUTREACH_SYSTEM, userMsg, { maxTokens: 1600, temperature: 0.6 });

  const dir = applyFolder(job.id, job.co, job.title);
  const path = join(dir, 'outreach.md');
  const meta = `<!-- ${job.id} | ${companyName} | ${job.title} -->\n<!-- Generated: ${new Date().toISOString().slice(0, 10)} -->\n\n`;
  writeFileSync(path, meta + draft.trim() + '\n');
  console.log(`✓ wrote ${path}`);

  const report = lint(draft);
  if (report.issues.length > 0) {
    console.log('');
    console.log(formatReport(report, path));
  }
}
