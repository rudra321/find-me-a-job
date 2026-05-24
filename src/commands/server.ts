// `server` - local HTTP on :3737. Serves QUEUE.html + accepts status/fit updates from the browser.
// User runs this once in a terminal tab; QUEUE.html buttons then talk to it directly.

import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { readJobs, writeJobs } from '../db.js';
import { config } from '../config.js';
import type { Job } from '../types.js';

const PORT = Number(process.env.PORT ?? 3737);

export async function runServer(): Promise<void> {
  const server = createServer(async (req, res) => {
    res.setHeader('access-control-allow-origin', '*');
    res.setHeader('access-control-allow-methods', 'GET, POST, OPTIONS');
    res.setHeader('access-control-allow-headers', 'content-type');

    if (req.method === 'OPTIONS') {
      res.writeHead(204); res.end(); return;
    }

    const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);

    try {
      // GET / → serve current QUEUE.html
      if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
        const path = join(config.applyDir, 'QUEUE.html');
        if (!existsSync(path)) {
          res.writeHead(404, { 'content-type': 'text/plain' });
          res.end('QUEUE.html not found. Run `scout queue` first.');
          return;
        }
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(readFileSync(path, 'utf8'));
        return;
      }

      // POST /status/:id/:status → update job status
      const statusMatch = url.pathname.match(/^\/status\/(j\d+)\/(\w+)$/);
      if (req.method === 'POST' && statusMatch) {
        const [, id, newStatus] = statusMatch;
        const valid = ['new', 'inbox', 'skip', 'todo', 'sent', 'reply', 'screen', 'onsite', 'offer', 'close'];
        if (!valid.includes(newStatus)) {
          res.writeHead(400, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: `invalid status. valid: ${valid.join(', ')}` }));
          return;
        }
        const jobs = readJobs();
        const job = jobs.find((j) => j.id === id);
        if (!job) {
          res.writeHead(404, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'job not found' }));
          return;
        }
        const today = new Date().toISOString().slice(0, 10);
        const updated = jobs.map((j) => j.id === id ? { ...j, status: newStatus as Job['status'], act: today } : j);
        writeJobs(updated);
        console.log(`[${new Date().toISOString().slice(11, 19)}] ${id}: ${job.status} → ${newStatus}  ${job.title.slice(0, 60)}`);
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: true, id, prev: job.status, new: newStatus }));
        return;
      }

      // POST /fit/:id/:fit → update fit (skip / no without LLM)
      const fitMatch = url.pathname.match(/^\/fit\/(j\d+)\/(\w+)$/);
      if (req.method === 'POST' && fitMatch) {
        const [, id, newFit] = fitMatch;
        const valid = ['', 'yes', 'stretch', 'no'];
        if (!valid.includes(newFit)) {
          res.writeHead(400, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'invalid fit value' }));
          return;
        }
        const jobs = readJobs();
        const job = jobs.find((j) => j.id === id);
        if (!job) { res.writeHead(404); res.end(JSON.stringify({ ok: false })); return; }
        const updated = jobs.map((j) => j.id === id ? { ...j, fit: newFit as any } : j);
        writeJobs(updated);
        console.log(`[${new Date().toISOString().slice(11, 19)}] ${id}: fit=${newFit}`);
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
        return;
      }

      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end(`unknown route: ${req.method} ${url.pathname}`);
    } catch (e: any) {
      console.error('server error:', e.message);
      res.writeHead(500, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: e.message }));
    }
  });

  server.listen(PORT, () => {
    console.log(`\n  ╔════════════════════════════════════════════════════════════════════╗`);
    console.log(`  ║   scout server running                                             ║`);
    console.log(`  ║                                                                    ║`);
    console.log(`  ║   📋 Queue (browser):    http://localhost:${PORT}                     ║`);
    console.log(`  ║   📁 Queue (file):       file://${config.applyDir}/QUEUE.html`);
    console.log(`  ║                                                                    ║`);
    console.log(`  ║   ✓ marks "sent" from the browser will write to db/jobs.tsv         ║`);
    console.log(`  ║   ✓ leave this terminal running. Ctrl+C to stop.                    ║`);
    console.log(`  ╚════════════════════════════════════════════════════════════════════╝\n`);
  });
}
