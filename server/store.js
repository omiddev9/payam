import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDemoDB, createEmptyDB } from './seed.js';
import { jalaliFromISO } from '../shared/jalaali.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '..');
const configuredDataDir = (process.env.PAYAM_DATA_DIR || '').trim();
export const DATA_DIR = configuredDataDir ? path.resolve(ROOT, configuredDataDir) : path.join(ROOT, 'data');
export const BACKUP_DIR = path.join(DATA_DIR, 'backups');
export const DB_FILE = path.join(DATA_DIR, 'db.json');

const MAX_BACKUPS = 60;
const AUTO_BACKUP_INTERVAL = 30 * 60 * 1000;

let db = null;
let chain = Promise.resolve();
let lastAutoBackup = 0;

function normalizeDB(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('ساختار فایل داده معتبر نیست');
  }
  const base = createEmptyDB();
  const list = (value) => (Array.isArray(value) ? value : []);
  const out = {
    ...base,
    ...input,
    schemaVersion: 1,
    building: { ...base.building, ...(input.building || {}) },
    settings: { ...base.settings, ...(input.settings || {}) },
    units: list(input.units),
    invoices: list(input.invoices),
    payments: list(input.payments),
    expenses: list(input.expenses),
    transfers: list(input.transfers),
    categories: list(input.categories).length ? list(input.categories) : base.categories,
    accounts: list(input.accounts).length ? list(input.accounts) : base.accounts,
    activity: list(input.activity).slice(0, 80),
    createdAt: input.createdAt || base.createdAt,
    updatedAt: new Date().toISOString(),
  };
  return out;
}

async function writeFileAtomic(file, content) {
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  const handle = await fs.open(tmp, 'w');
  try {
    await handle.writeFile(content, 'utf8');
    await handle.sync();
  } finally {
    await handle.close();
  }
  await fs.rename(tmp, file);
}

function timestamp() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  const localISO = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const { jy, jm, jd } = jalaliFromISO(localISO);
  return `${jy}-${pad(jm)}-${pad(jd)}_${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
}

function safeBackupName(name) {
  const text = String(name || '');
  if (!/^[a-zA-Z0-9._-]+\.json$/.test(text)) {
    const error = new Error('نام فایل پشتیبان معتبر نیست');
    error.status = 400;
    throw error;
  }
  return text;
}

async function copyBackup(label = 'manual') {
  const name = `${timestamp()}-${label.replace(/[^a-zA-Z0-9_-]/g, '')}.json`;
  await fs.copyFile(DB_FILE, path.join(BACKUP_DIR, name));
  const entries = await listBackups();
  if (entries.length > MAX_BACKUPS) {
    const extra = entries.slice(MAX_BACKUPS);
    await Promise.all(extra.map((entry) => fs.rm(path.join(BACKUP_DIR, entry.name), { force: true })));
  }
  return name;
}

async function autoBackupIfDue() {
  if (Date.now() - lastAutoBackup < AUTO_BACKUP_INTERVAL) return;
  try {
    await fs.access(DB_FILE);
    await copyBackup('auto');
    lastAutoBackup = Date.now();
  } catch {
    lastAutoBackup = Date.now();
  }
}

export async function initStore() {
  await fs.mkdir(BACKUP_DIR, { recursive: true });
  try {
    const raw = await fs.readFile(DB_FILE, 'utf8');
    db = normalizeDB(JSON.parse(raw));
  } catch (error) {
    if (error.code === 'ENOENT') {
      db = createDemoDB();
      await writeFileAtomic(DB_FILE, JSON.stringify(db, null, 2));
      await copyBackup('first-run');
    } else if (error instanceof SyntaxError) {
      throw new Error('فایل داده (data/db.json) آسیب دیده است. یکی از نسخه‌های پشتیبان را در data/backups بازیابی کنید.');
    } else {
      throw error;
    }
  }
  return db;
}

export function getDB() {
  if (!db) throw new Error('داده‌ها بارگذاری نشده‌اند');
  return db;
}

export function mutate(mutator) {
  const exec = async () => {
    const draft = structuredClone(db);
    const result = await mutator(draft);
    draft.updatedAt = new Date().toISOString();
    await autoBackupIfDue();
    await writeFileAtomic(DB_FILE, JSON.stringify(draft, null, 2));
    db = draft;
    return result;
  };
  const next = chain.then(exec, exec);
  chain = next.catch(() => {});
  return next;
}

export async function replaceDB(nextDB) {
  const normalized = normalizeDB(nextDB);
  await mutate((draft) => {
    for (const key of Object.keys(draft)) delete draft[key];
    Object.assign(draft, normalized);
    return true;
  });
  return getDB();
}

export async function resetDB(mode = 'demo') {
  await createBackup('before-reset');
  const next = mode === 'empty' ? createEmptyDB() : createDemoDB();
  await replaceDB(next);
  return getDB();
}

export async function createBackup(label = 'manual') {
  await chain;
  return copyBackup(label);
}

export async function listBackups() {
  const entries = await fs.readdir(BACKUP_DIR, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    const stat = await fs.stat(path.join(BACKUP_DIR, entry.name));
    files.push({ name: entry.name, size: stat.size, createdAt: stat.mtime.toISOString() });
  }
  return files.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function readBackup(name) {
  const safe = safeBackupName(name);
  let raw;
  try {
    raw = await fs.readFile(path.join(BACKUP_DIR, safe), 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') {
      const notFound = new Error('نسخه پشتیبان پیدا نشد');
      notFound.status = 404;
      throw notFound;
    }
    throw error;
  }
  try {
    return normalizeDB(JSON.parse(raw));
  } catch {
    const error = new Error('فایل پشتیبان معتبر نیست');
    error.status = 400;
    throw error;
  }
}

export async function deleteBackup(name) {
  const safe = safeBackupName(name);
  await fs.rm(path.join(BACKUP_DIR, safe), { force: true });
}

export async function backupFile(name) {
  const safe = safeBackupName(name);
  const file = path.join(BACKUP_DIR, safe);
  try {
    await fs.access(file);
  } catch (error) {
    if (error.code === 'ENOENT') {
      const notFound = new Error('نسخه پشتیبان پیدا نشد');
      notFound.status = 404;
      throw notFound;
    }
    throw error;
  }
  return file;
}

export async function storageInfo() {
  let size = 0;
  let modifiedAt = null;
  try {
    const stat = await fs.stat(DB_FILE);
    size = stat.size;
    modifiedAt = stat.mtime.toISOString();
  } catch {
    size = 0;
  }
  const backups = await listBackups();
  return { size, modifiedAt, backupCount: backups.length };
}

export function importDBFromObject(input) {
  return normalizeDB(input);
}
