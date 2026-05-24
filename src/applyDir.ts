// Helpers for the per-job apply/<job-id>-<slug>/ folder structure.

import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { config } from './config.js';

function slugify(s: string): string {
  return s.toLowerCase().replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
}

/** Find existing apply/ folder for a job id, or compute the canonical path. */
export function applyFolder(jobId: string, companyId: string, title?: string): string {
  if (!existsSync(config.applyDir)) mkdirSync(config.applyDir, { recursive: true });
  // Look for any folder starting with `<jobId>-`
  const entries = readdirSync(config.applyDir, { withFileTypes: true });
  const match = entries.find((e) => e.isDirectory() && e.name.startsWith(`${jobId}-`));
  if (match) return join(config.applyDir, match.name);
  // Otherwise create new: <id>-<co>[-<title-snippet>]
  const titleSnippet = title ? `-${slugify(title.split(/\s+/).slice(0, 3).join('-'))}` : '';
  const folder = `${jobId}-${slugify(companyId)}${titleSnippet}`.slice(0, 80);
  const path = join(config.applyDir, folder);
  mkdirSync(path, { recursive: true });
  return path;
}
