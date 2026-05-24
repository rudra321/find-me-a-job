// Level presets for the heuristic scorer. Picked by `user.level` in scout.config.yaml.
//
// Each preset defines the YOE band + title weighting appropriate for that career stage.
// A junior gets boosted on "graduate / SDE-1" roles; a staff engineer gets boosted on
// "principal / architect" roles. Both share the same UNIVERSAL_SIGNALS (red-flag keywords).

import type { Level } from '../config.js';

export interface Signal {
  pattern: RegExp;
  weight: number;
  tag?: string;
}

// Patterns and weights common to all levels - red-flag keywords, anti-AI shops, etc.
export const UNIVERSAL_SIGNALS: Signal[] = [
  // Hard negatives (red flags)
  { pattern: /\b(bond|service agreement|training[\s-]bond)\b/i, weight: -40, tag: 'red-flag-bond' },
  { pattern: /\bunpaid (trial|internship)\b/i, weight: -35, tag: 'red-flag-unpaid' },
  { pattern: /\bwe['']?re (like )?a family\b/i, weight: -10, tag: 'culture-red-flag' },
  { pattern: /\b6[\s-]?day work week\b/i, weight: -25, tag: 'red-flag-6day' },
  { pattern: /\bno (ai|llm|copilot|cursor) (tools? )?(allowed|permitted)\b/i, weight: -20, tag: 'anti-ai' },

  // Buzzword penalties
  { pattern: /\b(rockstar|ninja|10x developer)\b/i, weight: -8, tag: 'buzzword' },

  // Soft negatives
  { pattern: /\bleetcode\b/i, weight: -5, tag: 'leetcode-heavy' },
  { pattern: /\b(5|6|7)[\s-]?(plus |round)/i, weight: -3, tag: 'long-interview' },

  // Common positive: remote / flexible
  { pattern: /\b(remote|distributed|anywhere)\b/i, weight: 4, tag: 'remote' },
];

// Per-level title + YOE weights.
export interface Preset {
  title_boosts: Signal[];
  title_penalties: Signal[];
  yoe_boosts: Signal[];
  yoe_penalties: Signal[];
}

