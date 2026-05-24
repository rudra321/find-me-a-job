// Abstract ATS adapter. Each ATS has its own job-board API or scrape pattern.
// Adapters return raw postings; scout normalizes + scores them.

import type { Company, RawPosting } from '../types.js';

export interface ATSAdapter {
  readonly name: string;
  /** True if this adapter can fetch postings for the given company. */
  supports(company: Company): boolean;
  /** Returns the current open postings for the company. */
  list(company: Company): Promise<RawPosting[]>;
}

import { GreenhouseAdapter } from './greenhouse.js';
import { LeverAdapter } from './lever.js';
import { AshbyAdapter } from './ashby.js';
import { ScrapeAdapter } from './scrape.js';

export function makeAdapters(): ATSAdapter[] {
  // Order matters - ATS-specific adapters first, scrape last (fallback for `custom`).
  return [new GreenhouseAdapter(), new LeverAdapter(), new AshbyAdapter(), new ScrapeAdapter()];
}

export function findAdapter(company: Company, adapters: ATSAdapter[]): ATSAdapter | undefined {
  return adapters.find((a) => a.supports(company));
}
