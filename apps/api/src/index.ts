import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scan } from '@gigw/scanner';
import { htmlReport } from '@gigw/reports';
import type { ScanResult } from '@gigw/shared';
import { summarizeFindings } from './ai.js';
import { getScan, listScans, saveScan, updateScan } from './store.js';

type StoredChecklist = Record<string, { checked: boolean; note: string }>;

const app = express();
const directory = path.dirname(fileURLToPath(import.meta.url));
const webDist = path.resolve(directory, '../../web/dist');
const summaryRequests = new Map<string, { count: number; resetAt: number }>();
app.use(cors());
app.use(express.json({ limit: '20kb' }));

app.get('/api/health', (_, res) => res.json({ status: 'ok' }));

app.get('/api/scans', async (req, res, next) => {
  try {
    const requestedLimit = Number(req.query.limit) || 50;
    const scans = await listScans(Math.max(1, Math.min(100, requestedLimit)));
    res.json(scans.map(({ id, url, status, createdAt, completedAt, summary, ruleResults, aiSummary }) => ({
      id, url, status, createdAt, completedAt, summary, findingCount: ruleResults?.length ?? 0, aiSummary,
    })));
  } catch (error) { next(error); }
});

app.post('/api/scans', async (req, res, next) => {
  const url = req.body && typeof req.body.url === 'string' ? req.body.url : '';
  let parsed: URL | undefined;
  try { parsed = new URL(url); } catch { parsed = undefined; }
  if (!parsed || url.length > 2048 || !['http:', 'https:'].includes(parsed.protocol)) return res.status(400).json({ error: 'Provide a valid HTTP or HTTPS URL.' });

  const queued: ScanResult = { id: crypto.randomUUID(), status: 'queued', url, createdAt: new Date().toISOString(), limitations: [] };
  try {
    await saveScan(queued);
    res.status(202).json(queued);
    void scan(url).then(async result => {
      const compactResult = { ...result };
      delete compactResult.axe;
      await saveScan({ ...compactResult, id: queued.id });
    }).catch(async error => {
      await saveScan({ ...queued, status: 'error', completedAt: new Date().toISOString(), error: error instanceof Error ? error.message : 'Scan failed.', limitations: ['The scan could not be completed.'] });
    });
  } catch (error) { next(error); }
});

app.get('/api/scans/:id', async (req, res, next) => {
  try {
    const scanResult = await getScan(req.params.id);
    return scanResult ? res.json(scanResult) : res.status(404).json({ error: 'Scan not found.' });
  } catch (error) { next(error); }
});

app.patch('/api/scans/:id/checklist', async (req, res, next) => {
  const checklist = req.body?.checklist;
  if (!checklist || typeof checklist !== 'object' || Array.isArray(checklist) || Object.keys(checklist).length > 40) return res.status(400).json({ error: 'Provide a valid checklist object.' });
  const valid = Object.values(checklist as Record<string, unknown>).every(item => {
    if (!item || typeof item !== 'object') return false;
    const entry = item as Record<string, unknown>;
    return typeof entry.checked === 'boolean' && typeof entry.note === 'string' && entry.note.length <= 2000;
  });
  if (!valid) return res.status(400).json({ error: 'Checklist items need a checked value and a note under 2,000 characters.' });
  try {
    const saved = await updateScan(req.params.id, scan => ({ ...scan, checklist: checklist as StoredChecklist }));
    return saved ? res.json({ checklist: saved.checklist }) : res.status(404).json({ error: 'Scan not found.' });
  } catch (error) { next(error); }
});

app.post('/api/scans/:id/summary', async (req, res) => {
  try {
    const existing = await getScan(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Scan not found.' });
    if (existing.status !== 'complete' || !existing.ruleResults) return res.status(409).json({ error: 'AI summaries are available after a scan completes.' });
    if (existing.aiSummary && req.body?.refresh !== true) return res.json({ aiSummary: existing.aiSummary });
    const now = Date.now();
    const clientAddress = req.ip ?? req.socket.remoteAddress ?? 'unknown';
    const quota = summaryRequests.get(clientAddress);
    if (quota && quota.resetAt > now && quota.count >= 5) return res.status(429).json({ error: 'AI summary limit reached for this address. Try again in an hour.' });
    if (!quota || quota.resetAt <= now) summaryRequests.set(clientAddress, { count: 1, resetAt: now + 60 * 60 * 1000 });
    else summaryRequests.set(clientAddress, { ...quota, count: quota.count + 1 });
    const aiSummary = await summarizeFindings(existing.url, existing.ruleResults);
    const saved = await updateScan(existing.id, scanResult => ({ ...scanResult, aiSummary }));
    return res.json({ aiSummary: saved?.aiSummary });
  } catch (error) {
    const status = typeof error === 'object' && error && 'status' in error ? Number(error.status) : 502;
    return res.status(status >= 400 && status < 600 ? status : 502).json({ error: error instanceof Error ? error.message : 'Unable to create the AI summary.' });
  }
});

app.get('/api/scans/:id/report', async (req, res, next) => {
  try {
    const scanResult = await getScan(req.params.id);
    if (!scanResult) return res.status(404).json({ error: 'Scan not found.' });
    if (scanResult.status !== 'complete') return res.status(409).json({ error: 'Scan is not complete.' });
    res.type('html').send(htmlReport(scanResult));
  } catch (error) { next(error); }
});

app.use(express.static(webDist));
app.use((req, res, next) => req.method === 'GET' && !req.path.startsWith('/api/') ? res.sendFile(path.join(webDist, 'index.html')) : next());
app.use((error: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (res.headersSent) return next(error);
  console.error('API request failed:', error);
  res.status(500).json({ error: 'The API could not complete the request.' });
});

app.listen(Number(process.env.PORT || 3001), () => console.log('API listening'));
