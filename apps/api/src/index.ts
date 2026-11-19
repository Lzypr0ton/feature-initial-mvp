import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scan } from '@gigw/scanner';
import { htmlReport } from '@gigw/reports';
import type { ScanResult } from '@gigw/shared';

const app = express(), store = new Map<string, ScanResult>();
const directory = path.dirname(fileURLToPath(import.meta.url));
const webDist = path.resolve(directory, '../../web/dist');
app.use(cors()); app.use(express.json({ limit: '10kb' }));
app.get('/api/health', (_, res) => res.json({ status: 'ok' }));
app.post('/api/scans', async (req, res) => { const url = req.body && typeof req.body.url === 'string' ? req.body.url : ''; let validUrl: URL | undefined; try { validUrl = new URL(url); } catch { validUrl = undefined; } if (!validUrl || url.length > 2048 || !['http:', 'https:'].includes(validUrl.protocol)) return res.status(400).json({ error: 'Provide a valid HTTP or HTTPS URL.' }); const queued: ScanResult = { id: crypto.randomUUID(), status: 'queued', url, createdAt: new Date().toISOString(), limitations: [] }; store.set(queued.id, queued); void scan(url).then(result => store.set(queued.id, { ...result, id: queued.id })); res.status(202).json(queued); });
app.get('/api/scans/:id', (req, res) => { const scanResult = store.get(req.params.id); return scanResult ? res.json(scanResult) : res.status(404).json({ error: 'Scan not found.' }); });
app.get('/api/scans/:id/report', (req, res) => { const scanResult = store.get(req.params.id); if (!scanResult) return res.status(404).json({ error: 'Scan not found.' }); if (scanResult.status !== 'complete') return res.status(409).json({ error: 'Scan is not complete.' }); res.type('html').send(htmlReport(scanResult)); });
app.use(express.static(webDist));
app.use((req, res, next) => req.method === 'GET' && !req.path.startsWith('/api/') ? res.sendFile(path.join(webDist, 'index.html')) : next());
app.listen(Number(process.env.PORT || 3001), () => console.log('API listening'));
