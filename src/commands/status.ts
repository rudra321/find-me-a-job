// `status <job-id> <new-status>` - update a job's status without manually editing jobs.tsv.

import { readJobs, writeJobs } from '../db.js';
import type { Job, JobStatus } from '../types.js';

const VALID: JobStatus[] = ['new', 'inbox', 'skip', 'todo', 'sent', 'reply', 'screen', 'onsite', 'offer', 'close'];

export async function runStatus(jobId: string, newStatus: string): Promise<void> {
  if (!jobId || !newStatus) {
    console.log(`usage: status <job-id> <new-status>\n  valid: ${VALID.join(' | ')}`);
    return;
  }
  if (!VALID.includes(newStatus as JobStatus)) {
    console.log(`invalid status. valid: ${VALID.join(' | ')}`);
    return;
  }

  const jobs = readJobs();
  const job = jobs.find((j) => j.id === jobId);
  if (!job) { console.log(`job ${jobId} not found`); return; }

  const today = new Date().toISOString().slice(0, 10);
  const updated = jobs.map((j) => (j.id === jobId ? { ...j, status: newStatus as JobStatus, act: today } : j));
  writeJobs(updated);
  console.log(`✓ ${jobId}: ${job.status} → ${newStatus}  ${job.title}`);
}
