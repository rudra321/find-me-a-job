// `scout oss <job-id | company>` - finds beginner-friendly open issues in the company's
// public GitHub repos. Shipping a merged PR before applying is the highest-signal
// proof-of-work tactic in 2026 (OpenSauced case: 3 PRs -> CEO DM with offer).

import { writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { config } from '../config.js';
import { readJobs, readCompanies } from '../db.js';
import { applyFolder } from '../applyDir.js';
import { findOrg, listOrgRepos, findBeginnerIssues, type GhIssue, type GhRepo } from '../sources/github.js';

const MAX_REPOS_TO_SCAN = 8;
const MAX_ISSUES_PER_REPO = 5;

export async function runOss(arg?: string): Promise<void> {
  if (!arg) {
    console.log(`usage: scout oss <job-id | company-name>

Finds open "good first issue" and "help wanted" tickets in the target company's
public GitHub repos. Ship a PR before you apply - it's the highest-signal
proof-of-work move in 2026.

Tip: set GITHUB_TOKEN in your .env for 5000 req/hr (default unauth is 60/hr).`);
    return;
  }

  let companyName = arg;
  let jobId: string | null = null;
  if (/^j\d+$/i.test(arg)) {
    const job = readJobs().find((j) => j.id === arg);
    if (!job) { console.log(`job ${arg} not found in jobs.tsv`); return; }
    jobId = job.id;
    const co = readCompanies().find((c) => c.id === job.co);
    companyName = co?.name ?? job.co;
  }

  console.log(`🔎 finding GitHub org for "${companyName}"...`);
  const org = await findOrg(companyName);
  if (!org) {
    console.log(`no GitHub org found for "${companyName}". try \`scout oss <exact-org-name>\`.`);
    return;
  }
  console.log(`✓ org: github.com/${org.login}${org.description ? `  (${org.description.slice(0, 80)})` : ''}`);

  console.log(`📦 listing recent repos...`);
  const repos = (await listOrgRepos(org.login, 30)).slice(0, MAX_REPOS_TO_SCAN);
  if (!repos.length) {
    console.log('no public repos found.');
    return;
  }
  console.log(`✓ scanning top ${repos.length} active repos for beginner issues...\n`);

  const found: Array<{ repo: GhRepo; issue: GhIssue }> = [];
  for (const repo of repos) {
    if (repo.open_issues_count === 0) continue;
    try {
      const issues = await findBeginnerIssues(repo.full_name, MAX_ISSUES_PER_REPO);
      for (const issue of issues) found.push({ repo, issue });
      if (issues.length) console.log(`  ${repo.full_name}: ${issues.length} beginner issue(s) (${repo.language || '?'}, ★${repo.stargazers_count})`);
    } catch (e: any) {
      if (/rate-limited/.test(e.message)) { console.warn(`! ${e.message}`); break; }
      console.warn(`! ${repo.full_name}: ${e.message.slice(0, 80)}`);
    }
  }

  if (!found.length) {
    console.log(`\nno beginner-tagged issues right now in those repos.`);
    console.log(`alternatives:`);
    console.log(`  1. find a bug yourself and PR a fix`);
    console.log(`  2. write a technical blog post analyzing one of their repos`);
    console.log(`  3. check repos directly: https://github.com/${org.login}`);
    return;
  }

  // Sort: prefer recently-updated issues with fewer comments (less competition).
  found.sort((a, b) =>
    new Date(b.issue.updated_at).getTime() - new Date(a.issue.updated_at).getTime()
    || a.issue.comments - b.issue.comments
  );

  console.log(`\n✅ ${found.length} opportunity(s) ranked by freshness + low competition:\n`);
  const lines: string[] = [`# OSS opportunities at ${companyName}`, ``,
    `> Ship a merged PR before applying. Mention it in the cover letter ("opened PR #X to your repo Y to fix Z"). Highest-signal move in 2026.`,
    ``];

  for (const { repo, issue } of found.slice(0, 20)) {
    const effort = effortGuess(issue);
    const labels = issue.labels.map((l) => l.name).join(', ');
    const line = `  [${effort}] ${repo.name} #${issue.number}: ${issue.title.slice(0, 70)}`;
    const link = `      ${issue.html_url}`;
    const meta = `      ${issue.comments} comments, updated ${issue.updated_at.slice(0, 10)}, labels: ${labels}`;
    console.log(line);
    console.log(link);
    console.log(meta);
    console.log('');

    lines.push(`### \`${repo.full_name}\` #${issue.number} - ${effort}`);
    lines.push(`**${issue.title}**`);
    lines.push(`- ${issue.html_url}`);
    lines.push(`- updated ${issue.updated_at.slice(0, 10)} · ${issue.comments} comments · labels: ${labels}`);
    if (issue.body) {
      lines.push(`- excerpt: ${issue.body.replace(/\s+/g, ' ').slice(0, 220)}...`);
    }
    lines.push('');
  }

  if (jobId) {
    const dir = applyFolder(jobId, '', '');
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    const path = join(dir, 'oss-opportunities.md');
    writeFileSync(path, lines.join('\n') + '\n');
    console.log(`✓ saved to ${path}`);
  }
}

function effortGuess(issue: GhIssue): string {
  const body = (issue.body ?? '').length;
  if (body < 200 || issue.title.match(/typo|docs|readme|comment/i)) return '1-2h';
  if (body < 800) return '2-6h';
  return '6h+';
}
