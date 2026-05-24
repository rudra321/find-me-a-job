// `email <person-id>` - generates an email draft (subject + body + sig) and copies to clipboard.

import { spawn } from 'node:child_process';
import { writeFileSync, existsSync, readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { config } from '../config.js';
import { readPeople, readJobs, readCompanies } from '../db.js';
import { complete } from '../llm.js';
import { buildEmailSystem, loadProfileText } from '../promptBuilder.js';
import { lint, formatReport } from '../linter.js';

export async function runEmail(personId: string): Promise<void> {
  if (!personId) { console.log('usage: email <person-id>'); return; }

  const person = readPeople().find((p) => p.id === personId);
  if (!person) { console.log(`person ${personId} not found`); return; }

  const jobIdMatch = person.notes.match(/for-job:(j\d+)/);
  const job = jobIdMatch ? readJobs().find((j) => j.id === jobIdMatch[1]) : null;
  const co = readCompanies().find((c) => c.id === person.co);

  const profile = loadProfileText();
  const system = buildEmailSystem();

  const userMsg = [
    `# CANDIDATE PROFILE`, profile, ``,
    `# RECIPIENT`,
    `Name: ${person.name}`,
    `Title: ${person.title}`,
    `Company: ${co?.name ?? person.co}`,
    `Their LinkedIn: ${person.linkedin || '(not found)'}`,
    `Context note: ${person.notes}`,
    ``,
    `# RELATED JOB`,
    job ? `${job.title}\n${job.url}` : '(general outreach, no specific role)',
  ].join('\n');

  console.log(`drafting email to ${person.name} (${person.title}) at ${co?.name ?? person.co}...`);
  const draft = await complete(system, userMsg, { maxTokens: 1500, temperature: 0.5 });
  const trimmed = draft.trim();

  const dir = job ? findApplyFolder(job.id) : null;
  const fileDir = dir ?? join(config.applyDir, `outreach-${person.id}`);
  if (!existsSync(fileDir)) mkdirSync(fileDir, { recursive: true });
  const path = join(fileDir, `email-${person.id}.md`);
  const header = `<!-- to: ${person.name} <${person.email || '(email unknown)'}> -->\n<!-- linkedin: ${person.linkedin || '(none)'} -->\n<!-- generated: ${new Date().toISOString().slice(0, 10)} -->\n\n`;
  writeFileSync(path, header + trimmed + '\n');
  console.log(`✓ wrote ${path}`);

  await copyToClipboard(trimmed);
  console.log(`✓ email copied to clipboard`);

  const report = lint(trimmed);
  if (report.issues.length > 0) {
    console.log('');
    console.log(formatReport(report, path));
  }

  console.log(`\nNext:`);
  if (person.email) console.log(`  1. Open Gmail, send to: ${person.email}`);
  else console.log(`  1. Run \`scout find-email ${person.id}\` to get email guess, OR find their email manually`);
  console.log(`  2. Paste from clipboard, review subject + body, send`);
  console.log(`  3. Update status: \`scout status-person ${person.id} sent\``);
}

function findApplyFolder(jobId: string): string | null {
  if (!existsSync(config.applyDir)) return null;
  const entries = readdirSync(config.applyDir, { withFileTypes: true });
  const match = entries.find((e) => e.isDirectory() && e.name.startsWith(`${jobId}-`));
  return match ? join(config.applyDir, match.name) : null;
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
