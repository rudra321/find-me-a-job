// `scout init` - interactive wizard. Scaffolds scout.config.yaml + profile/ + db/ in cwd.

import { createInterface } from 'node:readline/promises';
import { writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { stringify as stringifyYaml } from 'yaml';
import type { Level } from '../config.js';

const RESUME_TEMPLATE = `# Your Name

> One-line positioning: who you are, what you ship, what you're looking for.
> e.g. "Senior backend engineer - distributed systems & infra at scale. Looking for staff-level IC roles, remote-friendly."

## Now
**Company · Role · YYYY-Present**
- What you ship. Concrete, recent, impressive.
- Numbers when possible (uptime, throughput, latency, $ revenue, team size).

## Past
**PrevCo · Role · YYYY-YYYY**
- One project, one outcome, one metric.

**EarlierCo · Role · YYYY-YYYY**
- Same.

## Technical
TypeScript, Python, Go, ... - whatever you know. List 10-20.

## Education
Degree, School, Year.

## Links
- github.com/your-handle
- linkedin.com/in/your-handle
- your-website.com
`;

const POSITIONING_TEMPLATE = `# Positioning

Brief: how you frame yourself to different audiences. The fit-check + cover-letter LLM reads this.

## For startups (founding / first / second engineer)
"I'm a generalist shipper. Last year at <Co> I built <Thing> end-to-end in <Time>. I love the 0→1 phase where you're picking the stack and shipping daily."

## For larger orgs (senior / staff IC)
"I work at the intersection of <X> and <Y>. At <Co> I led <Project> - <impact>. I'm strongest at <skill> and want to keep going deep there."

## What I'm avoiding
- (e.g.) Pure people-management
- (e.g.) Roles where I can't touch production
`;

const JOBS_TSV_HEADER = 'id\tco\ttitle\turl\tscore\tstatus\tfound\tact\ttags\tfit\n';
const COMPANIES_TSV_HEADER = 'id\tname\tcareers_url\tats\ttier\tscore\trisk\tlast_checked\tnotes\n';
const PEOPLE_TSV_HEADER = 'id\tname\tco\ttitle\tlinkedin\temail\tstatus\tlast_contact\tnotes\n';
const RUNS_TSV_HEADER = 'id\tstarted\tended\tsources\tnew_co\tnew_jobs\tnotes\n';

export async function runInit(): Promise<void> {
  const cwd = process.cwd();
  const configPath = resolve(cwd, 'scout.config.yaml');

  if (existsSync(configPath)) {
    console.log(`⚠ scout.config.yaml already exists at ${configPath}`);
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const ans = await rl.question('Overwrite? [y/N] ');
    rl.close();
    if (!/^y/i.test(ans)) { console.log('aborted.'); return; }
  }

  console.log(`
╔══════════════════════════════════════════════════════════════════╗
║   scout init - let's set up your job search                      ║
║                                                                  ║
║   This creates: scout.config.yaml, profile/, db/, apply/         ║
║   in the current directory: ${cwd.slice(-36).padEnd(36)}     ║
╚══════════════════════════════════════════════════════════════════╝
`);

  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const ask = (prompt: string, def = '') => rl.question(def ? `${prompt} [${def}]: ` : `${prompt}: `).then((a) => a.trim() || def);

  const name = await ask('Your full name');
  const email = await ask('Email');
  const github = await ask('GitHub username (without @)', '');
  const linkedin = await ask('LinkedIn handle (the part after /in/)', '');
  const yoeStr = await ask('Years of experience', '3');
  const yoe = Math.max(0, parseInt(yoeStr, 10) || 0);

  const suggestedLevel: Level =
    yoe <= 2 ? 'junior' :
    yoe <= 5 ? 'mid' :
    yoe <= 9 ? 'senior' : 'staff';
  const levelAns = await ask(`Level (junior/mid/senior/staff)`, suggestedLevel);
  const level: Level = (['junior', 'mid', 'senior', 'staff'].includes(levelAns) ? levelAns : suggestedLevel) as Level;

  const locationsStr = await ask('Target locations (comma-separated, e.g. "remote, berlin, eu")', 'remote');
  const locations = locationsStr.split(',').map((s) => s.trim()).filter(Boolean);

  const domainsStr = await ask('Target domains/skills (comma-separated, e.g. "rust, distributed, infra")', '');
  const domains = domainsStr.split(',').map((s) => s.trim()).filter(Boolean);

  const titlesStr = await ask('Target titles (comma-separated, e.g. "Senior Engineer, Staff Engineer")', '');
  const titles = titlesStr.split(',').map((s) => s.trim()).filter(Boolean);

  console.log('\nLLM provider (for fit-check, cover letters, cold emails)');
  console.log('  groq      - free, fast (Llama 3.3 70B)        https://console.groq.com');
  console.log('  gemini    - free, 1500 req/day (Gemini Flash)  https://aistudio.google.com/apikey');
  console.log('  anthropic - paid, best quality                 https://console.anthropic.com');
  console.log('  none      - skip LLM features, heuristic only');
  const llmAns = await ask('LLM provider', 'groq');
  const llm = (['groq', 'gemini', 'anthropic', 'none'].includes(llmAns) ? llmAns : 'groq') as 'groq' | 'gemini' | 'anthropic' | 'none';

  rl.close();

  // Build config object
  const cfg = {
    user: { name, email, ...(github ? { github } : {}), ...(linkedin ? { linkedin } : {}), yoe, level },
    target: { titles, domains, locations },
    skip_companies: [],
    anti_target_companies: [],
    llm: { scoring: 'heuristic', provider: llm },
    weights: {},
    paths: { profile_dir: './profile', db_dir: './db', apply_dir: './apply' },
  };

  // Write files
  const yamlOut = `# scout config - generated by \`scout init\` on ${new Date().toISOString().slice(0, 10)}.
# Edit freely. Reload by re-running any scout command.
#
# Docs: https://github.com/${github || 'your-handle'}/find-me-a-job#configuration

${stringifyYaml(cfg)}`;
  writeFileSync(configPath, yamlOut);
  console.log(`\n✓ wrote ${configPath}`);

  mkdirSync(join(cwd, 'profile'), { recursive: true });
  writeFileSync(join(cwd, 'profile/resume.md'), RESUME_TEMPLATE);
  writeFileSync(join(cwd, 'profile/positioning.md'), POSITIONING_TEMPLATE);
  console.log(`✓ wrote profile/resume.md (template - edit before running scout)`);
  console.log(`✓ wrote profile/positioning.md (template - edit before running scout)`);

  mkdirSync(join(cwd, 'db'), { recursive: true });
  if (!existsSync(join(cwd, 'db/jobs.tsv'))) writeFileSync(join(cwd, 'db/jobs.tsv'), JOBS_TSV_HEADER);
  if (!existsSync(join(cwd, 'db/companies.tsv'))) writeFileSync(join(cwd, 'db/companies.tsv'), COMPANIES_TSV_HEADER);
  if (!existsSync(join(cwd, 'db/people.tsv'))) writeFileSync(join(cwd, 'db/people.tsv'), PEOPLE_TSV_HEADER);
  if (!existsSync(join(cwd, 'db/runs.tsv'))) writeFileSync(join(cwd, 'db/runs.tsv'), RUNS_TSV_HEADER);
  console.log(`✓ wrote db/ skeleton (jobs.tsv, companies.tsv, people.tsv, runs.tsv)`);

  mkdirSync(join(cwd, 'apply'), { recursive: true });

  // Write .env if it doesn't exist
  const envPath = join(cwd, '.env');
  if (!existsSync(envPath)) {
    const envContent = `# scout - paste your API key for ${llm === 'none' ? 'your chosen LLM (when you add one)' : llm}
${llm === 'groq' ? 'GROQ_API_KEY=' : '# GROQ_API_KEY='}
${llm === 'gemini' ? 'GEMINI_API_KEY=' : '# GEMINI_API_KEY='}
${llm === 'anthropic' ? 'ANTHROPIC_API_KEY=' : '# ANTHROPIC_API_KEY='}
`;
    writeFileSync(envPath, envContent);
    console.log(`✓ wrote .env (add your ${llm} key)`);
  }

  console.log(`
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  Setup complete.

  Next:
    1. Edit profile/resume.md and profile/positioning.md with your real info
    2. Add your ${llm === 'none' ? 'LLM' : llm.toUpperCase()} API key to .env (if using LLM features)
    3. Seed some companies:    scout discover "founding engineer remote"
    4. Run the daily routine:  scout daily
    5. Open the queue:         scout server   (then visit http://localhost:3737)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
`);
}
