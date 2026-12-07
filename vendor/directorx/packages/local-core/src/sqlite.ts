import { DatabaseSync, type StatementSync } from "node:sqlite";

/**
 * The SQLite driver, behind the four calls the core uses. It is node:sqlite (built into Node 22.13+ and
 * Electron 44's Node 24), so the same build runs in the Electron utility process, the dx CLI and the
 * tests with no native-module ABI rebuilds. The architecture selected better-sqlite3 (Reel 07.11); its
 * API has the same synchronous shape, so switching is this one file (MVP decision, mvp/ 05).
 */
export class Db {
  readonly raw: DatabaseSync;
  private readonly cache = new Map<string, StatementSync>();
  private depth = 0;

  constructor(path: string) {
    this.raw = new DatabaseSync(path);
    this.raw.exec("PRAGMA foreign_keys = ON");
    if (path !== ":memory:") this.raw.exec("PRAGMA journal_mode = WAL");
    // FULL in WAL mode: an acknowledged event survives a crash (target: 0 lost events, Reel 07.12).
    this.raw.exec("PRAGMA synchronous = FULL");
    this.raw.exec("PRAGMA busy_timeout = 5000");
  }

  private stmt(sql: string): StatementSync {
    let s = this.cache.get(sql);
    if (!s) {
      s = this.raw.prepare(sql);
      this.cache.set(sql, s);
    }
    return s;
  }

  run(sql: string, ...params: SqlValue[]): { changes: number; lastInsertRowid: number } {
    const r = this.stmt(sql).run(...params);
    return { changes: Number(r.changes), lastInsertRowid: Number(r.lastInsertRowid) };
  }

  get<T = Record<string, unknown>>(sql: string, ...params: SqlValue[]): T | undefined {
    return this.stmt(sql).get(...params) as T | undefined;
  }

  all<T = Record<string, unknown>>(sql: string, ...params: SqlValue[]): T[] {
    return this.stmt(sql).all(...params) as T[];
  }

  exec(sql: string): void {
    this.raw.exec(sql);
  }

  /** BEGIN IMMEDIATE … COMMIT: one writer, all or nothing. Nested calls join the outer transaction. */
  tx<T>(fn: () => T): T {
    if (this.depth > 0) {
      this.depth++;
      try {
        return fn();
      } finally {
        this.depth--;
      }
    }
    this.raw.exec("BEGIN IMMEDIATE");
    this.depth = 1;
    try {
      const out = fn();
      this.raw.exec("COMMIT");
      return out;
    } catch (err) {
      try {
        this.raw.exec("ROLLBACK");
      } catch {
        /* already rolled back */
      }
      throw err;
    } finally {
      this.depth = 0;
    }
  }

  close(): void {
    this.cache.clear();
    this.raw.close();
  }
}

export type SqlValue = string | number | bigint | null | Uint8Array;
