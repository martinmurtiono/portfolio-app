import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

/**
 * The chat's SQLite database (node:sqlite, built into Node). Only who asked how much: the documents and their
 * index live in rag-chatbot.
 *
 *   usage   questions asked per subject (browser, IP hash, LinkedIn account, the whole site) per day
 *   meta    settings that must survive restarts: a generated secret
 */
export class ChatStore {
  readonly db: DatabaseSync

  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
    this.db = new DatabaseSync(path)
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS usage (subject TEXT NOT NULL, day TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY (subject, day));
      -- Left over from when the backend held the documents itself (now in rag-chatbot).
      DROP TABLE IF EXISTS chunks_fts;
      DROP TABLE IF EXISTS chunks;
      DROP TABLE IF EXISTS documents;
      DELETE FROM meta WHERE key = 'embed_model';
    `)
  }

  close() {
    this.db.close()
  }

  getMeta(key: string): string | undefined {
    const row = this.db.prepare('SELECT value FROM meta WHERE key = ?').get(key) as { value: string } | undefined
    return row?.value
  }

  setMeta(key: string, value: string) {
    this.db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value)
  }

  transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN')
    try {
      const result = fn()
      this.db.exec('COMMIT')
      return result
    } catch (err) {
      this.db.exec('ROLLBACK')
      throw err
    }
  }

  usageCount(subject: string, day: string): number {
    const row = this.db.prepare('SELECT count FROM usage WHERE subject = ? AND day = ?').get(subject, day) as { count: number } | undefined
    return row?.count ?? 0
  }

  addUsage(subject: string, day: string, delta: number) {
    this.db
      .prepare(
        'INSERT INTO usage (subject, day, count) VALUES (?, ?, max(?, 0)) ON CONFLICT(subject, day) DO UPDATE SET count = max(count + ?, 0)',
      )
      .run(subject, day, delta, delta)
  }

  /** Forget counts from before `day` (they no longer limit anyone). */
  pruneUsage(day: string) {
    this.db.prepare('DELETE FROM usage WHERE day < ?').run(day)
  }
}
