// Unified LLM completion. Same backend selection as ScoringProvider (Gemini default).
// Used by `cover`, `outreach`, and future `research` / `interview-prep` commands.

import { fetch } from 'undici';
import Anthropic from '@anthropic-ai/sdk';
import { config } from './config.js';

export type LLMBackend = 'gemini' | 'anthropic' | 'groq';

export interface CompleteOpts {
  maxTokens?: number;
  temperature?: number;
}

/** Pick backend from env. Honor LLM_PROVIDER env var if set, else fall back to whichever key exists. */
function pickBackend(): LLMBackend {
  const explicit = (process.env.LLM_PROVIDER ?? '').toLowerCase();
  if (explicit === 'gemini' && config.geminiApiKey) return 'gemini';
  if (explicit === 'groq' && config.groqApiKey) return 'groq';
  if (explicit === 'anthropic' && config.anthropicApiKey) return 'anthropic';
  // Auto-detect - preferred order can be flipped via LLM_PROVIDER above
  if (config.groqApiKey) return 'groq';      // free tier, no daily quota issues
  if (config.geminiApiKey) return 'gemini';  // free tier, 1500/day
  if (config.anthropicApiKey) return 'anthropic';
  throw new Error('No LLM key set. Need one of: GEMINI_API_KEY | GROQ_API_KEY | ANTHROPIC_API_KEY');
}

export async function complete(system: string, user: string, opts: CompleteOpts = {}): Promise<string> {
  const backend = pickBackend();
  const maxTokens = opts.maxTokens ?? 1024;
  const temperature = opts.temperature ?? 0.4;

  if (backend === 'gemini') return completeGemini(system, user, maxTokens, temperature);
  if (backend === 'groq') return completeGroq(system, user, maxTokens, temperature);
  return completeAnthropic(system, user, maxTokens, temperature);
}

async function completeGemini(system: string, user: string, maxTokens: number, temperature: number): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${config.geminiModel}:generateContent`;
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'X-goog-api-key': config.geminiApiKey, 'content-type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: user }] }],
      generationConfig: {
        temperature,
        maxOutputTokens: maxTokens,
        // Disable Gemini-3's "thinking" tokens - they eat the maxOutputTokens budget
        // before any visible text is emitted. For drafting tasks we want all tokens
        // spent on the output. Newer model versions support this; older silently ignore.
        thinkingConfig: { thinkingBudget: 0 },
      },
    }),
  });
  if (!r.ok) throw new Error(`gemini ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const data = (await r.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text: string }> } }> };
  return data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
}

async function completeGroq(system: string, user: string, maxTokens: number, temperature: number): Promise<string> {
  const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.groqApiKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model: config.groqModel,
      max_tokens: maxTokens,
      temperature,
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    }),
  });
  if (!r.ok) throw new Error(`groq ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const data = (await r.json()) as { choices: Array<{ message: { content: string } }> };
  return data.choices?.[0]?.message?.content ?? '';
}

async function completeAnthropic(system: string, user: string, maxTokens: number, temperature: number): Promise<string> {
  const client = new Anthropic({ apiKey: config.anthropicApiKey });
  const res = await client.messages.create({
    model: config.scoringModel,
    max_tokens: maxTokens,
    temperature,
    system,
    messages: [{ role: 'user', content: user }],
  });
  const t = res.content.find((b) => b.type === 'text') as { text: string } | undefined;
  return t?.text ?? '';
}
