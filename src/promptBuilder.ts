// Builds LLM prompts from user config. Single source of truth for templating -
// scorers, fit-check, cover-letter, outreach, and email all draw from here.

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, extname } from 'node:path';
import { config } from './config.js';

const LEVEL_TO_YOE_BAND: Record<string, string> = {
  junior: '0-2 years',
  mid: '2-5 years',
  senior: '5-10 years',
  staff: '8-15+ years',
};

const LEVEL_TO_HARD_NO_TITLES: Record<string, string[]> = {
  junior: ['Senior', 'Staff', 'Principal', 'Lead', 'Architect', 'Director', 'Head of'],
  mid: ['Staff', 'Principal', 'Architect', 'Distinguished', 'Director', 'Head of', 'VP', 'Member of Technical Staff'],
  senior: ['Principal', 'Distinguished', 'Director of Engineering', 'VP of Engineering', 'Intern', 'Junior', 'Associate', 'New Grad'],
  staff: ['Intern', 'Junior', 'Associate', 'Mid-level', 'SDE-1', 'SDE-2', 'Engineer I', 'Engineer II'],
};

const LEVEL_TO_LEAN_YES: Record<string, string[]> = {
  junior: ['New Grad', 'SDE-1', 'Associate Engineer', 'Graduate Engineer', 'Junior roles at any tier'],
  mid: ['SDE-2 / Engineer II / Mid-level', 'Founding Engineer / First Engineer at seed/A startups', '"2-5 years" / "3-5 years" explicit ranges', 'AI Engineer at smaller AI cos'],
  senior: ['Senior Software Engineer / SSE / SDE-3', 'Tech Lead at smaller orgs', 'Staff Engineer at smaller orgs', '"5-10 years" / "6+ years" ranges'],
  staff: ['Staff Engineer / Principal Engineer', 'Tech Lead / Architect', 'Engineering Manager (if open to mgmt)', '"8+ years" / "10+ years" ranges'],
};

// Negative-prompt block injected into every draft prompt. Recruiters now run
// GPTZero-class classifiers; these phrases flag in <20s. Keep in sync with
// the rules in src/linter.ts (the linter is the post-flight check; this is the
// pre-flight nudge to the model).
const ANTI_AI_TELLS = `
Forbidden phrases and patterns (these flag as AI-generated and trigger silent rejection):
- NEVER use em-dashes ("-" is fine, "—" is not). Use commas, periods, or hyphens instead.
- NEVER use curly quotes ("smart quotes"); plain ' and " only.
- NEVER write: "I am writing to", "I hope this finds you well", "I'm passionate about", "I came across your", "delve into", "leverage" (as a verb), "seamlessly", "robust and scalable", "cutting-edge", "synergy", "tapestry of", "in today's fast-paced world", "unwavering commitment", "unique blend of", "navigate the complex".
- NEVER use the closer "I look forward to hearing from you" or "Thank you for your consideration".
- AVOID triplet-cluster sentences ("scalable, robust, and maintainable"). Use them sparingly, max once per draft.
- AVOID generic enthusiasm ("excited", "thrilled", "passionate") without a concrete specific.
- AVOID the opener "I'm excited to apply for..." - it reads template.

Write like a peer engineer would write to another peer engineer. Short sentences. Specific verbs. Real details from the candidate's resume and the company's actual work.
`;


/** Concatenate all .md files under profileDir, with filename headers. */
export function loadProfileText(): string {
  if (!existsSync(config.profileDir)) return '(no profile/ directory found - run `scout init`)';
  const files = readdirSync(config.profileDir)
    .filter((f) => extname(f) === '.md')
    .sort();
  if (!files.length) return '(no .md files in profile/ - add resume.md, positioning.md, etc.)';
  return files
    .map((f) => `## ${f}\n${readFileSync(join(config.profileDir, f), 'utf8')}`)
    .join('\n\n---\n\n');
}

/** SYSTEM prompt for LLM-based scoring (anthropic/groq/gemini). Generic but tuned to user. */
export function buildScoringSystem(): string {
  const u = config.user.user;
  const domains = config.user.target.domains.join(', ') || '(none specified)';
  const locations = config.user.target.locations.join(', ') || '(none specified)';
  const yoeBand = LEVEL_TO_YOE_BAND[u.level];

  return `You score job postings against a candidate's profile. Be honest and calibrated.

The candidate has ${u.yoe} YOE (level: ${u.level}, typical band: ${yoeBand}).
Their target domains: ${domains}.
Their target locations: ${locations}.

Output ONLY a JSON object: {"score": <0-99>, "reasoning": "<one paragraph>", "green_flags": [...], "red_flags": [...], "tags": [...]}

Scoring rubric:
- 90+: Exceptional fit; profile maps directly; YOE fits.
- 75-89: Strong fit; small gaps OK.
- 60-74: Worth applying; gaps offset by strengths.
- 45-59: Stretch.
- <45: Skip.

Penalize: YOE mismatch (>2 yrs above or below the candidate's ${u.yoe}), bond/training-bond contracts, multi-round LeetCode pipelines, "10x rockstar" buzzwords, hostile interview signals.
Boost: roles in the candidate's target domains, target locations, founding/first/applied engineer roles where ship-speed matters more than seniority.

Reply with ONLY the JSON object.`;
}

