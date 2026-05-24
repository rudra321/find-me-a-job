// People discovery - use LLM with web search grounding to find humans to outreach.
// Returns names + titles + LinkedIn URLs for a given company.

import { fetch } from 'undici';
import { config } from '../config.js';

export interface FoundPerson {
  name: string;
  title: string;
  linkedin_url: string;
  context: string; // why they're a good target
}

const SYSTEM = `You find specific humans worth cold-messaging for a job application.

For the given company + role, find 3-5 actual people whose roles map to ONE of:
- Engineering Manager / VP Engineering / Head of Engineering (direct hiring authority)
- Founding Engineer / Senior Engineer / Tech Lead on the relevant team (peer-level, will refer up)
- Founder / CTO at small startups (decision-makers at <30-person cos)
- Forward Deployed / Applied AI lead (if the role is in that space)

Output ONLY a JSON array (no prose):
[
  {
    "name": "First Last",
    "title": "their actual title",
    "linkedin_url": "https://linkedin.com/in/handle (or empty if unknown)",
    "context": "one-sentence why they're a good target"
  }
]

Skip generic recruiters / HR / Talent Acquisition unless that's all you can find.
Use real names from real sources. If you can't find 3-5, return fewer.
Reply with ONLY the JSON array.`;

export async function findPeopleForCompany(companyName: string, roleTitle: string): Promise<FoundPerson[]> {
  const query = `Find engineers, engineering managers, or founders at ${companyName} who would be the right person to contact about the "${roleTitle}" role. Search LinkedIn, the company team page, and recent hiring posts.`;

  // Use Gemini with Google Search grounding (free tier supports this)
  if (!config.geminiApiKey) return [];

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${config.geminiModel}:generateContent`;
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'X-goog-api-key': config.geminiApiKey, 'content-type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM }] },
      contents: [{ role: 'user', parts: [{ text: query }] }],
      tools: [{ google_search: {} } as any],
      generationConfig: {
        temperature: 0.3,
        maxOutputTokens: 1500,
        thinkingConfig: { thinkingBudget: 0 },
      },
    }),
  });

  if (!r.ok) {
    const txt = await r.text();
    throw new Error(`gemini-search ${r.status}: ${txt.slice(0, 200)}`);
  }
  const data = (await r.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text: string }> } }> };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  return parseFoundPeople(text);
}

function parseFoundPeople(text: string): FoundPerson[] {
  const m = text.match(/\[[\s\S]*\]/);
  if (!m) return [];
  try {
    const arr = JSON.parse(m[0]);
    if (!Array.isArray(arr)) return [];
    return arr.filter((p) => p && typeof p === 'object' && p.name).map((p) => ({
      name: String(p.name).slice(0, 120),
      title: String(p.title ?? '').slice(0, 120),
      linkedin_url: String(p.linkedin_url ?? '').slice(0, 200),
      context: String(p.context ?? '').slice(0, 200),
    }));
  } catch {
    return [];
  }
}
