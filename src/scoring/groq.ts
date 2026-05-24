// Groq scorer - uses their OpenAI-compatible API with Llama 3.3 70B.
// FREE tier: ~30 req/min, ~14400 req/day. Plenty for daily scout.
// Get a key at https://console.groq.com (no payment method required).

import { fetch } from 'undici';
import { config } from '../config.js';
import { buildScoringSystem, loadProfileText } from '../promptBuilder.js';
import type { ScoringProvider } from './provider.js';
import type { RawPosting, ScoreResult } from '../types.js';

export class GroqScorer implements ScoringProvider {
  readonly name = 'groq';
  private profileText: string;
  private system: string;

  constructor() {
    this.profileText = loadProfileText();
    this.system = buildScoringSystem();
  }

  async score(posting: RawPosting, companyName: string): Promise<ScoreResult> {
    const userMsg = [
      `# CANDIDATE PROFILE`, this.profileText, ``,
      `# JOB POSTING`,
      `Company: ${companyName}`,
      `Title: ${posting.title}`,
      `Location: ${posting.location ?? ''}`,
      ``, `Description:`, (posting.description ?? '').slice(0, 3000),
    ].join('\n');

    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.groqApiKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: config.groqModel,
        max_tokens: 800,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: this.system },
          { role: 'user', content: userMsg },
        ],
      }),
    });

    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`groq ${res.status}: ${txt.slice(0, 200)}`);
    }
    const data = (await res.json()) as { choices: Array<{ message: { content: string } }> };
    return parseScore(data.choices?.[0]?.message?.content ?? '');
  }
}

function parseScore(text: string): ScoreResult {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return { score: 50, reasoning: 'parse failed', green_flags: [], red_flags: ['unscored'], tags: [] };
  try {
    const obj = JSON.parse(m[0]);
    return {
      score: Math.max(0, Math.min(99, Number(obj.score) || 0)),
      reasoning: String(obj.reasoning ?? ''),
      green_flags: Array.isArray(obj.green_flags) ? obj.green_flags.map(String) : [],
      red_flags: Array.isArray(obj.red_flags) ? obj.red_flags.map(String) : [],
      tags: Array.isArray(obj.tags) ? obj.tags.map(String) : [],
    };
  } catch {
    return { score: 50, reasoning: 'json parse error', green_flags: [], red_flags: ['unscored'], tags: [] };
  }
}
