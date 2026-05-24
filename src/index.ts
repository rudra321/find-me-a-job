#!/usr/bin/env node
// CLI dispatcher.

import { assertEnv } from './config.js';
import { runInit } from './commands/init.js';
import { runScout } from './commands/scout.js';
import { runScoutHN } from './commands/scout-hn.js';
import { runScoutReddit } from './commands/scout-reddit.js';
import { runScoutRemote } from './commands/scout-remote.js';
import { runScoutYc } from './commands/scout-yc.js';
import { runDiscover } from './commands/discover.js';
import { runTriage } from './commands/triage.js';
import { runRescore } from './commands/score.js';
import { runCover } from './commands/cover.js';
import { runOutreach } from './commands/outreach.js';
import { runApply } from './commands/apply.js';
import { runStatus } from './commands/status.js';
import { runCleanup } from './commands/cleanup.js';
import { runQueue } from './commands/queue.js';
import { runBatchPrep } from './commands/batch-prep.js';
import { runDaily } from './commands/daily.js';
import { runShow } from './commands/show.js';
import { runFitCheck } from './commands/fit-check.js';
import { runFindPeople } from './commands/find-people.js';
import { runFindEmail } from './commands/find-email.js';
import { runEmail } from './commands/email.js';
import { runPeople, runStatusPerson } from './commands/people.js';
import { runApplySkip } from './commands/apply-skip.js';
import { runServer } from './commands/server.js';
import { runLint } from './commands/lint.js';
import { runFunding } from './commands/funding.js';
import { runLayoffs } from './commands/layoffs.js';
import { runNetworkImport } from './commands/network.js';
import { runWarm } from './commands/warm.js';
import { runOss } from './commands/oss.js';
import { runContext } from './commands/context.js';
import { runLoom } from './commands/loom.js';

const cmd = process.argv[2];
const args = process.argv.slice(3);

(async () => {
  assertEnv();
  switch (cmd) {
    case 'init':      await runInit(); break;
    case 'scout':     await runScout(); break;
    case 'scout-hn':  await runScoutHN(); break;
    case 'scout-reddit': await runScoutReddit(); break;
    case 'scout-remote': await runScoutRemote(); break;
    case 'scout-yc': await runScoutYc(); break;
    case 'discover':  await runDiscover(args.join(' ')); break;
    case 'triage':    await runTriage(); break;
    case 'score':     await runRescore(); break;
    case 'cover':     await runCover(args[0]); break;
    case 'outreach':  await runOutreach(args[0]); break;
    case 'apply':     await runApply(args[0]); break;
    case 'status':    await runStatus(args[0], args[1]); break;
    case 'cleanup':   await runCleanup(); break;
    case 'queue':     await runQueue(args[0]); break;
    case 'batch-prep': await runBatchPrep(args[0]); break;
    case 'daily':     await runDaily(args[0]); break;
    case 'show':      await runShow(args[0]); break;
    case 'fit-check': await runFitCheck(args[0]); break;
    case 'find-people': await runFindPeople(args[0]); break;
    case 'find-email': await runFindEmail(args[0]); break;
    case 'email':      await runEmail(args[0]); break;
    case 'people':     await runPeople(); break;
    case 'status-person': await runStatusPerson(args[0], args[1]); break;
    case 'apply-skip': await runApplySkip(); break;
    case 'server':     await runServer(); break;
    case 'lint':       await runLint(args[0]); break;
    case 'funding':    await runFunding(); break;
    case 'layoffs':    await runLayoffs(); break;
    case 'network':    if (args[0] === 'import') await runNetworkImport(args[1]); else { console.log('usage: scout network import <path/to/Connections.csv>'); process.exit(1); } break;
    case 'warm':       await runWarm(args[0]); break;
    case 'oss':        await runOss(args[0]); break;
    case 'context':    await runContext(args[0]); break;
    case 'loom':       await runLoom(args[0]); break;
    default:
      console.log(`scout - a daily job-search agent

USAGE
  scout <command> [args]

SETUP
  init                     ★ interactive wizard - scaffold scout.config.yaml + profile/ + db/

DAILY
  daily [N]                ★ run everything: scout + scout-hn + scout-reddit + scout-remote
                             + scout-yc + cleanup + fit-check + batch-prep N + queue
  server                   ★ launch local server at http://localhost:3737 - click jobs to open + mark

DISCOVERY
  scout                    poll every company in db/companies.tsv via ATS APIs (Greenhouse/Lever/Ashby)
  scout-hn                 pull current HN "Who is hiring?" thread
  scout-reddit             pull r/forhire, r/remotejs, etc. + monthly threads
  scout-remote             pull WeWorkRemotely + Remote OK RSS + Himalayas API
  scout-yc                 pull every current YC startup opening
  funding                  pull TechCrunch funding RSS - badges fresh-capital companies in queue
  layoffs                  pull TechCrunch layoffs RSS - flags affected companies for 90d
  discover <query>         search-based discovery of new companies (requires TAVILY_API_KEY)

REVIEW
  queue [N]                ★ write apply/QUEUE.html - clickable, grouped by source
  fit-check [N]            ★ LLM filter: top N inbox → yes/stretch/no per job
  triage                   show inbox sorted by score (no fit filter)
  show <job-id>            view a job + its cover/outreach in terminal
  cleanup                  drop obvious-noise entries from jobs.tsv
  score                    re-score all inbox jobs against current profile

DRAFT
  cover <job-id>           generate cover letter → apply/<id>/cover.md (uses context.md if present)
  outreach <job-id>        generate cold message → apply/<id>/outreach.md
  batch-prep [N]           generate cover + outreach for top N inbox jobs (default 15)
  loom <job-id>            draft a 60-90s Loom video script → apply/<id>/loom-script.md
  context <job-id>         build company-context pack (blog, releases, funding) → apply/<id>/context.md
  lint <file>              scan a draft for AI-tells that recruiters silently reject

WARM PATH (referrals beat cold apply 10x)
  network import <csv>     load LinkedIn Connections export → db/network.tsv
  warm <company|job-id>    surface direct + ex-coworker paths to the target
  oss <company|job-id>     find beginner-friendly open issues in their GitHub repos

ACT
  apply <job-id>           open URL + copy cover to clipboard + prompt status
  status <job-id> <stat>   change status: new|inbox|skip|todo|sent|reply|screen|onsite|offer|close
  apply-skip               re-apply skip_companies from config (sets fit=no for matches)

COLD MAIL
  find-people <job-id>     discover 2-5 humans at company via LLM search
  find-email <person-id>   generate email pattern guesses + MX-validate domain
  email <person-id>        LLM-draft email (subject+body+signature), copy to clipboard
  people                   list all people in pipeline grouped by status
  status-person <id> <s>   change person status: found|drafted|sent|reply|screen|nurturing|closed

DOCS
  https://github.com/rudra321/find-me-a-job
`);
      process.exit(cmd ? 1 : 0);
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
