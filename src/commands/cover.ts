// `cover <job-id>` - generate a tailored cover letter via LLM, write to apply/<id>-<slug>/cover.md

import { writeFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readJobs, readCompanies } from '../db.js';
import { applyFolder } from '../applyDir.js';
import { complete } from '../llm.js';
import { fetchJD } from '../jd.js';
import { COVER_SYSTEM, loadProfileText } from '../promptBuilder.js';
import { lint, formatReport, checkQuality, formatQualityReport } from '../linter.js';

export async function runCover(jobId: string): Promise<void> {
  if (!jobId) { console.log('usage: cover <job-id>'); return; }

  const jobs = readJobs();
  const job = jobs.find((j) => j.id === jobId);
  if (!job) { console.log(`job ${jobId} not found in jobs.tsv`); return; }

  const cos = readCompanies();
  const co = cos.find((c) => c.id === job.co);
  const companyName = co?.name ?? job.co;

  const profile = loadProfileText();
  const dir = applyFolder(job.id, job.co, job.title);

  // If a context pack exists (from `scout context <id>`), inject it. Otherwise warn.
  const contextPath = join(dir, 'context.md');
  let contextBlock = '';
  if (existsSync(contextPath)) {
    contextBlock = `\n# COMPANY-SPECIFIC CONTEXT (last 30 days)\n${readFileSync(contextPath, 'utf8')}\n`;
  } else {
    console.log(`note: no context.md found at ${contextPath}`);
    console.log(`      run \`scout context ${job.id}\` first to inject recent company activity into the draft.`);
    console.log(`      proceeding with JD only - draft will be more generic.\n`);
  }

  console.log(`fetching JD for ${job.url}...`);
  const jd = await fetchJD(job.url);

  const userMsg = [
    `# CANDIDATE PROFILE`, profile, ``,
    `# JOB`,
    `Company: ${companyName}`,
    `Title: ${job.title}`,
    `URL: ${job.url}`,
    `Notes from companies.tsv: ${co?.notes ?? ''}`,
    contextBlock,
    `# JOB DESCRIPTION`,
    jd,
  ].join('\n');

  console.log('drafting cover letter...');
  const draft = await complete(COVER_SYSTEM, userMsg, { maxTokens: 2400, temperature: 0.5 });

  const path = join(dir, 'cover.md');
  const meta = `<!-- ${job.id} | ${companyName} | ${job.title} -->\n<!-- URL: ${job.url} -->\n<!-- Generated: ${new Date().toISOString().slice(0, 10)} -->\n\n`;
  writeFileSync(path, meta + draft.trim() + '\n');
  console.log(`✓ wrote ${path}`);

  // Post-flight: quality gate (positive: does it actually mention the company / have specifics?)
  const quality = checkQuality(draft, companyName, jd);
  if (!quality.passed) {
    console.log('');
    console.log(formatQualityReport(quality));
    console.log('  → consider editing before sending, or re-running with more context.');
  }

  // Post-flight: AI-tell linter. Surface anything that'd get silently rejected.
  const report = lint(draft);
  if (report.issues.length > 0) {
    console.log('');
    console.log(formatReport(report, path));
  }
}
