// `queue` - single-pane view filtered by FIT. Top: realistic apply list. Below: stretch shelf.

import { writeFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { config } from '../config.js';
import { readJobs, readCompanies } from '../db.js';
import { readFunding } from './funding.js';
import { readLayoffs } from './layoffs.js';
import { fundingMatch } from '../sources/funding.js';
import { layoffMatch, daysSince } from '../sources/layoffs.js';
import type { Job } from '../types.js';

// Cross-source warm/cold signals: funding (last 30d) = warm, layoffs (last 90d) = cold.
interface SignalBadge { kind: 'funding' | 'layoff' | 'fresh'; label: string; tooltip: string; }

function buildBadger(cos: Map<string, string>) {
  const recentFunding = readFunding().filter((e) => daysSince(e.date) <= 30);
  const recentLayoffs = readLayoffs().filter((e) => daysSince(e.date) <= 90);

  return function badgesFor(j: Job): SignalBadge[] {
    const out: SignalBadge[] = [];
    const coName = cos.get(j.co) ?? j.co;

    // 🆕 fresh: scout found this in last 48h
    if (j.found && daysSince(j.found) <= 2) {
      out.push({ kind: 'fresh', label: '🆕', tooltip: `posted/found ${daysSince(j.found)}d ago` });
    }

    // 💰 fresh capital: company raised in last 30d
    for (const e of recentFunding) {
      if (fundingMatch(coName, e.slug)) {
        out.push({ kind: 'funding', label: `💰 ${e.amount}`, tooltip: `${e.headline} (${e.date})` });
        break;
      }
    }

    // 📉 layoff alert: company in TC layoffs feed in last 90d
    for (const e of recentLayoffs) {
      if (layoffMatch(coName, e.slug)) {
        out.push({ kind: 'layoff', label: `📉 layoffs`, tooltip: `${e.size} - ${e.headline} (${e.date})` });
        break;
      }
    }
    return out;
  };
}

export async function runQueue(_limit?: string): Promise<void> {
  const jobs = readJobs();
  const cos = new Map(readCompanies().map((c) => [c.id, c.name]));
  const badgesFor = buildBadger(cos);

  const inbox = jobs.filter((j) => j.status === 'inbox');
  const sent = jobs.filter((j) => j.status === 'sent');
  const active = jobs.filter((j) => ['reply', 'screen', 'onsite'].includes(j.status));

  // Bucket by SOURCE - derived from tags. Excludes fit:no jobs (hidden entirely).
  const visibleInbox = inbox.filter((j) => j.fit !== 'no');
  const bySource = new Map<string, Job[]>();
  for (const j of visibleInbox) {
    const src = sourceOf(j);
    if (!bySource.has(src)) bySource.set(src, []);
    bySource.get(src)!.push(j);
  }
  // Sort: score desc, then freshness desc (newer first when tied)
  for (const list of bySource.values()) {
    list.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return (b.found ?? '').localeCompare(a.found ?? '');
    });
  }

  // Cap per source for readability
  const CAP_PER_SOURCE = 25;

  // Counts (full)
  const fullReady = inbox.filter((j) => j.fit === 'yes').length;
  const fullStretch = inbox.filter((j) => j.fit === 'stretch').length;
  const fullUnchecked = inbox.filter((j) => !j.fit).length;
  const fullNo = inbox.filter((j) => j.fit === 'no').length;

  const today = new Date().toISOString().slice(0, 10);
  const sourceLine = [...bySource.entries()].map(([s, list]) => `**${SOURCE_LABELS[s]?.replace(/^[^a-zA-Z]+/, '') ?? s}** ${list.length}`).join(' · ');
  const lines: string[] = [
    `# Apply Queue - ${today}`,
    ``,
    `Grouped by source: ${sourceLine}`,
    ``,
    `**${fullReady}** realistic · **${fullStretch}** stretches · **${fullUnchecked}** unchecked · **${fullNo}** hidden · **${sent.length}** sent · **${active.length}** active`,
    ``,
    `> Sorted by score within each source. fit:no jobs are hidden (companies in your skip_companies list).`,
    ``,
    `---`,
    ``,
  ];

  // Status-driven sections first (always at top)
  if (active.length > 0) {
    lines.push(`## 🔥 Active interviews  (${active.length})`);
    lines.push('');
    appendJobs(lines, active, cos);
  }
  if (sent.length > 0) {
    lines.push(`## ⏳ Awaiting reply - follow up after 7 days  (${sent.length})`);
    lines.push('');
    appendJobs(lines, sent, cos);
  }

  // SOURCE-DRIVEN sections - main view
  for (const src of SOURCE_ORDER) {
    const list = bySource.get(src);
    if (!list || !list.length) continue;
    const shown = list.slice(0, CAP_PER_SOURCE);
    const label = SOURCE_LABELS[src] ?? src;
    lines.push(`## ${label}  (${shown.length}${list.length > shown.length ? ` of ${list.length}` : ''})`);
    lines.push('');
    appendJobs(lines, shown, cos);
  }
  // Any source we forgot to order
  for (const [src, list] of bySource.entries()) {
    if (SOURCE_ORDER.includes(src)) continue;
    lines.push(`## ${src}  (${list.length})`);
    lines.push('');
    appendJobs(lines, list.slice(0, CAP_PER_SOURCE), cos);
  }

  const out = join(config.applyDir, 'QUEUE.md');
  writeFileSync(out, lines.join('\n'));

  // Also generate clickable HTML version (source-grouped)
  const htmlOut = join(config.applyDir, 'QUEUE.html');
  writeFileSync(htmlOut, renderHtml({ bySource, sent, active, cos, fullReady, fullStretch, fullUnchecked, fullNo, today, CAP_PER_SOURCE, badgesFor }));

  console.log(`✓ wrote ${out}`);
  console.log(`✓ wrote ${htmlOut}`);
  console.log(`\nSource breakdown:`);
  for (const src of SOURCE_ORDER) {
    const list = bySource.get(src);
    if (!list?.length) continue;
    console.log(`   ${SOURCE_LABELS[src]?.padEnd(35) ?? src.padEnd(35)} ${list.length}`);
  }
  console.log(`\n   sent: ${sent.length} · interviews: ${active.length} · hidden: ${fullNo}`);
  console.log(`\nOpen the clickable view:`);
  console.log(`   browser: http://localhost:3737  (start server: scout server)`);
  console.log(`   file:    open ${htmlOut}`);
}

