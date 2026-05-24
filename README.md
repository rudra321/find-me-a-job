# scout

A daily job-search agent. Polls 7+ sources, scores against your profile, drafts cover letters and cold emails, all in a clickable HTML queue. **Zero ghost jobs** - you're pulling directly from ATS APIs and founder-posted threads, not LinkedIn.

```
┌──────────────────────────────────────────────────────────────────────┐
│  ATS APIs        →  Greenhouse · Lever · Ashby                       │
│  Founder posts   →  HN "Who is hiring" · YC Jobs · r/forhire · r/*   │
│  Remote feeds    →  WeWorkRemotely · Remote OK · Himalayas           │
│                                                                       │
│         ↓ score against your profile (heuristic or LLM)              │
│         ↓ LLM fit-check ("would the recruiter screen this through?") │
│         ↓ batch-prep cover letters + outreach drafts                 │
│                                                                       │
│  http://localhost:3737  →  click row to open · ✓ to mark sent        │
└──────────────────────────────────────────────────────────────────────┘
```

## Why this exists

LinkedIn and Indeed are 90% ghost listings. The good roles live on company ATS pages and founder-posted threads (HN, YC, Reddit). Scout pulls from where the real jobs are and scores them against *your* profile - your YOE, your stack, the companies you're avoiding - so the daily output is roles you can actually win.

## What you get

- **7 free sources, no scraping**: Greenhouse / Lever / Ashby (the ATS APIs cover ~60% of YC startups), HN's monthly hiring thread, YC's job board, Reddit hiring subreddits, WeWorkRemotely / Remote OK / Himalayas RSS.
- **Heuristic scorer** (free, no API key) with 4 built-in level presets - junior / mid / senior / staff. Each pre-tunes ~30 weighted signals so the YOE band you actually want gets boosted and the ones you don't get penalized.
- **LLM fit-check**: optional second pass that reads the JD + your profile and returns yes/stretch/no. Filters out the wasted applications before you write a single cover letter.
- **LLM drafts**: cover letters and cold emails generated from your profile + the JD. Groq is free.
- **Cold-mail pipeline**: find 2-5 humans per company (LLM-grounded search), email-pattern-guess + MX-validate, draft → clipboard.
- **Clickable HTML queue** with a local server: click row → opens in browser, click ✓ → writes back to `db/jobs.tsv`. No CLI roundtrip per job.
- **TSV file DB**: `db/jobs.tsv`, `db/companies.tsv`, `db/people.tsv`. Diff-friendly, grep-friendly, you own your data.

## Install

```bash
git clone https://github.com/rudra321/find-me-a-job.git
cd find-me-a-job
npm install
```

