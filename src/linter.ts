// AI-tell linter. Catches the linguistic fingerprints that GPTZero-class classifiers
// (and tired humans) use to silently reject AI-generated cover letters and cold emails.
//
// Evidence: TopResume/Resumod 2025 survey: 19.6% of hiring managers reject if they
// detect AI generation, 1/3 spot it in under 20 seconds.
// Most common tells: em-dashes, "I am writing to", "delve", "leverage" as verb,
// curly quotes, triplet balanced sentences, "in today's fast-paced world".

export type Severity = 'block' | 'warn' | 'nit';

export interface LintIssue {
  line: number;       // 1-indexed
  col: number;        // 1-indexed
  rule: string;       // short rule id, eg 'em-dash', 'opener-cliche'
  severity: Severity;
  match: string;      // the flagged substring
  message: string;    // human-readable, includes suggested fix
}

interface Rule {
  id: string;
  severity: Severity;
  pattern: RegExp;
  message: string;
}

// `severity: 'block'` = strong AI tell, refuse to save without --force.
// `severity: 'warn'` = print but save.
// `severity: 'nit'` = print only at top of report.
const RULES: Rule[] = [
  // ---- typographic dead giveaways ----
  { id: 'em-dash',      severity: 'block', pattern: /—/g,            message: 'em-dash detected, replace with comma, period, or plain hyphen' },
  { id: 'en-dash',      severity: 'warn',  pattern: /(?<=\w)–(?=\w)/g, message: 'en-dash between words (replace with hyphen or "to")' },
  { id: 'curly-quote-d', severity: 'warn', pattern: /[“”]/g, message: 'curly double quote (replace with plain ")' },
  { id: 'curly-quote-s', severity: 'warn', pattern: /[‘’]/g, message: "curly single quote (replace with plain ')" },
  { id: 'ellipsis-char', severity: 'nit',  pattern: /…/g,        message: 'ellipsis character (use "..." instead)' },

  // ---- opener cliches (very strong tells) ----
  { id: 'opener-writing-to',    severity: 'block', pattern: /\bI am writing to (express|apply|inquire|submit|formally)/gi, message: '"I am writing to..." is a flag opener, rewrite' },
  { id: 'opener-hope-this',     severity: 'block', pattern: /\bI hope this (email|message|letter|note|finds you|email finds you)\b/gi, message: '"I hope this finds you..." is the most-flagged opener' },
  { id: 'opener-came-across',   severity: 'warn',  pattern: /\bI (came across|stumbled upon|recently came across) your\b/gi, message: '"I came across your..." flagged opener' },
  { id: 'opener-excited',       severity: 'warn',  pattern: /^I'?m (so |very |incredibly )?excited (to|about)/gim, message: 'opening with "I\'m excited..." reads generic' },

  // ---- passion / generic enthusiasm ----
  { id: 'passionate-about',     severity: 'block', pattern: /\b(I am|I'm) passionate about\b/gi, message: '"passionate about" is the #2 most-flagged phrase' },
  { id: 'deep-passion',         severity: 'warn',  pattern: /\b(deep |strong )?passion for\b/gi, message: '"passion for" reads as filler' },
  { id: 'driven-by-passion',    severity: 'warn',  pattern: /\bdriven by (a |my )?passion\b/gi, message: '"driven by passion" is template language' },
  { id: 'thrilled',             severity: 'warn',  pattern: /\b(I'?m |would be )?thrilled (at|by|to)\b/gi, message: '"thrilled" reads generic' },

  // ---- AI vocabulary fingerprints ----
  { id: 'delve',                severity: 'block', pattern: /\bdelv(e|ed|ing) (into|deeper)\b/gi, message: '"delve" is the canonical ChatGPT tell' },
  { id: 'leverage-verb',        severity: 'warn',  pattern: /\bleverag(e|ed|ing)\s+(my|our|the|these|those|a|an|its|their)\b/gi, message: '"leverage" as a verb reads as AI; use "use" or be specific' },
  { id: 'seamlessly',           severity: 'warn',  pattern: /\bseamlessly\b/gi, message: '"seamlessly" is overused by AI' },
  { id: 'robust',               severity: 'nit',   pattern: /\brobust\b/gi, message: '"robust" — vague AI-favorite; be concrete' },
  { id: 'scalable-and',         severity: 'warn',  pattern: /\bscalable\s+and\s+(robust|reliable|maintainable|efficient)\b/gi, message: '"scalable and ..." adjective cluster reads as template' },
  { id: 'cutting-edge',         severity: 'warn',  pattern: /\bcutting[\s-]edge\b/gi, message: '"cutting-edge" is template language' },
  { id: 'paradigm-shift',       severity: 'warn',  pattern: /\bparadigm shift(ing)?\b/gi, message: '"paradigm shift" is template language' },
  { id: 'synergy',              severity: 'warn',  pattern: /\bsynerg(y|ies|ize|istic)\b/gi, message: '"synergy" reads corporate/AI' },
  { id: 'in-todays-world',      severity: 'block', pattern: /\bin today'?s\s+(fast[\s-]paced\s+)?(world|landscape|market|economy|environment|society)\b/gi, message: '"in today\'s ... world" is template opener' },
  { id: 'tapestry',             severity: 'warn',  pattern: /\btapestry of\b/gi, message: '"tapestry of" — AI fingerprint' },
  { id: 'unwavering',           severity: 'warn',  pattern: /\bunwavering\s+(commitment|dedication|focus|passion)\b/gi, message: '"unwavering ..." is template' },
  { id: 'unique-blend',         severity: 'warn',  pattern: /\b(a |my )?unique blend of\b/gi, message: '"unique blend of" is template' },
  { id: 'navigate-complex',     severity: 'warn',  pattern: /\bnavigat(e|ing) (the |a )?complex\b/gi, message: '"navigate the complex ..." is template' },
  { id: 'dive-deeper',          severity: 'nit',   pattern: /\b(dive|diving) deeper into\b/gi, message: '"dive deeper" is a soft tell' },
  { id: 'foster-collaboration', severity: 'warn',  pattern: /\bfoster(s|ed|ing)?\s+(collaboration|innovation|growth|a culture)\b/gi, message: '"foster ..." is template' },

  // ---- closing cliches ----
  { id: 'look-forward-hearing', severity: 'warn',  pattern: /\bI look forward to hearing from you\b/gi, message: '"I look forward to hearing from you" is the most-flagged closer' },
  { id: 'thank-you-consideration', severity: 'warn', pattern: /\bThank you for your consideration\b/gi, message: '"Thank you for your consideration" reads template' },
  { id: 'discuss-further',      severity: 'warn',  pattern: /\b(discuss this )?(further|in more detail) at your (earliest convenience|convenience)\b/gi, message: 'overly formal closer' },
  { id: 'contribute-to-success',severity: 'warn',  pattern: /\bcontribute to (the |your )?(success|growth|mission|vision) of\b/gi, message: '"contribute to the success of..." is template' },

  // ---- structural / generic ----
  { id: 'company-name-placeholder', severity: 'block', pattern: /\[(Company|Company Name|Hiring Manager|Team|Position|Role)\]/gi, message: 'placeholder text left in draft, replace with actual name' },
  { id: 'first-name-placeholder',   severity: 'block', pattern: /\[(First Name|Name|Recipient)\]/gi, message: 'placeholder name left in draft' },
];

/**
 * Detects "X, Y, and Z" triplet-cluster overuse. AI-generated prose averages
 * ~4 triplets per 300 words; humans average ~1. Three or more in a single
 * draft of any length is a soft signal worth surfacing.
 */
function findTripletClusters(text: string): LintIssue[] {
  const re = /(\b\w+\b)(,\s+\b\w+\b){1,2},?\s+and\s+\b\w+\b/g;
  const matches: Array<{ idx: number; match: string }> = [];
  let m;
  while ((m = re.exec(text)) !== null) {
    matches.push({ idx: m.index, match: m[0] });
  }
  if (matches.length < 3) return [];
  const issues: LintIssue[] = [];
  for (const m of matches) {
    const { line, col } = posToLineCol(text, m.idx);
    issues.push({
      line, col,
      rule: 'triplet-overuse',
      severity: 'warn',
      match: m.match,
      message: `triplet structure ("${m.match.slice(0, 40)}") appears ${matches.length}x; vary syntax`,
    });
  }
  return issues;
}

function posToLineCol(text: string, idx: number): { line: number; col: number } {
  const before = text.slice(0, idx);
  const line = before.split('\n').length;
  const col = idx - before.lastIndexOf('\n');
  return { line, col };
}

export function lintForAITells(text: string): LintIssue[] {
  const issues: LintIssue[] = [];
  for (const rule of RULES) {
    let m;
    rule.pattern.lastIndex = 0;
    while ((m = rule.pattern.exec(text)) !== null) {
      const { line, col } = posToLineCol(text, m.index);
      issues.push({
        line, col,
        rule: rule.id,
        severity: rule.severity,
        match: m[0],
        message: rule.message,
      });
      if (!rule.pattern.global) break;
    }
  }
  issues.push(...findTripletClusters(text));
  issues.sort((a, b) => a.line - b.line || a.col - b.col);
  return issues;
}

export interface LintReport {
  issues: LintIssue[];
  blocks: number;
  warns: number;
  nits: number;
  passed: boolean;
}

export function lint(text: string): LintReport {
  const issues = lintForAITells(text);
  const blocks = issues.filter((i) => i.severity === 'block').length;
  const warns = issues.filter((i) => i.severity === 'warn').length;
  const nits = issues.filter((i) => i.severity === 'nit').length;
  return { issues, blocks, warns, nits, passed: blocks === 0 };
}

// ---- POSITIVE checks (quality gate) ----
// A cover that PASSES the AI-tell linter can still be generic garbage. The quality
// gate is the affirmative complement: did you actually mention this company? Did
// you say anything specific that isn't a tired adjective?

export interface QualityCheck {
  ok: boolean;
  reason: string;
}

export interface QualityReport {
  passed: boolean;
  checks: QualityCheck[];
}

/**
 * Affirmative quality gate. Pass companyName + the JD text. We verify:
 *  1. company name appears in the draft (case-insensitive)
 *  2. at least one number, proper noun, or capitalized phrase exists outside the JD
 *  3. draft length is in a sane range (not 50 words, not 800)
 */
export function checkQuality(draft: string, companyName: string, jd: string = ''): QualityReport {
  const checks: QualityCheck[] = [];
  const draftLower = draft.toLowerCase();
  const wordCount = draft.split(/\s+/).filter(Boolean).length;

  // 1. Company name appears
  const companyLower = companyName.toLowerCase().trim();
  const mentionsCompany = companyLower.length > 0 && draftLower.includes(companyLower);
  checks.push({
    ok: mentionsCompany,
    reason: mentionsCompany
      ? `mentions "${companyName}"`
      : `does not mention "${companyName}" anywhere - this reads as a template`,
  });

  // 2. At least one number or metric in the body (your proof)
  const hasMetric = /\b\d+([.,]\d+)?(ms|s|x|%|k|m|gb|tb|qps|rps)?\b/i.test(draft);
  checks.push({
    ok: hasMetric,
    reason: hasMetric
      ? 'includes at least one number/metric'
      : 'no numbers anywhere - add a metric from your work (latency, throughput, $, team size)',
  });

  // 3. At least one specific proper noun (tech name, product name) NOT in the JD
  const jdLower = jd.toLowerCase();
  const properNouns = draft.match(/\b[A-Z][a-z]+(?:\.[a-z]+)?(?:\s+[A-Z][a-z]+)?\b/g) ?? [];
  const novelProperNouns = properNouns.filter((n) => {
    const nl = n.toLowerCase();
    return nl !== companyLower && !jdLower.includes(nl) && nl.length > 3;
  });
  checks.push({
    ok: novelProperNouns.length >= 2,
    reason: novelProperNouns.length >= 2
      ? `mentions specifics: ${novelProperNouns.slice(0, 3).join(', ')}`
      : `not enough specific proper nouns. Name actual tools, projects, or features (yours OR theirs)`,
  });

  // 4. Length sanity (covers should be ~150-350 words; emails ~80-200)
  const inRange = wordCount >= 80 && wordCount <= 400;
  checks.push({
    ok: inRange,
    reason: inRange
      ? `length ${wordCount} words is in range`
      : wordCount < 80 ? `${wordCount} words is too short - flesh out the specific project` : `${wordCount} words is too long - cut to 200-300`,
  });

  return { passed: checks.every((c) => c.ok), checks };
}

export function formatQualityReport(q: QualityReport): string {
  const lines: string[] = [];
  lines.push(q.passed ? '✓ quality gate passed' : '⚠ quality gate FAILED');
  for (const c of q.checks) {
    lines.push(`  ${c.ok ? '✓' : '✗'} ${c.reason}`);
  }
  return lines.join('\n');
}

/** Render a human-readable report for terminal output. */
export function formatReport(report: LintReport, path?: string): string {
  const { issues, blocks, warns, nits, passed } = report;
  if (!issues.length) {
    return `✓ ${path ?? 'draft'}: no AI-tells detected`;
  }
  const lines: string[] = [];
  const head = passed ? '⚠' : '✗';
  lines.push(`${head} ${path ?? 'draft'}: ${blocks} block, ${warns} warn, ${nits} nit`);
  lines.push('');
  for (const i of issues) {
    const tag = i.severity === 'block' ? '🛑' : i.severity === 'warn' ? '⚠ ' : '· ';
    const loc = `L${i.line}:${i.col}`.padEnd(9);
    lines.push(`  ${tag} ${loc} [${i.rule}] ${i.message}`);
    lines.push(`              "${i.match.replace(/\n/g, ' ').slice(0, 80)}"`);
  }
  if (blocks > 0) {
    lines.push('');
    lines.push(`✗ ${blocks} blocking issue(s). Rewrite the flagged lines.`);
    lines.push(`  Override with --force if you really want to send as-is.`);
  } else {
    lines.push('');
    lines.push(`Draft passes (no blockers). Address warnings if you want a higher chance of cutting through.`);
  }
  return lines.join('\n');
}