// ---- Source detection from tags ----
const SOURCE_ORDER = ['YC', 'HN', 'Reddit', 'Remote', 'Company'];
const SOURCE_LABELS: Record<string, string> = {
  YC: '🟢 YC startups',
  HN: '🟠 HN "Who is Hiring"',
  Reddit: '🟣 Reddit (r/forhire, r/remotejs, etc.)',
  Remote: '🌍 Remote feeds (WWR · RemoteOK · Himalayas)',
  Company: '🏢 Company careers (ATS)',
};

function sourceOf(j: Job): string {
  const tags = j.tags.split('|');
  const has = (...needles: string[]) => needles.some((n) => tags.includes(n));
  if (has('yc')) return 'YC';
  if (has('hn-hiring')) return 'HN';
  if (has('reddit') || tags.some((t) => t.startsWith('r-'))) return 'Reddit';
  if (has('wwr', 'remoteok', 'himalayas')) return 'Remote';
  return 'Company';
}

function renderHtml(args: {
  bySource: Map<string, Job[]>;
  sent: Job[]; active: Job[];
  cos: Map<string, string>;
  fullReady: number; fullStretch: number; fullUnchecked: number; fullNo: number;
  today: string;
  CAP_PER_SOURCE: number;
  badgesFor: (j: Job) => SignalBadge[];
}): string {
  const { bySource, sent, active, cos, fullReady, fullStretch, fullUnchecked, fullNo, today, CAP_PER_SOURCE, badgesFor } = args;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Apply Queue - ${today}</title>
<style>
  :root {
    --bg: #0e1116; --card: #181c25; --card-hover: #232936;
    --text: #e5e9f0; --muted: #8b96a7; --accent: #7cc4ff;
    --green: #5ee08a; --yellow: #f0c674; --red: #ef6b6b; --gray: #6b7280;
  }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', system-ui, sans-serif; background: var(--bg); color: var(--text); margin: 0; padding: 24px 32px; max-width: 1100px; margin: 0 auto; line-height: 1.5; }
  h1 { font-size: 22px; margin: 0 0 4px; }
  .meta { color: var(--muted); margin-bottom: 24px; font-size: 13px; }
  .counts { display: flex; gap: 16px; flex-wrap: wrap; margin: 16px 0 32px; }
  .count { background: var(--card); padding: 8px 14px; border-radius: 8px; font-size: 13px; }
  .count.green { color: var(--green); }
  .count.yellow { color: var(--yellow); }
  .count.gray { color: var(--gray); }
  .count.muted { color: var(--muted); }
  .filter-bar { display: flex; gap: 8px; margin-bottom: 24px; flex-wrap: wrap; }
  .filter-bar input { flex: 1; min-width: 200px; padding: 10px 14px; border: 1px solid var(--card); border-radius: 8px; background: var(--card); color: var(--text); font-size: 14px; }
  .filter-bar input:focus { outline: none; border-color: var(--accent); }
  h2 { font-size: 14px; text-transform: uppercase; letter-spacing: 0.05em; color: var(--muted); margin: 32px 0 12px; }
  h2 .badge { display: inline-block; background: var(--card); padding: 2px 8px; border-radius: 99px; font-size: 11px; margin-left: 8px; color: var(--text); }
  .job { background: var(--card); padding: 16px 20px; border-radius: 10px; margin-bottom: 8px; display: grid; grid-template-columns: 56px 1fr 140px; gap: 16px; align-items: center; transition: background 0.1s, transform 0.1s, opacity 0.2s; text-decoration: none; color: inherit; cursor: pointer; }
  .job:hover { background: var(--card-hover); transform: translateX(2px); }
  .job:hover .open-icon { color: var(--accent); }
  .job.is-sent { opacity: 0.5; }
  .job.is-sent .title { text-decoration: line-through; text-decoration-color: var(--muted); }
  .actions { display: flex; gap: 6px; align-items: center; justify-content: flex-end; }
  .action { background: transparent; color: var(--muted); border: 1px solid var(--card-hover); padding: 6px 10px; border-radius: 6px; font-size: 13px; cursor: pointer; font-family: inherit; transition: all 0.1s; }
  .action:hover { color: var(--accent); border-color: var(--accent); background: rgba(124,196,255,0.1); }
  .action.sent-btn:hover { color: var(--green); border-color: var(--green); background: rgba(94,224,138,0.1); }
  .action.skip-btn:hover { color: var(--red); border-color: var(--red); background: rgba(239,107,107,0.1); }
  .action.flash { background: var(--green); color: var(--bg); border-color: var(--green); }
  .score { font-weight: 700; font-size: 20px; color: var(--green); text-align: center; }
  .job.stretch .score { color: var(--yellow); }
  .job.unchecked .score { color: var(--gray); }
  .job.sent .score { color: var(--accent); }
  .main { min-width: 0; }
  .title { color: var(--text); font-weight: 600; font-size: 15px; line-height: 1.35; }
  .submeta { color: var(--muted); font-size: 12px; margin-top: 4px; display: flex; gap: 10px; flex-wrap: wrap; }
  .submeta .id { font-family: 'SF Mono', Menlo, monospace; }
  .submeta .verdict { font-style: italic; }
  .signal-badges { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 6px; }
  .signal { display: inline-flex; align-items: center; padding: 2px 8px; border-radius: 99px; font-size: 11px; font-weight: 600; }
  .signal.funding { background: rgba(94,224,138,0.15); color: var(--green); }
  .signal.layoff  { background: rgba(239,107,107,0.15); color: var(--red); }
  .signal.fresh   { background: rgba(124,196,255,0.15); color: var(--accent); }
  .open-icon { color: var(--muted); font-size: 18px; text-align: right; transition: color 0.1s; }
  .hidden { display: none !important; }
  .empty { color: var(--muted); padding: 12px 18px; font-style: italic; }
</style>
</head>
<body>

<h1>📋 Apply Queue</h1>
<div class="meta">${today} · click any title to open the application page · companies in <code>skip_companies</code> auto-filtered</div>

<div class="counts">
  <div class="count green">✅ ${fullReady} realistic fits</div>
  <div class="count yellow">🟡 ${fullStretch} stretches</div>
  <div class="count gray">❓ ${fullUnchecked} unchecked</div>
  <div class="count muted">❌ ${fullNo} filtered out</div>
  <div class="count">⏳ ${sent.length} awaiting reply</div>
  <div class="count">🔥 ${active.length} active interviews</div>
</div>

<div class="filter-bar">
  <input id="search" placeholder="🔍 filter by company / role / tag..." />
</div>

${active.length ? renderSection('🔥 Active interviews', active, cos, 'sent', active.length, badgesFor) : ''}
${sent.length ? renderSection('⏳ Awaiting reply (follow up after 7 days)', sent, cos, 'sent', sent.length, badgesFor) : ''}
${SOURCE_ORDER.map((src) => {
  const list = bySource.get(src);
  if (!list || !list.length) return '';
  const shown = list.slice(0, CAP_PER_SOURCE);
  return renderSection(SOURCE_LABELS[src] ?? src, shown, cos, 'ready', list.length, badgesFor);
}).join('\n')}

<script>
  // Live search
  const search = document.getElementById('search');
  search.addEventListener('input', () => {
    const q = search.value.toLowerCase();
    document.querySelectorAll('.job').forEach((el) => {
      const text = el.textContent.toLowerCase();
      el.classList.toggle('hidden', q && !text.includes(q));
    });
  });

  // Click row → open job URL in new tab (excluding clicks on action buttons)
  document.querySelectorAll('.job').forEach((row) => {
    row.addEventListener('click', (e) => {
      if (e.target.closest('.action')) return; // button clicks handled separately
      const url = row.dataset.url;
      if (url) window.open(url, '_blank', 'noopener');
    });
  });

  // Mark sent / skip via local server (if running)
  const SERVER = window.location.protocol === 'file:' ? null : window.location.origin;
  async function updateStatus(id, status, btn) {
    if (!SERVER) {
      btn.textContent = '⚠ start server';
      setTimeout(() => { btn.textContent = btn.dataset.orig ?? '✓'; }, 1500);
      alert('Start the local server first:\\n\\n  scout server\\n\\nThen open http://localhost:3737 instead of the file://');
      return;
    }
    try {
      const r = await fetch(SERVER + '/status/' + id + '/' + status, { method: 'POST' });
      if (!r.ok) throw new Error('http ' + r.status);
      btn.classList.add('flash');
      btn.textContent = status === 'sent' ? '✓ sent' : '✕ skip';
      const row = btn.closest('.job');
      if (status === 'sent') row.classList.add('is-sent');
      if (status === 'skip') row.style.display = 'none';
      setTimeout(() => btn.classList.remove('flash'), 600);
    } catch (err) {
      btn.textContent = '✗ err';
      console.error(err);
      setTimeout(() => { btn.textContent = btn.dataset.orig ?? '✓'; }, 1500);
    }
  }

  document.querySelectorAll('.sent-btn').forEach((btn) => {
    btn.dataset.orig = btn.textContent;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      updateStatus(btn.dataset.id, 'sent', btn);
    });
  });
  document.querySelectorAll('.skip-btn').forEach((btn) => {
    btn.dataset.orig = btn.textContent;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      updateStatus(btn.dataset.id, 'skip', btn);
    });
  });
