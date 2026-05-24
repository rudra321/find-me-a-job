// `scout network import <path/to/Connections.csv>` - import a LinkedIn Connections export.
//
// Stored at db/network.tsv. Read by `scout warm <company-or-job-id>` to surface
// 1st-degree connections at any target company (referrals = ~10x cold-apply hire rate).

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { config } from '../config.js';
import { parseLinkedInCsv, type LinkedInContact } from '../sources/linkedin-csv.js';

const FILE = () => join(config.dbDir, 'network.tsv');
const HEADERS = ['first', 'last', 'full', 'email', 'company', 'slug', 'position', 'url', 'connected_on'] as const;

export async function runNetworkImport(arg?: string): Promise<void> {
  if (!arg) {
    console.log(`usage: scout network import <path/to/Connections.csv>

Export your LinkedIn connections:
  1. Go to: https://www.linkedin.com/mypreferences/d/download-my-data
  2. Choose "Want something in particular?" -> tick only "Connections"
  3. Request archive. LinkedIn emails you a zip in 10 minutes.
  4. Unzip; run: scout network import ~/Downloads/Connections.csv

This stores the data LOCALLY in db/network.tsv. Never uploaded anywhere.`);
    return;
  }
  const path = resolve(arg);
  if (!existsSync(path)) {
    console.error(`✗ file not found: ${path}`);
    process.exit(1);
  }
  const text = readFileSync(path, 'utf8');
  let contacts: LinkedInContact[] = [];
  try {
    contacts = parseLinkedInCsv(text);
  } catch (e: any) {
    console.error(`✗ ${e.message}`);
    process.exit(1);
  }
  if (!contacts.length) {
    console.log('csv parsed but no contacts found. is this the right file?');
    return;
  }

  writeNetwork(contacts);
  console.log(`✓ imported ${contacts.length} contacts to ${FILE()}`);

  // Quick stats: top 10 companies in your network
  const counts = new Map<string, number>();
  for (const c of contacts) {
    if (!c.company) continue;
    counts.set(c.company, (counts.get(c.company) ?? 0) + 1);
  }
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
  console.log(`\ntop companies in your network:`);
  for (const [co, n] of top) {
    console.log(`  ${String(n).padStart(3)}  ${co}`);
  }

  console.log(`\nnext: \`scout warm <company-name>\` or \`scout warm <job-id>\``);
}

function writeNetwork(contacts: LinkedInContact[]): void {
  const lines = [HEADERS.join('\t')];
  for (const c of contacts) {
    lines.push([
      sanitize(c.firstName), sanitize(c.lastName), sanitize(c.fullName),
      sanitize(c.email), sanitize(c.company), sanitize(c.companySlug),
      sanitize(c.position), sanitize(c.url), sanitize(c.connectedOn),
    ].join('\t'));
  }
  writeFileSync(FILE(), lines.join('\n') + '\n');
}

function sanitize(s: string): string {
  return s.replace(/\t/g, ' ').replace(/\n/g, ' ').trim();
}

export function readNetwork(): LinkedInContact[] {
  const path = FILE();
  if (!existsSync(path)) return [];
  const text = readFileSync(path, 'utf8').trim();
  if (!text) return [];
  const lines = text.split('\n');
  if (lines.length < 2) return [];
  return lines.slice(1).map((line) => {
    const c = line.split('\t');
    return {
      firstName: c[0] ?? '',
      lastName: c[1] ?? '',
      fullName: c[2] ?? '',
      email: c[3] ?? '',
      company: c[4] ?? '',
      companySlug: c[5] ?? '',
      position: c[6] ?? '',
      url: c[7] ?? '',
      connectedOn: c[8] ?? '',
    } satisfies LinkedInContact;
  });
}
