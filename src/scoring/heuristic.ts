// Keyword-based scorer. Zero dependencies, instant, ~70% as good as LLM scoring for triage.
// Reads signals from scoring/presets.ts based on user.level + custom targets/skills from config.

import { config } from '../config.js';
import { isSkipCompany, isAntiTarget } from '../policy.js';
import { buildSignals } from './presets.js';
import type { ScoringProvider } from './provider.js';
import type { RawPosting, ScoreResult } from '../types.js';

const SENIOR_TITLE_RE = /\b(staff|principal|architect|distinguished|director|head of|vp of|member of technical staff|senior\s*\/\s*staff|tech lead|technical lead)\b/i;

// Founding/first engineer titles - ship-speed signal across all levels.
const FOUNDING_TITLE_RE = /\b(founding|first|founder['']?s? office)\s+(engineer|product engineer|software engineer|swe|developer)\b/i;

export class HeuristicScorer implements ScoringProvider {
  readonly name = 'heuristic';

  private signals = buildSignals(config.user.user.level, config.user.weights);
  private targetTitles = (config.user.target.titles ?? []).map((t) => t.toLowerCase());
  private targetDomains = (config.user.target.domains ?? []).map((d) => d.toLowerCase());
  private targetLocations = (config.user.target.locations ?? []).map((l) => l.toLowerCase());

  async score(posting: RawPosting, companyName: string): Promise<ScoreResult> {
    const text = `${posting.title} ${posting.description ?? ''} ${posting.location ?? ''}`;
    const textLower = text.toLowerCase();
    let score = 50; // baseline
    const greens: string[] = [];
    const reds: string[] = [];
    const tags = new Set<string>();

    // HARD SKIP: company is on the skip list → score=0, fit-check will auto-mark fit:no
    if (isSkipCompany(companyName, posting.company_id)) {
      return {
        score: 0,
        reasoning: `skipped: ${companyName} is in skip_companies`,
        green_flags: [],
        red_flags: [`hard-skip company`],
        tags: ['hard-skip-company'],
      };
    }

    // Soft penalty: anti-target company × senior-ish title (you're stretching too far)
    const isAnti = isAntiTarget(companyName, posting.company_id);
    if (isAnti && SENIOR_TITLE_RE.test(posting.title)) {
      score -= 30;
      reds.push(`anti-target × senior title (likely 5-10+ YOE in practice)`);
      tags.add('stretch-anti-target');
    } else if (isAnti) {
      score -= 8;
      reds.push(`anti-target company (deprioritized)`);
      tags.add('anti-target');
    }

    // Founding engineer boost - applies regardless of level, but matters most for mid.
    if (FOUNDING_TITLE_RE.test(posting.title)) {
      score += 12;
      greens.push(`founding/first engineer`);
      tags.add('founding-eng');
    }

    // Boost: Reddit/HN-sourced jobs are typically smaller cos, more flexible on YOE.
    const coLower = companyName.toLowerCase();
    const dept = posting.department ?? '';
    if (coLower.startsWith('reddit-') || dept.startsWith('hn-') || dept.startsWith('r/')) {
      score += 5;
      greens.push(`small-co source (flexible on requirements)`);
      tags.add('small-co');
    }

    // Apply the level-specific signal pack
    for (const sig of this.signals) {
      if (sig.pattern.test(text)) {
        score += sig.weight;
        if (sig.tag) tags.add(sig.tag);
        const phrase = (text.match(sig.pattern)?.[0] ?? '').toLowerCase();
        if (sig.weight > 0) greens.push(phrase);
        if (sig.weight < -5) reds.push(`${phrase} (penalty ${sig.weight})`);
      }
    }

    // Target-title boost (verbatim match from user config)
    for (const t of this.targetTitles) {
      if (textLower.includes(t)) {
        score += 8;
        greens.push(`target title: ${t}`);
        tags.add('target-title');
      }
    }

    // Target-domain boost
    for (const d of this.targetDomains) {
      if (textLower.includes(d)) {
        score += 5;
        greens.push(`target domain: ${d}`);
        tags.add('target-domain');
      }
    }

    // Target-location boost
    for (const l of this.targetLocations) {
      if (textLower.includes(l)) {
        score += 5;
        greens.push(`target location: ${l}`);
        tags.add('target-location');
      }
    }

    score = Math.max(0, Math.min(99, Math.round(score)));
    const reasoning = `heuristic: ${greens.length} positive signals, ${reds.length} red flags. score=${score}.`;

    return { score, reasoning, green_flags: greens.slice(0, 5), red_flags: reds.slice(0, 5), tags: [...tags] };
  }
}