</script>

</body>
</html>`;
}

function renderSection(title: string, jobs: Job[], cos: Map<string, string>, cls: string, fullCount: number, badgesFor: (j: Job) => SignalBadge[]): string {
  if (!jobs.length) {
    return `<h2>${title}<span class="badge">0</span></h2><div class="empty">none</div>`;
  }
  return `
<h2>${title}<span class="badge">${jobs.length}${fullCount > jobs.length ? ` of ${fullCount}` : ''}</span></h2>
${jobs.map((j) => renderJob(j, cos, cls, badgesFor(j))).join('\n')}
`;
}

function renderJob(j: Job, cos: Map<string, string>, cls: string, badges: SignalBadge[]): string {
  const companyName = cos.get(j.co) ?? j.co;
  const whyTag = j.tags.split('|').find((t) => t.startsWith('why:'))?.replace('why:', '');
  const url = escapeAttr(j.url);
  const title = escapeText(j.title);
  const isSent = j.status === 'sent';
  const badgeHtml = badges.length
    ? `<div class="signal-badges">${badges.map((b) => `<span class="signal ${b.kind}" title="${escapeAttr(b.tooltip)}">${escapeText(b.label)}</span>`).join('')}</div>`
    : '';
  return `<div class="job ${cls}${isSent ? ' is-sent' : ''}" data-id="${j.id}" data-url="${url}">
  <div class="score">${j.score}</div>
  <div class="main">
    <div class="title">${title}</div>
    <div class="submeta">
      <span class="id">${j.id}</span>
      <span>${escapeText(companyName)}</span>
      ${j.fit ? `<span>· ${j.fit}</span>` : ''}
      ${whyTag ? `<span class="verdict">- ${escapeText(whyTag)}</span>` : ''}
    </div>
    ${badgeHtml}
  </div>
  <div class="actions">
    <button class="action sent-btn" data-id="${j.id}" title="mark sent">${isSent ? '✓ sent' : '✓'}</button>
    <button class="action skip-btn" data-id="${j.id}" title="not interested">✕</button>
    <span class="open-icon">↗</span>
  </div>
