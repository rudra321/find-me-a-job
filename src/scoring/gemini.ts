// Gemini scorer - Google's free tier is generous (~1.5M tokens/day on Flash).
// Get a key at https://aistudio.google.com/app/apikey (no payment method required).

import { fetch } from 'undici';
import { config } from '../config.js';
import { buildScoringSystem, loadProfileText } from '../promptBuilder.js';
import type { ScoringProvider } from './provider.js';
import type { RawPosting, ScoreResult } from '../types.js';

export class GeminiScorer implements ScoringProvider {
  readonly name = 'gemini';
  private profileText: string;
  private system: string;
  private model: string;

  constructor() {
    this.profileText = loadProfileText();
    this.system = buildScoringSystem();
    this.model = config.geminiModel;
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

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'X-goog-api-key': config.geminiApiKey,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: this.system }] },
        contents: [{ role: 'user', parts: [{ text: userMsg }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.2,
          maxOutputTokens: 800,
        },
      }),
    });

    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`gemini ${res.status}: ${txt.slice(0, 200)}`);
    }
    const data = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text: string }> } }> };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    return parseScore(text);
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