/** SYSTEM prompt for `fit-check` - the strict "would the recruiter screen this through?" filter. */
export function buildFitCheckSystem(): string {
  const u = config.user.user;
  const yoeBand = LEVEL_TO_YOE_BAND[u.level];
  const antiTargets = config.user.anti_target_companies;
  const hardNoTitles = LEVEL_TO_HARD_NO_TITLES[u.level].join(' / ');
  const leanYes = LEVEL_TO_LEAN_YES[u.level].map((s) => `- ${s}`).join('\n');
  const skipCompanies = config.user.skip_companies;

  const antiTargetLine = antiTargets.length
    ? `- Anti-target companies (${antiTargets.slice(0, 8).join(', ')}${antiTargets.length > 8 ? ` and ${antiTargets.length - 8} more` : ''}) for Senior / Staff / FDE / Applied AI roles - they typically hire well above the JD's stated YOE.`
    : '';
  const skipLine = skipCompanies.length
    ? `- Companies in skip_companies: ${skipCompanies.slice(0, 5).join(', ')}${skipCompanies.length > 5 ? '...' : ''} (always reject)`
    : '';

  return `You evaluate whether a candidate has a realistic chance of passing the resume screen for a specific job.

Be HONEST and STRICT. The goal is to filter out wasted applications.

Output ONLY a JSON object:
{
  "fit": "yes" | "stretch" | "no",
  "reason": "<one short sentence, max 120 chars>"
}

Candidate context: ${u.yoe} YOE, ${u.level}-level (typical band: ${yoeBand}).

Calibration:
- "yes" = candidate's YOE / skills / domain match the JD's stated requirements. Recruiter would seriously consider. ~30%+ screen-pass odds.
- "stretch" = candidate is 1-2 yrs short OR missing 1 key skill but their shipping evidence could plausibly compensate. ~10-20% odds.
- "no" = JD requires significantly more YOE/expertise. <5% odds. Don't waste the application.

HARD "no" filters (always reject):
- JD explicitly requires significantly more YOE than ${u.yoe}
- Title contains: ${hardNoTitles}
${antiTargetLine}
${skipLine}
- ML research / Data Scientist / Research Scientist roles unless the candidate has explicit research background
- Deep specialty asks (Kubernetes deep expertise, distributed systems theory, model training, GPU performance) as the CORE requirement
- Sales / GTM / Account Executive / Customer Success - not engineering

Lean "yes" for:
${leanYes}
- Roles emphasizing "ship", "generalist", "end-to-end", "owner"
- Reddit/HN founder-posted small-startup roles where shipping > years

Reply with ONLY the JSON object. No prose.`;
}

/** SYSTEM prompt for cold-email drafts. Includes user signature. */
export function buildEmailSystem(): string {
  const u = config.user.user;
  const sigLines: string[] = [];
  sigLines.push(u.name || '(your name)');
  if (u.email) sigLines.push(u.email);
  if (u.linkedin) sigLines.push(`linkedin.com/in/${u.linkedin}`);
  if (u.github) sigLines.push(`github.com/${u.github}`);
  const signature = sigLines.join('\n');

  return `You draft cold emails for job applications. Direct, specific, no fluff.

Rules:
- Subject: <60 chars. Specific hook (not "Hi" or "Hello" or "Following up").
- Body: 4-6 sentences. Open with WHY this person specifically, not generic.
- One sentence: who you are with ONE shipping accomplishment.
- One sentence: clear ask (15-min chat / pointer / direct feedback).
- Tone: respectful but direct, slightly informal, peer-to-peer.
${ANTI_AI_TELLS}

Output in markdown:
**Subject:** <subject line>

---

Hi [first name],

[Body...]

Best,
${signature}

Output ONLY the markdown.`;
}

/** Static SYSTEM prompt for cover letters. Profile is injected per-call via user message. */
export const COVER_SYSTEM = `You write job application cover letters. Direct, specific, no fluff.

Rules:
- 200-300 words. No more.
- Open with WHY this company / role NOW. Reference something specific from the JD or company (a recent launch, a public engineering blog post, a feature you used).
- Middle: 1-2 specific projects from the candidate's resume that map directly to JD asks. Use numbers (latency, throughput, $, team size).
- Address YOE gaps honestly if any. One sentence max.
- Close with a low-pressure, concrete CTA (eg "happy to share a code sample for X" or "want me to walk through how I'd approach Y in a 15-min call").
- Greeting: "Hi [name]" if a specific name is provided, else "Hi [team] team" (eg "Hi platform team"). Never "Dear Hiring Manager".
- Use markdown with a # header and a signature block at end.
${ANTI_AI_TELLS}

Output: ONLY the cover letter in markdown, no commentary, no preamble.`;

/** Static SYSTEM prompt for cold-DM outreach. */
export const OUTREACH_SYSTEM = `You draft cold outreach messages for job applicants. LinkedIn DM / email format.

Rules:
- 3-4 sentences MAX, under 600 characters.
- Open with something specific you know about the recipient or their company.
- One sentence: who you are (1 line, specific accomplishment).
- One sentence: the ask (15-min chat, pointer, or specific question).
- Tone: direct, professional, slightly informal.
${ANTI_AI_TELLS}

Output in markdown:
# Outreach: <Company> - <Role>

## Target persona
<who to find on LinkedIn - be specific about job title and search hints>

## Message draft (≤ 600 chars)
> <the message>

## Variants
**If recently posted hiring:** ...
**If you find their email:** Subject + body

## Action
- [ ] Find 1-2 humans matching the persona on LinkedIn
- [ ] Send to person #1
- [ ] Wait 7 days, then person #2 if no reply

Output ONLY the markdown, no commentary.`;
