import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { log } from './util.ts'

const dbPath = resolve(process.env.SNOW_DB ?? 'data/snow.db')
mkdirSync(dirname(dbPath), { recursive: true })

const db = new DatabaseSync(dbPath)
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS kv (
    key TEXT PRIMARY KEY,
    body TEXT NOT NULL,
    fetched_at INTEGER NOT NULL
  );
  DROP TABLE IF EXISTS trip_samples;
`)
// Keys from features that no longer exist; safe to run on every boot.
db.exec(`DELETE FROM kv WHERE key IN ('udot:travel','udot:avy','udot:vms','acis')`)

type Row = { body: string; fetched_at: number }

function getRow(key: string): Row | undefined {
  return db.prepare('SELECT body, fetched_at FROM kv WHERE key = ?').get(key) as Row | undefined
}

function putRow(key: string, body: string) {
  db.prepare(
    'INSERT INTO kv (key, body, fetched_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET body = excluded.body, fetched_at = excluded.fetched_at',
  ).run(key, body, Date.now())
}

export type Cached<T> = { value: T; fetchedAt: number; stale: boolean; ageMs: number }

const inflight = new Map<string, Promise<Cached<unknown>>>()

async function refresh<T>(key: string, fn: () => Promise<T>): Promise<Cached<T>> {
  const existing = inflight.get(key)
  if (existing) return existing as Promise<Cached<T>>

  const p = (async () => {
    const started = Date.now()
    try {
      const value = await fn()
      putRow(key, JSON.stringify(value))
      log(`refresh ${key} ok in ${Date.now() - started}ms`)
      return { value, fetchedAt: Date.now(), stale: false, ageMs: 0 }
    } catch (err) {
      const row = getRow(key)
      log(`refresh ${key} FAILED: ${(err as Error).message}`)
      if (row) {
        return {
          value: JSON.parse(row.body) as T,
          fetchedAt: row.fetched_at,
          stale: true,
          ageMs: Date.now() - row.fetched_at,
        }
      }
      throw err
    } finally {
      inflight.delete(key)
    }
  })()

  inflight.set(key, p as Promise<Cached<unknown>>)
  return p
}

/**
 * Stale-while-revalidate cache backed by SQLite so a restart never stampedes upstream.
 * Returns persisted data immediately while a refresh runs in the background.
 */
export async function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<Cached<T>> {
  const row = getRow(key)
  const fresh = row !== undefined && Date.now() - row.fetched_at < ttlMs

  if (row && !fresh) void refresh(key, fn) // background revalidate
  if (row && fresh) {
    return { value: JSON.parse(row.body) as T, fetchedAt: row.fetched_at, stale: false, ageMs: Date.now() - row.fetched_at }
  }
  if (row && !fresh && !inflight.has(key)) {
    // background refresh started above; serve stale now
    return { value: JSON.parse(row.body) as T, fetchedAt: row.fetched_at, stale: true, ageMs: Date.now() - row.fetched_at }
  }
  return refresh(key, fn)
}

export function cacheAge(key: string): number | null {
  const row = getRow(key)
  return row ? Date.now() - row.fetched_at : null
}

export function dbFile() {
  return dbPath
}
