/**
 * Storage layer - save/load JSON, CSV, SQLite with deduplication and incremental updates
 */
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import Database from 'better-sqlite3';
import { createObjectCsvWriter } from 'csv-writer';
import { loadTheme } from './config.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dbCache = new Map();

export async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true });
}

export function generateFilename(prefix, ext, timestamp = new Date()) {
  const ts = timestamp.toISOString().replace(/[:.]/g, '-').slice(0, 19);
  return `${prefix}_${ts}.${ext}`;
}

export async function saveJSON(data, filepath, pretty = true) {
  await ensureDir(path.dirname(filepath));
  const content = pretty ? JSON.stringify(data, null, 2) : JSON.stringify(data);
  await fs.writeFile(filepath, content, 'utf-8');
  return filepath;
}

export async function loadJSON(filepath) {
  const content = await fs.readFile(filepath, 'utf-8');
  return JSON.parse(content);
}

export async function saveCSV(data, filepath, header = true) {
  await ensureDir(path.dirname(filepath));
  if (!data.length) {
    await fs.writeFile(filepath, '', 'utf-8');
    return filepath;
  }
  const keys = Object.keys(data[0]);
  const csvWriter = createObjectCsvWriter({
    path: filepath,
    header: keys.map(k => ({ id: k, title: k })),
    alwaysQuote: false,
  });
  await csvWriter.writeRecords(data);
  return filepath;
}

export async function loadCSV(filepath) {
  const content = await fs.readFile(filepath, 'utf-8');
  const lines = content.trim().split('\n');
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map(h => h.replace(/^"|"$/g, '').trim());
  return lines.slice(1).map(line => {
    const values = line.split(',').map(v => v.replace(/^"|"$/g, '').trim());
    return Object.fromEntries(headers.map((h, i) => [h, values[i]]));
  });
}

export function getDB(dbPath) {
  if (!dbCache.has(dbPath)) {
    const db = new Database(dbPath);
    db.pragma('journal_mode = WAL');
    dbCache.set(dbPath, db);
  }
  return dbCache.get(dbPath);
}

export function closeDB(dbPath) {
  const db = dbCache.get(dbPath);
  if (db) {
    db.close();
    dbCache.delete(dbPath);
  }
}

export function initTable(db, tableName, schema) {
  const columns = Object.entries(schema).map(([name, type]) => `${name} ${type}`).join(', ');
  db.exec(`CREATE TABLE IF NOT EXISTS ${tableName} (${columns})`);
}

export function upsertData(db, tableName, data, uniqueKey = 'id') {
  if (!data.length) return 0;
  const keys = Object.keys(data[0]);
  const placeholders = keys.map(() => '?').join(', ');
  const updates = keys.filter(k => k !== uniqueKey).map(k => `${k} = excluded.${k}`).join(', ');
  const stmt = db.prepare(
    `INSERT INTO ${tableName} (${keys.join(', ')}) VALUES (${placeholders})
     ON CONFLICT(${uniqueKey}) DO UPDATE SET ${updates}`
  );
  const serialize = (v) => {
    if (v === null || v === undefined) return null;
    if (typeof v === 'object') return JSON.stringify(v);
    if (typeof v === 'boolean') return v ? 1 : 0;
    return v;
  };
  const transaction = db.transaction((items) => {
    for (const item of items) {
      stmt.run(...keys.map(k => serialize(item[k])));
    }
  });
  transaction(data);
  return data.length;
}

export function queryDB(db, sql, params = []) {
  return db.prepare(sql).all(...params);
}

export async function saveOutput(output, options = {}) {
  const theme = await loadTheme();
  const storage = theme.storage || {};
  const baseDir = options.outputDir || theme.global?.outputDir || 'output';
  const prefix = options.prefix || `${output.platform}_${output.action}`;
  const timestamp = new Date(output.timestamp);
  const results = {};

  const fmt = options.format || 'json';

  // JSON
  if (fmt === 'json' || fmt === 'all') {
    const jsonPath = path.join(baseDir, generateFilename(prefix, 'json', timestamp));
    await saveJSON(output, jsonPath, storage.json?.pretty !== false);
    results.json = jsonPath;
  }

  // CSV
  if (fmt === 'csv' || fmt === 'all') {
    const csvPath = path.join(baseDir, generateFilename(prefix, 'csv', timestamp));
    await saveCSV(output.data, csvPath, storage.csv?.header !== false);
    results.csv = csvPath;
  }

  // SQLite
  if (fmt === 'sqlite' || fmt === 'all') {
    const dbPath = path.join(baseDir, storage.sqlite?.filename || 'scraping.db');
    await ensureDir(path.dirname(dbPath));
    const db = getDB(dbPath);
    const tableName = `${storage.sqlite?.tablePrefix || 'scrape_'}${output.platform}_${output.action}`;
    const schema = inferSchema(output.data[0]);
    initTable(db, tableName, schema);
    upsertData(db, tableName, output.data);
    results.sqlite = { path: dbPath, table: tableName };
  }

  return results;
}

function inferSchema(sample) {
  if (!sample) return { id: 'TEXT PRIMARY KEY', data: 'TEXT' };
  const schema = { id: 'TEXT PRIMARY KEY' };
  for (const [key, value] of Object.entries(sample)) {
    if (key === 'id') continue;
    if (typeof value === 'number') {
      schema[key] = Number.isInteger(value) ? 'INTEGER' : 'REAL';
    } else if (typeof value === 'boolean') {
      schema[key] = 'INTEGER';
    } else if (value instanceof Date || (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value))) {
      schema[key] = 'TEXT';
    } else if (Array.isArray(value) || (typeof value === 'object' && value !== null)) {
      schema[key] = 'TEXT'; // JSON string
    } else {
      schema[key] = 'TEXT';
    }
  }
  return schema;
}

export async function loadLatestOutput(pattern, dir = 'output') {
  const files = await fs.readdir(dir);
  const matched = files
    .filter(f => f.startsWith(pattern) && f.endsWith('.json'))
    .sort()
    .reverse();
  if (!matched.length) return null;
  return loadJSON(path.join(dir, matched[0]));
}

export function deduplicate(items, key = 'id') {
  const seen = new Set();
  return items.filter(item => {
    const k = item[key];
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export function incrementalMerge(existing, incoming, key = 'id', updatedField = 'updatedAt') {
  const map = new Map(existing.map(e => [e[key], e]));
  for (const item of incoming) {
    const existing = map.get(item[key]);
    if (!existing || (item[updatedField] && new Date(item[updatedField]) > new Date(existing[updatedField]))) {
      map.set(item[key], item);
    }
  }
  return Array.from(map.values());
}