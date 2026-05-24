// `scout loom <job-id>` - draft a 60-90 second Loom video script.
//
// Format that works in 2026 (Flowjam case studies + YC application advice): open
// with the recipient's own product on screen, propose one concrete improvement,
// keep it under 90 seconds. Outperforms generic cover letters by a wide margin
// at <200-person startups.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readJobs, readCompanies } from '../db.js';
import { applyFolder } from '../applyDir.js';
import { complete } from '../llm.js';
import { fetchJD } from '../jd.js';
import { loadProfileText } from '../promptBuilder.js';

const SYSTEM = `You write 60-90 second Loom video scripts for engineering job applications.

The candidate will record a screen-share Loom showing the company's product, and narrate.

Output structure (4 beats, in this order):
1. **HOOK (0-10s) - on their product**: "Hi [team / specific name]. I'm on your [product page / app / changelog right now]. [One specific concrete observation about something they shipped or a UI/UX detail]."
2. **WHO (10-25s) - cut to camera or stay on product**: "I'm [first name], [one-line who-you-are with ONE concrete shipping number from your resume]."
3. **PROPOSAL (25-65s) - back on product**: "If I joined the [team] team, in week one I'd [one concrete proposal tied to something they shipped or a JD ask]. Here's roughly how that would look: [walk through 2-3 specific steps on their actual UI/code]."
4. **CTA (65-90s) - back to camera**: "Happy to walk through the details - reply here or drop a calendar link. Resume + portfolio in the follow-up email."

Hard rules:
- TOTAL script: 150-220 words (60-90 seconds spoken).
- NEVER use em-dashes, "passionate", "delve", "leverage", "I am writing to", "I hope this finds you well", "in today's", "robust", "scalable and X", "cutting-edge".
- Reference at least ONE specific thing about the company that's not in the JD (use the context pack if provided).
- Reference at least ONE specific number from the candidate's resume (latency, throughput, team size, revenue).
- No corporate vocabulary. Speak like one engineer talking to another.
- Output in markdown with [bracketed stage directions], headed sections, and a final "## Recording checklist" with 4-5 bullets.

The output is a script the user reads while recording. It should be ready to read aloud as-is.`;

export async function runLoom(arg?: string): Promise<void> {
  if (!arg) { console.log(`usage: scout loom <job-id>`); return; }
  const job = readJobs().find((j) => j.id === arg);
  if (!job) { console.log(`job ${arg} not found`); return; }
  const co = readCompanies().find((c) => c.id === job.co);
  const companyName = co?.name ?? job.co;

  const profile = loadProfileText();
  const dir = applyFolder(job.id, job.co, job.title);

  // Pull context pack if it exists
  const contextPath = join(dir, 'context.md');
  const contextBlock = existsSync(contextPath)
    ? `\n# COMPANY-SPECIFIC CONTEXT\n${readFileSync(contextPath, 'utf8')}\n`
    : '';
  if (!contextBlock) {
    console.log(`note: no context.md found. run \`scout context ${job.id}\` first for a sharper script.`);
  }

  console.log(`fetching JD...`);
  const jd = await fetchJD(job.url);

  const userMsg = [
    `# CANDIDATE PROFILE`, profile, ``,
    `# JOB`,
    `Company: ${companyName}`,
    `Title: ${job.title}`,
    `URL: ${job.url}`,
    contextBlock,
    `# JOB DESCRIPTION`,
    jd.slice(0, 3000),
  ].join('\n');

  console.log(`drafting loom script for ${companyName} - ${job.title}...`);
  const draft = await complete(SYSTEM, userMsg, { maxTokens: 1800, temperature: 0.6 });

  const path = join(dir, 'loom-script.md');
  const meta = `<!-- ${job.id} | ${companyName} | ${job.title} -->\n<!-- Generated: ${new Date().toISOString().slice(0, 10)} -->\n\n`;
  writeFileSync(path, meta + draft.trim() + '\n');
  console.log(`✓ wrote ${path}`);

  console.log(`\nNext:`);
  console.log(`  1. open the product page you'll show on screen`);
  console.log(`  2. record with Loom (loom.com) - keep camera ON for hook + CTA, OFF during proposal`);
  console.log(`  3. attach the unlisted Loom URL to your cold email or cover letter`);
}
