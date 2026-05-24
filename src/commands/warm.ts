// `scout warm <company-or-job-id>` - finds warm-intro paths to a target company.
//
// Two layers:
//   1. Direct: 1st-degree connections currently AT the target company.
//      (referral = ~10x the hire rate of cold apply.)
//   2. Indirect: connections at companies you used to work at, who probably worked WITH you.
//      They can pattern-match a 2nd-degree intro into the target.
//
// Source: db/network.tsv (built by `scout network import`).
// Output: ranked list, plus a draft intro-ask script you can paste.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { config } from '../config.js';
import { readJobs, readCompanies } from '../db.js';
import { readNetwork } from './network.js';
import { slugCompany, extractPastCompaniesFromResume, type LinkedInContact } from '../sources/linkedin-csv.js';

interface Match {
  contact: LinkedInContact;
  kind: 'direct' | 'ex-coworker';
  reason: string;
  score: number;
}

export async function runWarm(arg?: string): Promise<void> {
  if (!arg) {
    console.log(`usage: scout warm <company-name | job-id>

Examples:
  scout warm Stripe
  scout warm j042

Surfaces 1st-degree connections at the target company plus ex-coworkers who
likely know people there. Drafts a 2-line intro-ask you can paste.

First time? Run \`scout network import ~/Downloads/Connections.csv\` to load
your LinkedIn export.`);
    return;
  }

  const network = readNetwork();
  if (!network.length) {
    console.log(`no connections imported yet. run:
  scout network import <path/to/Connections.csv>`);
    return;
  }

  // Resolve target -> company name + slug
  let targetName = arg;
  let companyContext = '';
  if (/^j\d+$/i.test(arg)) {
    const job = readJobs().find((j) => j.id === arg);
    if (!job) { console.log(`job ${arg} not found in jobs.tsv`); return; }
    const co = readCompanies().find((c) => c.id === job.co);
    targetName = co?.name ?? job.co;
    companyContext = `for ${job.id} - ${job.title}`;
  }
  const targetSlug = slugCompany(targetName);

  // Pass 1: direct connections currently at the target company
  const direct: Match[] = network
    .filter((c) => c.companySlug === targetSlug && c.companySlug.length >= 3)
    .map((c) => ({
      contact: c,
      kind: 'direct' as const,
      reason: `currently at ${c.company} (${c.position || 'role unknown'})`,
      score: 100,
    }));

  // Pass 2: ex-coworkers - your past-company peers who might bridge
  const pastCompanies = loadPastCompanies();
  const exCoworkers: Match[] = [];
  if (pastCompanies.length) {
    const youSlugs = new Set(pastCompanies);
    for (const c of network) {
      if (!c.companySlug) continue;
      if (c.companySlug === targetSlug) continue; // already in direct
      if (youSlugs.has(c.companySlug)) {
        exCoworkers.push({
          contact: c,
          kind: 'ex-coworker',
          reason: `worked at ${c.company} (overlap with your tenure there)`,
          score: 40,
        });
      }
    }
  }

  // Render
  console.log(`\n🎯 warm paths to ${targetName} ${companyContext}\n`);

  if (!direct.length && !exCoworkers.length) {
    console.log(`no direct connections or ex-coworker bridges found.`);
    console.log(`  - tried slug "${targetSlug}" against ${network.length} contacts`);
    if (!pastCompanies.length) {
      console.log(`  - no past companies parsed from profile/resume.md (use **Company - Role - YYYY-YYYY** format)`);
    } else {
      console.log(`  - past companies parsed: ${pastCompanies.join(', ')}`);
    }
    console.log(`\nfall back to cold path: \`scout find-people ${/^j\d+$/i.test(arg) ? arg : '<job-id>'}\``);
    return;
  }

  if (direct.length) {
    console.log(`✅ ${direct.length} direct connection${direct.length === 1 ? '' : 's'} at ${targetName}:\n`);
    for (const m of direct.slice(0, 15)) {
      printMatch(m, targetName);
    }
    if (direct.length > 15) console.log(`  ... and ${direct.length - 15} more`);
    console.log('');
  }

  if (exCoworkers.length) {
    console.log(`🔗 ${exCoworkers.length} ex-coworker bridge${exCoworkers.length === 1 ? '' : 's'} (people from your past companies who may know folks at ${targetName}):\n`);
    for (const m of exCoworkers.slice(0, 10)) {
      printMatch(m, targetName);
    }
    if (exCoworkers.length > 10) console.log(`  ... and ${exCoworkers.length - 10} more`);
    console.log('');
  }

  // Intro-ask templates
  console.log(`────────────────────────────────────────────────────────────────────`);
  console.log(`drafts you can paste (one per kind):\n`);

  if (direct.length) {
    const c = direct[0].contact;
    console.log(`DIRECT (to a connection AT ${targetName}):
> hey ${c.firstName || 'there'} - hope work's going well. saw ${targetName} has an opening I'm a real fit for (sending the link below). would love a 5-min sanity check from you on whether the role is what the JD says, before I apply. happy to pay it forward.

   <link to the JD>`);
    console.log('');
  }

  if (exCoworkers.length) {
    const c = exCoworkers[0].contact;
    console.log(`EX-COWORKER (asking someone you used to work with to intro):
> hi ${c.firstName || 'there'} - long time. quick ask: I'm applying to a role at ${targetName} and I noticed from LinkedIn that we may share a few connections there. any chance you'd be open to a 1-line intro to anyone you trust on their eng team? if not, no worries at all - happy to catch up regardless.`);
  }
}

function printMatch(m: Match, targetName: string): void {
  const c = m.contact;
  const nameWidth = 24;
  const titleWidth = 40;
  const name = (c.fullName || '(unknown)').padEnd(nameWidth);
  const title = (c.position || '').slice(0, titleWidth).padEnd(titleWidth);
  const link = c.url ? `  ${c.url}` : '';
  console.log(`  ${name} ${title}${link}`);
}

function loadPastCompanies(): string[] {
  const resumePath = join(config.profileDir, 'resume.md');
  if (!existsSync(resumePath)) return [];
  const text = readFileSync(resumePath, 'utf8');
  return extractPastCompaniesFromResume(text);
}
