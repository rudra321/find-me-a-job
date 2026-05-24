// Minimal TSV reader / writer. Append-only friendly; in-place rewrite when status changes.

import { readFileSync, writeFileSync, existsSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { config } from './config.js';
import type { Company, Job, Person, Run } from './types.js';

function readTSV<T extends Record<string, string>>(path: string): T[] {
  if (!existsSync(path)) return [];
  const text = readFileSync(path, 'utf8').trim();
  if (!text) return [];
  const lines = text.split('\n');
  const headers = lines[0].split('\t');
  return lines.slice(1).map((line) => {
    const cells = line.split('\t');
    const row: Record<string, string> = {};
    headers.forEach((h, i) => (row[h] = cells[i] ?? ''));
    return row as T;
  });
}

// Dynamic indexing by header string forces a cast; TSV io is inherently untyped over field names.
function writeTSV<T>(path: string, headers: readonly string[], rows: T[]): void {
  const headerLine = headers.join('\t');
  const dataLines = rows.map((r) =>
    headers.map((h) => String((r as Record<string, unknown>)[h] ?? '').replace(/\t/g, ' ').replace(/\n/g, ' ')).join('\t'),
  );
  writeFileSync(path, [headerLine, ...dataLines].join('\n') + '\n');
}

function appendTSV<T>(path: string, headers: readonly string[], row: T): void {
  const line = headers.map((h) => String((row as Record<string, unknown>)[h] ?? '').replace(/\t/g, ' ').replace(/\n/g, ' ')).join('\t');
  appendFileSync(path, line + '\n');
}

// --- Companies ---

const COMPANY_HEADERS = ['id', 'name', 'careers_url', 'ats', 'tier', 'score', 'risk', 'last_checked', 'notes'] as const;

export function readCompanies(): Company[] {
  return readTSV<Record<string, string>>(join(config.dbDir, 'companies.tsv')).map((r) => ({
    id: r.id,
    name: r.name,
    careers_url: r.careers_url,
    ats: (r.ats || 'custom') as Company['ats'],
    tier: (r.tier || 'C') as Company['tier'],
    score: Number(r.score) || 0,
    risk: (r.risk || 'unknown') as Company['risk'],
    last_checked: r.last_checked || '',
    notes: r.notes || '',
  }));
}

export function writeCompanies(companies: Company[]): void {
  writeTSV(join(config.dbDir, 'companies.tsv'), COMPANY_HEADERS, companies);
}

export function updateCompanyChecked(id: string): void {
  const companies = readCompanies();
  const today = new Date().toISOString().slice(0, 10);
  const updated = companies.map((c) => (c.id === id ? { ...c, last_checked: today } : c));
  writeCompanies(updated);
}

// --- Jobs ---

const JOB_HEADERS = ['id', 'co', 'title', 'url', 'score', 'status', 'found', 'act', 'tags', 'fit'] as const;

export function readJobs(): Job[] {
  return readTSV<Record<string, string>>(join(config.dbDir, 'jobs.tsv')).map((r) => ({
    id: r.id,
    co: r.co,
    title: r.title,
    url: r.url,
    score: Number(r.score) || 0,
    status: (r.status || 'new') as Job['status'],
    found: r.found || '',
    act: r.act || '',
    tags: r.tags || '',
    fit: (r.fit || '') as Job['fit'],
  }));
}

export function writeJobs(jobs: Job[]): void {
  writeTSV(join(config.dbDir, 'jobs.tsv'), JOB_HEADERS, jobs);
}

export function appendJob(job: Job): void {
  appendTSV(join(config.dbDir, 'jobs.tsv'), JOB_HEADERS, job);
}

export function nextJobId(existing: Job[]): string {
  let max = 0;
  for (const j of existing) {
    const m = j.id.match(/^j(\d+)$/);
    if (m) {
      const n = Number(m[1]);
      if (n > max) max = n;
    }
  }
  return `j${String(max + 1).padStart(3, '0')}`;
}

/**
 * One-shot job ID allocator. Seed with the current jobs list once, then call
 * `next()` for O(1) IDs in a loop. Prevents the O(n^2) "readJobs() per posting"
 * pattern that used to live in every scout-* command.
 */
export class JobIdAllocator {
  private counter: number;
  constructor(seedJobs: Job[]) {
    let max = 0;
    for (const j of seedJobs) {
      const m = j.id.match(/^j(\d+)$/);
      if (m) {
        const n = Number(m[1]);
        if (n > max) max = n;
      }
    }
    this.counter = max;
  }
  next(): string {
    this.counter += 1;
    return `j${String(this.counter).padStart(3, '0')}`;
  }
}

// --- People ---

const PERSON_HEADERS = ['id', 'name', 'co', 'title', 'linkedin', 'email', 'status', 'last_contact', 'notes'] as const;

export function readPeople(): Person[] {
  return readTSV<Record<string, string>>(join(config.dbDir, 'people.tsv')).map((r) => ({
    id: r.id, name: r.name, co: r.co, title: r.title,
    linkedin: r.linkedin, email: r.email, status: r.status,
    last_contact: r.last_contact, notes: r.notes,
  }));
}

export function appendPerson(p: Person): void {
  appendTSV(join(config.dbDir, 'people.tsv'), PERSON_HEADERS, p);
}

export function writePeople(people: Person[]): void {
  writeTSV(join(config.dbDir, 'people.tsv'), PERSON_HEADERS, people);
}

// --- Runs ---

const RUN_HEADERS = ['id', 'started', 'ended', 'sources', 'new_co', 'new_jobs', 'notes'] as const;

export function appendRun(r: Run): void {
  appendTSV(join(config.dbDir, 'runs.tsv'), RUN_HEADERS, r);
}

export function nextRunId(): string {
  const text = existsSync(join(config.dbDir, 'runs.tsv'))
    ? readFileSync(join(config.dbDir, 'runs.tsv'), 'utf8')
    : '';
  const lines = text.split('\n').filter((l) => l.startsWith('r'));
  const max = lines.length
    ? Math.max(...lines.map((l) => Number(l.split('\t')[0].slice(1)) || 0))
    : 0;
  return `r${String(max + 1).padStart(3, '0')}`;
}
