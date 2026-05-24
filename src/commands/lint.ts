// `scout lint <file>` - run the AI-tell linter on a draft file (cover, outreach, email).

import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { lint, formatReport } from '../linter.js';

export async function runLint(arg?: string): Promise<void> {
  if (!arg) {
    console.log(`usage: scout lint <file>

Examples:
  scout lint apply/j042-acme/cover.md
  scout lint apply/j042-acme/email-p001.md

Checks for AI-generated tells (em-dashes, "I am writing to", "passionate about",
"delve", curly quotes, triplet overuse, etc).

Run on any draft before sending. Recruiters now silently reject AI-detected
cover letters (~20% of hiring managers, per TopResume 2025).`);
    return;
  }
  const path = resolve(arg);
  if (!existsSync(path)) {
    console.error(`✗ file not found: ${path}`);
    process.exit(1);
  }
  const text = readFileSync(path, 'utf8');
  const report = lint(text);
  console.log(formatReport(report, path));
  if (!report.passed) process.exit(2);
}
