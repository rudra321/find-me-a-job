// Pluggable scoring backend. Default: heuristic (no LLM, no cost, works offline).
// Swap to Anthropic / Groq / Gemini by setting SCORING_PROVIDER.

import type { RawPosting, ScoreResult } from '../types.js';

export interface ScoringProvider {
  readonly name: string;
  score(posting: RawPosting, companyName: string): Promise<ScoreResult>;
}

import { config } from '../config.js';
import { HeuristicScorer } from './heuristic.js';
import { AnthropicScorer } from './anthropic.js';
import { GroqScorer } from './groq.js';
import { GeminiScorer } from './gemini.js';

export function makeScoringProvider(): ScoringProvider {
  switch (config.scoringProvider) {
    case 'anthropic':
      if (!config.anthropicApiKey) {
        console.warn('SCORING_PROVIDER=anthropic but no key, falling back to heuristic');
        return new HeuristicScorer();
      }
      return new AnthropicScorer();
    case 'groq':
      if (!config.groqApiKey) {
        console.warn('SCORING_PROVIDER=groq but no key, falling back to heuristic');
        return new HeuristicScorer();
      }
      return new GroqScorer();
    case 'gemini':
      if (!config.geminiApiKey) {
        console.warn('SCORING_PROVIDER=gemini but no key, falling back to heuristic');
        return new HeuristicScorer();
      }
      return new GeminiScorer();
    case 'heuristic':
    default:
      return new HeuristicScorer();
  }
}
