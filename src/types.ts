// Shared types. Mirrors the TSV schemas in db/README.md.

export type JobStatus =
  | 'new'
  | 'inbox'
  | 'skip'
  | 'todo'
  | 'sent'
  | 'reply'
  | 'screen'
  | 'onsite'
  | 'offer'
  | 'close';

export type Tier = 'A' | 'B' | 'C' | 'D' | 'E';
export type Risk = 'low' | 'medium' | 'high' | 'unknown';
export type ATS = 'greenhouse' | 'lever' | 'ashby' | 'workday' | 'custom';

export interface Company {
  id: string;
  name: string;
  careers_url: string;
  ats: ATS;
  tier: Tier;
  score: number;
  risk: Risk;
  last_checked: string;
  notes: string;
}

export type Fit = '' | 'yes' | 'stretch' | 'no';

export interface Job {
  id: string;
  co: string;
  title: string;
  url: string;
  score: number;
  status: JobStatus;
  found: string;
  act: string;
  tags: string;
  fit: Fit;            // '' = not yet fit-checked
}

export interface Person {
  id: string;
  name: string;
  co: string;
  title: string;
  linkedin: string;
  email: string;
  status: string;
  last_contact: string;
  notes: string;
}

export interface Run {
  id: string;
  started: string;
  ended: string;
  sources: string;
  new_co: number;
  new_jobs: number;
  notes: string;
}

// Raw posting from any ATS / search source - before we score/normalize
export interface RawPosting {
  company_id: string;
  title: string;
  url: string;
  location?: string;
  department?: string;
  updated_at?: string;
  description?: string;
}

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

export interface ScoreResult {
  score: number;       // 0-99
  reasoning: string;
  green_flags: string[];
  red_flags: string[];
  tags: string[];
}
