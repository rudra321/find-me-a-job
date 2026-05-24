// Centralized policy: companies to ALWAYS skip + companies you're stretching to.
// Source of truth: scout.config.yaml (skip_companies, anti_target_companies).

import { config } from './config.js';

function normalize(name: string): Set<string> {
  const lower = name.toLowerCase().trim();
  const slug = lower.replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '');
  const compact = slug.replace(/-/g, '');
  return new Set([lower, slug, compact]);
}

function buildSet(names: string[]): Set<string> {
  const set = new Set<string>();
  for (const n of names) {
    for (const v of normalize(n)) set.add(v);
  }
  return set;
}

let _skipCache: Set<string> | null = null;
let _antiCache: Set<string> | null = null;

function skipSet(): Set<string> {
  if (!_skipCache) _skipCache = buildSet(config.user.skip_companies ?? []);
  return _skipCache;
}

function antiSet(): Set<string> {
  if (!_antiCache) _antiCache = buildSet(config.user.anti_target_companies ?? []);
  return _antiCache;
}

/** True if this company name or slug should be hard-skipped (fit=no, hidden). */
export function isSkipCompany(...candidates: string[]): boolean {
  const set = skipSet();
  for (const c of candidates) {
    if (!c) continue;
    for (const v of normalize(c)) {
      if (set.has(v)) return true;
    }
  }
  return false;
}

/** True if this company is in anti_target_companies - soft-penalize, don't hide. */
export function isAntiTarget(...candidates: string[]): boolean {
  const set = antiSet();
  for (const c of candidates) {
    if (!c) continue;
    for (const v of normalize(c)) {
      if (set.has(v)) return true;
    }
  }
  return false;
}

/** Force re-read of config (used after init wizard writes new config). */
export function resetPolicyCache(): void {
  _skipCache = null;
  _antiCache = null;
}