(npm package coming soon; for now it's a clone-and-run.)

## Quickstart

```bash
# In the directory where you want your job search to live
mkdir ~/my-job-search && cd ~/my-job-search

# Run the wizard - scaffolds scout.config.yaml + profile/ + db/
node /path/to/find-me-a-job/src/index.ts init

# Edit your profile
$EDITOR profile/resume.md          # paste your resume
$EDITOR profile/positioning.md     # how you frame yourself

# Add your free Groq key (or Gemini, or Anthropic)
echo "GROQ_API_KEY=gsk_..." >> .env

# Find jobs and queue them
node /path/to/find-me-a-job/src/index.ts daily

# Open the clickable queue
node /path/to/find-me-a-job/src/index.ts server
# → http://localhost:3737
```

Or alias it:
```bash
alias scout='node /path/to/find-me-a-job/src/index.ts'
scout init
scout daily
scout server
```

## Configuration

After `scout init`, you have `scout.config.yaml` in your search directory:

```yaml
user:
  name: Your Name
  email: you@example.com
  github: your-handle
  linkedin: your-handle
  yoe: 3
  level: mid              # junior | mid | senior | staff - drives the scoring preset

target:
  titles: [Software Engineer, Founding Engineer]
  domains: [typescript, llm, postgres]
  locations: [remote, berlin]

# Hard-skip: these never appear in your queue
skip_companies:
  - bigcorp-you-dislike

# Anti-target: still appear but soft-penalized (you're stretching at these)
anti_target_companies:
  - some-faang

llm:
  scoring: heuristic      # heuristic (free) | gemini | groq | anthropic
  provider: groq          # for cover-letter + email drafts

# Optional per-tag overrides (advanced)
weights: {}
```

See `examples/profiles/` for full templates at each level.

## Commands

| Command | What it does |
|---|---|
| `scout init` | Interactive wizard. Scaffolds `scout.config.yaml`, `profile/`, `db/` |
| `scout daily` | Runs every source, scores, fit-checks, drafts batch covers, rebuilds queue |
| `scout server` | Local HTTP on :3737. Click-to-open + ✓ to mark sent. **Keep this running.** |
| `scout queue` | Regenerates `apply/QUEUE.html` (grouped by source, top N per source) |
| `scout scout` | Poll every company in `db/companies.tsv` via Greenhouse/Lever/Ashby |
| `scout scout-hn` | Pull current month's HN "Who is hiring?" thread |
| `scout scout-yc` | Every YC company's currently-open roles |
| `scout scout-reddit` | r/forhire, r/remotejs, r/IndianITHiring, monthly threads |
| `scout scout-remote` | WeWorkRemotely + Remote OK + Himalayas |
| `scout discover <q>` | Search-based discovery for new companies (needs Tavily/Brave key) |
| `scout fit-check [N]` | LLM screens top N inbox jobs → yes/stretch/no |
| `scout cover <id>` | Draft a cover letter for one job → `apply/<id>/cover.md` |
| `scout batch-prep N` | Cover + outreach for top N jobs |
| `scout find-people <id>` | LLM-search for humans at the company |
| `scout email <person-id>` | Draft cold email, copy to clipboard |

## LLM providers

Free first, paid second:

| Provider | Free tier | Get a key |
|---|---|---|
| **Groq** | No daily cap, ~30 req/min, Llama 3.3 70B | https://console.groq.com |
| **Gemini** | 1500 req/day, Gemini Flash | https://aistudio.google.com/apikey |
| **Anthropic** | Pay-per-use, Claude Haiku/Sonnet/Opus | https://console.anthropic.com |
| **None** | Heuristic scoring still works; no drafts | - |

Set the key in `.env` and the relevant `llm.provider` in `scout.config.yaml`.

## ATS coverage

Three ATS APIs are wired (covers ~60% of YC-backed companies):

| ATS | API | Auth |
|---|---|---|
| Greenhouse | `https://boards-api.greenhouse.io/v1/boards/{token}/jobs` | none |
| Lever | `https://api.lever.co/v0/postings/{slug}?mode=json` | none |
| Ashby | `https://api.ashbyhq.com/posting-api/job-board/{slug}` | none |

For companies on Workday / Greenhouse-but-custom-domain / custom HTML - the `discover` command uses search to find roles, or implement a new adapter in `src/ats/`.

## Architecture

Everything is pluggable behind a small interface. Add a new search provider, ATS, LLM, or job source without touching the rest:

```
src/
├── index.ts                # CLI dispatcher
├── config.ts               # Loads scout.config.yaml + .env
├── promptBuilder.ts        # Builds LLM prompts from your config
├── policy.ts               # skip_companies + anti_target_companies
├── scoring/
│   ├── presets.ts          # junior/mid/senior/staff weight packs
│   ├── heuristic.ts        # Free keyword scorer
│   ├── groq.ts             # Llama 3.3 via Groq
│   ├── gemini.ts           # Gemini Flash
│   └── anthropic.ts        # Claude Haiku/Sonnet
├── sources/                # Per-source pullers
│   ├── hn-hiring.ts
│   ├── reddit.ts
│   ├── rss.ts              # WWR + RemoteOK
│   ├── himalayas.ts
│   ├── yc.ts
│   ├── people-search.ts    # Gemini-grounded
│   └── email-guess.ts      # Pattern + MX validate
├── ats/
│   ├── greenhouse.ts
│   ├── lever.ts
│   └── ashby.ts
├── search/                 # Used by `discover` only
│   ├── tavily.ts
│   ├── brave.ts
│   └── claude.ts
└── commands/               # One file per subcommand
    ├── init.ts             # ← interactive setup wizard
    ├── daily.ts            # ← runs everything
    ├── server.ts           # ← local HTTP on :3737
    ├── queue.ts            # ← clickable HTML, source-grouped
    └── ...
```

## File layout in your search directory

```
~/my-job-search/
├── scout.config.yaml      # ← your config (created by `scout init`)
├── .env                   # ← API keys (gitignored)
├── profile/
│   ├── resume.md          # ← your resume in markdown
│   └── positioning.md     # ← how you frame yourself
├── db/
│   ├── jobs.tsv           # ← every job ever found
│   ├── companies.tsv      # ← watchlist
│   ├── people.tsv         # ← cold-mail pipeline
│   └── runs.tsv           # ← scout invocation log
└── apply/
    ├── QUEUE.html         # ← what `scout server` serves
    └── <jobId>-<slug>/    # ← per-job folder with cover.md, outreach.md
```

## Design choices

- **TSV not SQLite**: greppable, diffable, you can edit it in vim. Single-user tool, no concurrent writes.
- **No `node_modules` of CLI frameworks**: raw `process.argv`. Three runtime deps total.
- **Heuristic by default**: scoring works with zero API keys. Add LLM only when you want better filtering.
- **No auto-apply**: you apply, always. Scout brings roles to you with a score; the apply step is yours.
- **Configurable level presets, not magic ML**: it's just regex signals with per-level weights. You can read the rules and tweak them.

## What it deliberately does NOT do

- **Auto-apply to anything.** Recruiters detect this. You click, you apply.
- **Scrape behind logins** (LinkedIn, Indeed). Use the search-based `discover` command for those.
- **Send cold emails for you.** Drafts go to clipboard; you review and send.

## Contributing

PRs welcome. Particularly:
- New ATS adapters (Workday, Smartrecruiters, Workable, Recruitee)
- New sources (Welcome to the Jungle, Wellfound, AngelList Talent)
- Better fit-check heuristics for different career stages

## License

MIT - see [LICENSE](./LICENSE).
