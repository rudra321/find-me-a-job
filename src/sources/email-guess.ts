// Generate plausible email patterns from a person's name + company domain.
// Then optionally validate the domain has an MX record so we know mail can be delivered.

import { resolveMx } from 'node:dns/promises';

export interface EmailGuess {
  email: string;
  pattern: string;
  mx_valid: boolean;
}

/** Standard corporate email patterns. Returns guesses ranked by likelihood. */
export function generateEmailGuesses(name: string, domain: string): string[] {
  const parts = name.toLowerCase().normalize('NFD').replace(/[^\w\s-]/g, '').split(/\s+/).filter(Boolean);
  if (parts.length < 1 || !domain) return [];
  const first = parts[0];
  const last = parts[parts.length - 1];
  const fi = first[0];
  const li = last[0];
  const d = domain.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];

  if (parts.length === 1) {
    return [`${first}@${d}`, `${fi}@${d}`];
  }

  return Array.from(new Set([
    `${first}@${d}`,                    // most common at startups
    `${first}.${last}@${d}`,            // most common at larger cos
    `${fi}${last}@${d}`,                // common
    `${first}_${last}@${d}`,            // less common
    `${fi}.${last}@${d}`,
    `${first}${last}@${d}`,
    `${last}@${d}`,
    `${last}.${first}@${d}`,
  ]));
}

/** Check if a domain has MX records (can receive mail). */
export async function hasMxRecord(domain: string): Promise<boolean> {
  try {
    const records = await resolveMx(domain);
    return records.length > 0;
  } catch {
    return false;
  }
}

/** Extract a domain from a company website URL or returns null. */
export function extractDomain(careersUrl: string): string | null {
  try {
    const u = new URL(careersUrl);
    return u.hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
}
