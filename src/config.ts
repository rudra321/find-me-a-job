// User-facing config. Loaded from YAML at:
//   1. $SCOUT_CONFIG (if set)
//   2. ./scout.config.yaml (cwd)
//   3. ~/.scout/config.yaml (home)
// Missing config → built-in defaults; commands that need user info will prompt to run `scout init`.

import 'dotenv/config';
import { resolve, dirname } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { parse as parseYaml } from 'yaml';

export type Level = 'junior' | 'mid' | 'senior' | 'staff';

export interface UserInfo {
  name: string;
  email: string;
  github?: string;
  linkedin?: string;
  yoe: number;
  level: Level;
}

export interface TargetPrefs {
  titles: string[];
  domains: string[];
  locations: string[];
  min_salary_inr?: number;
}

export interface LLMConfig {
  scoring: 'heuristic' | 'gemini' | 'groq' | 'anthropic';
  provider: 'gemini' | 'groq' | 'anthropic' | 'none';
}

export interface UserConfig {
  user: UserInfo;
  target: TargetPrefs;
  skip_companies: string[];
  anti_target_companies: string[];
  llm: LLMConfig;
  weights: Record<string, number>;
  paths: { profile_dir: string; db_dir: string; apply_dir: string };
}

const DEFAULT_CONFIG: UserConfig = {
  user: { name: '', email: '', yoe: 0, level: 'mid' },
  target: { titles: [], domains: [], locations: ['remote'] },
  skip_companies: [],
  anti_target_companies: [],
  llm: { scoring: 'heuristic', provider: 'gemini' },
  weights: {},
  paths: { profile_dir: './profile', db_dir: './db', apply_dir: './apply' },
};

function findConfigPath(): string | null {
  if (process.env.SCOUT_CONFIG) {
    return existsSync(process.env.SCOUT_CONFIG) ? process.env.SCOUT_CONFIG : null;
  }
  const cwdPath = resolve(process.cwd(), 'scout.config.yaml');
  if (existsSync(cwdPath)) return cwdPath;
  const homePath = resolve(homedir(), '.scout', 'config.yaml');
  if (existsSync(homePath)) return homePath;
  return null;
}

function loadUserConfig(): UserConfig {
  const path = findConfigPath();
  if (!path) return DEFAULT_CONFIG;
  try {
    const raw = parseYaml(readFileSync(path, 'utf8')) ?? {};
    return mergeConfig(DEFAULT_CONFIG, raw);
  } catch (e: any) {
    console.warn(`! failed to parse ${path}: ${e.message}\n  falling back to defaults`);
    return DEFAULT_CONFIG;
  }
}

function mergeConfig(base: UserConfig, override: any): UserConfig {
  return {
    user: { ...base.user, ...(override.user ?? {}) },
    target: { ...base.target, ...(override.target ?? {}) },
    skip_companies: override.skip_companies ?? base.skip_companies,
    anti_target_companies: override.anti_target_companies ?? base.anti_target_companies,
    llm: { ...base.llm, ...(override.llm ?? {}) },
    weights: { ...base.weights, ...(override.weights ?? {}) },
    paths: { ...base.paths, ...(override.paths ?? {}) },
  };
}

const userCfg = loadUserConfig();
const CONFIG_PATH = findConfigPath();
const CONFIG_DIR = CONFIG_PATH ? dirname(CONFIG_PATH) : process.cwd();

// Resolve a user-provided path. Absolute → as-is. Relative → resolved against the config's dir
// (or cwd if no config). This lets you keep `db/` next to your `scout.config.yaml`.
function resolveDataPath(p: string): string {
  if (resolve(p) === p) return p;
  return resolve(CONFIG_DIR, p);
}

export const config = {
  // --- user config (loaded from YAML) ---
  user: userCfg,
  configPath: CONFIG_PATH,

  // --- LLM keys (from .env or environment) ---
  anthropicApiKey: process.env.ANTHROPIC_API_KEY ?? '',
  groqApiKey: process.env.GROQ_API_KEY ?? '',
  geminiApiKey: process.env.GEMINI_API_KEY ?? '',

  // --- Search provider keys (only used by `discover`) ---
  searchProvider: (process.env.SEARCH_PROVIDER ?? 'tavily') as 'claude' | 'tavily' | 'brave' | 'google',
  tavilyKey: process.env.TAVILY_API_KEY ?? '',
  braveKey: process.env.BRAVE_SEARCH_API_KEY ?? '',
  googleKey: process.env.GOOGLE_CSE_API_KEY ?? '',
  googleCx: process.env.GOOGLE_CSE_CX ?? '',

  // --- Backends (effective: env > config.llm > default) ---
  scoringProvider: (process.env.SCORING_PROVIDER ?? userCfg.llm.scoring) as 'heuristic' | 'anthropic' | 'groq' | 'gemini',
  scoringModel: process.env.SCORING_MODEL ?? 'claude-haiku-4-5-20251001',
  groqModel: process.env.GROQ_MODEL ?? 'llama-3.3-70b-versatile',
  geminiModel: process.env.GEMINI_MODEL ?? 'gemini-flash-latest',

  // --- Resolved paths ---
  configDir: CONFIG_DIR,
  dbDir: resolveDataPath(userCfg.paths.db_dir),
  profileDir: resolveDataPath(userCfg.paths.profile_dir),
  applyDir: resolveDataPath(userCfg.paths.apply_dir),

  // --- Limits ---
  maxCompaniesPerRun: Number(process.env.MAX_COMPANIES_PER_RUN ?? 50),
  maxJobsPerCompany: Number(process.env.MAX_JOBS_PER_COMPANY ?? 10),
};

export function assertEnv(): void {
  if (config.scoringProvider === 'anthropic' && !config.anthropicApiKey) {
    console.warn('scoring=anthropic but ANTHROPIC_API_KEY missing - falling back to heuristic');
  }
  if (config.scoringProvider === 'groq' && !config.groqApiKey) {
    console.warn('scoring=groq but GROQ_API_KEY missing - falling back to heuristic');
  }
  if (config.scoringProvider === 'gemini' && !config.geminiApiKey) {
    console.warn('scoring=gemini but GEMINI_API_KEY missing - falling back to heuristic');
  }
}

/** True iff a user has run `scout init` (or written scout.config.yaml manually). */
export function isInitialized(): boolean {
  return !!config.configPath && !!config.user.user.name;
}

/** Show a friendly "you need to init" error and exit. */
export function requireInit(): void {
  if (isInitialized()) return;
  console.error(`
✗ no scout config found.

Run \`scout init\` in this directory to scaffold your profile.
Or set SCOUT_CONFIG=/path/to/scout.config.yaml to point at an existing one.
`);
  process.exit(1);
}