</div>`;
}

function escapeText(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttr(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function appendJobs(lines: string[], jobs: Job[], cos: Map<string, string>, brief = false): void {
  for (const j of jobs) {
    const dir = findApplyFolder(j.id);
    const hasCover = dir && existsSync(join(dir, 'cover.md')) ? '✅' : '❌';
    const hasOutreach = dir && existsSync(join(dir, 'outreach.md')) ? '✅' : '❌';
    const companyName = cos.get(j.co) ?? j.co;
    const whyTag = j.tags.split('|').find((t) => t.startsWith('why:'))?.replace('why:', '');

    lines.push(`### [${j.score}] \`${j.id}\` - ${companyName}${j.fit ? ` · ${j.fit}` : ''}`);
    lines.push(`**${j.title}**`);
    lines.push('');
    lines.push(`- URL: ${j.url}`);
    if (whyTag) lines.push(`- LLM verdict: *${whyTag}*`);
    if (!brief) {
      lines.push(`- Cover ${hasCover} · Outreach ${hasOutreach}`);
    }
    lines.push('');
    lines.push('```bash');
    lines.push(`scout apply ${j.id}     # then submit, then:`);
    lines.push(`scout status ${j.id} sent`);
    lines.push('```');
    lines.push('');
    lines.push('---');
    lines.push('');
  }
}

function findApplyFolder(jobId: string): string | null {
  if (!existsSync(config.applyDir)) return null;
  const entries = readdirSync(config.applyDir, { withFileTypes: true });
  const match = entries.find((e) => e.isDirectory() && e.name.startsWith(`${jobId}-`));
  return match ? join(config.applyDir, match.name) : null;
}