export const PRESETS: Record<Level, Preset> = {
  junior: {
    title_boosts: [
      { pattern: /\b(graduate|junior|associate|sde[\s-]?1|engineer\s*i)\b/i, weight: 16, tag: 'junior-fit' },
      { pattern: /\b(entry[\s-]?level|new[\s-]?grad|early[\s-]?career)\b/i, weight: 14, tag: 'entry' },
      { pattern: /\bintern(ship)?\b/i, weight: 10, tag: 'intern' },
      { pattern: /\b(trainee|fresher|apprentice)\b/i, weight: 8, tag: 'trainee' },
    ],
    title_penalties: [
      { pattern: /\bsenior\b/i, weight: -15, tag: 'too-senior' },
      { pattern: /\b(staff|principal|lead|architect|distinguished|director|head of|vp of|founding)\b/i, weight: -30, tag: 'way-too-senior' },
      { pattern: /\bmember of technical staff\b/i, weight: -25, tag: 'mts-too-senior' },
    ],
    yoe_boosts: [
      { pattern: /\b(0|1|2)\s*\+?\s*(year|yr)/i, weight: 14, tag: 'yoe-match' },
      { pattern: /\b0[\s-]?(to[\s-]?)?2\s*(years|yrs)\b/i, weight: 16, tag: 'yoe-perfect-0-2' },
    ],
    yoe_penalties: [
      { pattern: /\b(3|4|5)\+\s*(year|yr)/i, weight: -15, tag: 'yoe-stretch' },
      { pattern: /\b(7|10|12|15)\+\s*(year|yr)/i, weight: -30, tag: 'yoe-way-too-high' },
    ],
  },

  mid: {
    title_boosts: [
      { pattern: /\b(software engineer|sde[\s-]?2|engineer\s*ii|mid[\s-]?level)\b/i, weight: 14, tag: 'mid-fit' },
      { pattern: /\b(founding|first)\s+(engineer|swe|product engineer|software engineer)\b/i, weight: 14, tag: 'founding' },
      { pattern: /\bproduct engineer\b/i, weight: 10, tag: 'product-eng' },
      { pattern: /\bfull[\s-]stack\b/i, weight: 8, tag: 'fullstack' },
      { pattern: /\b(applied ai|forward[\s-]deployed|solutions? engineer|deployment engineer|ai engineer)\b/i, weight: 12, tag: 'applied-ai' },
      { pattern: /\bsenior software engineer\b/i, weight: 7, tag: 'senior-stretch' },
    ],
    title_penalties: [
      { pattern: /\b(staff|principal|architect|distinguished|director|head of|vp of)\s/i, weight: -25, tag: 'too-senior' },
      { pattern: /\bmember of technical staff\b/i, weight: -20, tag: 'mts-too-senior' },
      { pattern: /\blead (engineer|software engineer|developer)\b/i, weight: -15, tag: 'lead-stretch' },
      { pattern: /\b(intern|fresher|trainee|graduate|associate software engineer)\b/i, weight: -25, tag: 'too-junior' },
    ],
    yoe_boosts: [
      { pattern: /\b2[\s-]?(to[\s-]?)?5\s*(years|yrs)\b/i, weight: 18, tag: 'yoe-perfect-2-5' },
      { pattern: /\b3[\s-]?(to[\s-]?)?5\s*(years|yrs)\b/i, weight: 16, tag: 'yoe-perfect-3-5' },
      { pattern: /\b3\+\s*(year|yr)/i, weight: 12, tag: 'yoe-good' },
    ],
    yoe_penalties: [
      { pattern: /\b5\+\s*(year|yr)/i, weight: -10, tag: 'yoe-mild-stretch' },
      { pattern: /\b(7|8|10|12|15)\+\s*(year|yr)/i, weight: -25, tag: 'yoe-too-high' },
      { pattern: /\b(0|1)\s*(year|yr)/i, weight: -10, tag: 'yoe-too-low' },
    ],
  },

  senior: {
    title_boosts: [
      { pattern: /\b(senior software engineer|sse|sde[\s-]?3|engineer\s*iii)\b/i, weight: 16, tag: 'senior-fit' },
      { pattern: /\b(tech lead|technical lead|staff engineer|founding engineer)\b/i, weight: 12, tag: 'lead' },
      { pattern: /\b(engineering manager|em)\b/i, weight: 8, tag: 'em' },
      { pattern: /\bsenior\s+(backend|frontend|full[\s-]stack|infra|platform|data|ml)\s+engineer\b/i, weight: 14, tag: 'senior-specialty' },
    ],
    title_penalties: [
      { pattern: /\b(intern|junior|graduate|sde[\s-]?1|engineer\s*i|associate|entry[\s-]?level|new[\s-]?grad)\b/i, weight: -25, tag: 'too-junior' },
      { pattern: /\b(principal|distinguished|director of engineering|vp of engineering)\b/i, weight: -12, tag: 'stretch-up' },
    ],
    yoe_boosts: [
      { pattern: /\b(4|5|6|7)[\s-]?(to[\s-]?)?(8|9|10)\s*(years|yrs)\b/i, weight: 18, tag: 'yoe-perfect-5-10' },
      { pattern: /\b(5|6|7)\+\s*(year|yr)/i, weight: 14, tag: 'yoe-good' },
    ],
    yoe_penalties: [
      { pattern: /\b(0|1|2)\s*\+?\s*(year|yr)/i, weight: -20, tag: 'yoe-too-low' },
      { pattern: /\b(12|15|20)\+\s*(year|yr)/i, weight: -8, tag: 'yoe-stretch-up' },
    ],
  },

  staff: {
    title_boosts: [
      { pattern: /\b(staff engineer|principal engineer|sde[\s-]?4|engineer\s*iv)\b/i, weight: 18, tag: 'staff-fit' },
      { pattern: /\b(distinguished|architect|tech lead|technical lead)\b/i, weight: 12, tag: 'staff-adj' },
      { pattern: /\b(head of (engineering|platform)|director of engineering)\b/i, weight: 10, tag: 'eng-leadership' },
      { pattern: /\bmember of technical staff\b/i, weight: 14, tag: 'mts-senior' },
    ],
    title_penalties: [
      { pattern: /\b(intern|junior|graduate|sde[\s-]?[12]|engineer\s*i{1,2}\b|associate|entry[\s-]?level|mid[\s-]?level)\b/i, weight: -30, tag: 'too-junior' },
      { pattern: /\bsenior software engineer\b/i, weight: -8, tag: 'slight-step-down' },
    ],
    yoe_boosts: [
      { pattern: /\b(8|10)\+\s*(year|yr)/i, weight: 18, tag: 'yoe-good' },
      { pattern: /\b(7|8|9|10)[\s-]?(to[\s-]?)?(12|15)\s*(years|yrs)\b/i, weight: 14, tag: 'yoe-perfect' },
    ],
    yoe_penalties: [
      { pattern: /\b(0|1|2|3)\s*\+?\s*(year|yr)/i, weight: -25, tag: 'yoe-too-low' },
    ],
  },
};

/** Build the full signal list for a level: universals + level-specific signals + user overrides. */
export function buildSignals(level: Level, weightOverrides: Record<string, number> = {}): Signal[] {
  const preset = PRESETS[level];
  const all = [
    ...UNIVERSAL_SIGNALS,
    ...preset.title_boosts,
    ...preset.title_penalties,
    ...preset.yoe_boosts,
    ...preset.yoe_penalties,
  ];
  // Apply user-configured weight overrides (by tag)
  return all.map((s) => {
    if (s.tag && weightOverrides[s.tag] !== undefined) {
      return { ...s, weight: weightOverrides[s.tag] };
    }
    return s;
  });
}
