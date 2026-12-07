import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ScanResult } from '@gigw/shared';

export type StoredScan = ScanResult & {
  aiSummary?: { text: string; generatedAt: string; model: string };
  checklist?: Record<string, { checked: boolean; note: string }>;
};

const repositoryDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const dataDirectory = path.resolve(repositoryDirectory, process.env.DATA_DIR || 'data');
const dataFile = path.join(dataDirectory, 'scans.json');
let cache: StoredScan[] | undefined;
let pendingWrite = Promise.resolve();

async function load(): Promise<StoredScan[]> {
  if (cache) return cache;
  await mkdir(dataDirectory, { recursive: true });
  try {
    const parsed: unknown = JSON.parse(await readFile(dataFile, 'utf8'));
    cache = Array.isArray(parsed) ? parsed as StoredScan[] : [];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    cache = [];
  }
  return cache;
}

async function mutate(change: (scans: StoredScan[]) => StoredScan[]) {
  const operation = pendingWrite.then(async () => {
    const scans = [...await load()];
    const updated = change(scans);
    await mkdir(dataDirectory, { recursive: true });
    const temporaryFile = `${dataFile}.${process.pid}.tmp`;
    await writeFile(temporaryFile, JSON.stringify(updated), 'utf8');
    await rename(temporaryFile, dataFile);
    cache = updated;
  });
  pendingWrite = operation.catch(() => undefined);
  await operation;
}

export async function saveScan(scan: StoredScan) {
  await mutate(scans => {
    const index = scans.findIndex(item => item.id === scan.id);
    if (index >= 0) scans[index] = scan;
    else scans.push(scan);
    return scans;
  });
}

export async function getScan(id: string) {
  return (await load()).find(scan => scan.id === id);
}

export async function listScans(limit = 50) {
  return (await load()).slice().sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')).slice(0, limit);
}

export async function updateScan(id: string, update: (scan: StoredScan) => StoredScan) {
  let updated: StoredScan | undefined;
  await mutate(scans => {
    const index = scans.findIndex(item => item.id === id);
    if (index < 0) return scans;
    updated = update(scans[index]);
    scans[index] = updated;
    return scans;
  });
  return updated;
}
