// Anthropic-based scorer. Highest quality but requires API credits.

import Anthropic from '@anthropic-ai/sdk';
import { config } from '../config.js';
import { buildScoringSystem, loadProfileText } from '../promptBuilder.js';
import type { ScoringProvider } from './provider.js';
import type { RawPosting, ScoreResult } from '../types.js';

export class AnthropicScorer implements ScoringProvider {
  readonly name = 'anthropic';
  private client: Anthropic;
  private profileText: string;
  private system: string;

  constructor() {
    this.client = new Anthropic({ apiKey: config.anthropicApiKey });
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
      `Department: ${posting.department ?? ''}`,
      ``, `Description:`, posting.description ?? '(no description)',
    ].join('\n');

    const res = await this.client.messages.create({
      model: config.scoringModel,
      max_tokens: 800,
      system: this.system,
      messages: [{ role: 'user', content: userMsg }],
    });
    const text = res.content.find((b) => b.type === 'text') as { text: string } | undefined;
    return parseScore(text?.text ?? '');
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
