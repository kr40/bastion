import "server-only";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "./schema";

function defaultDatabaseUrl(): string {
  const dir = path.resolve(process.env.BASTION_DATA_DIR ?? process.env.OUTPOST_DATA_DIR ?? path.join(process.cwd(), "data"));
  const primary = path.join(dir, "bastion.db");
  const legacy = path.join(dir, "outpost.db");
  // Keep using an existing legacy database automatically so upgrades never lose data.
  const chosen = !existsSync(primary) && existsSync(legacy) ? legacy : primary;
  return `file:${chosen.replace(/\\/g, "/")}`;
}

/** Local SQLite file by default; point DATABASE_URL or BASTION_DATA_DIR elsewhere without code changes. */
export const DATABASE_URL = process.env.DATABASE_URL ?? defaultDatabaseUrl();

function create() {
  if (DATABASE_URL.startsWith("file:")) {
    const filePath = DATABASE_URL.slice("file:".length);
    mkdirSync(path.dirname(filePath), { recursive: true });
  }
  const client = createClient({ url: DATABASE_URL, authToken: process.env.DATABASE_AUTH_TOKEN });
  // WAL lets readers run concurrently with the background analysis queue, busy_timeout avoids transient locks,
  // and a 64 MB page cache + in-memory temp tables keep queries over large local DBs fast.
  if (DATABASE_URL.startsWith("file:")) {
    // Run PRAGMAs sequentially with busy_timeout first so WAL never races startup queries.
    void (async () => {
      for (const sql of [
        "PRAGMA busy_timeout = 15000",
        "PRAGMA journal_mode = WAL",
        "PRAGMA synchronous = NORMAL",
        "PRAGMA cache_size = -64000",
        "PRAGMA temp_store = MEMORY",
      ]) {
        try {
          await client.execute(sql);
        } catch {
          // Best-effort tuning on local SQLite files.
        }
      }
    })();
  }
  return drizzle(client, { schema });
}

// Reuse one client across hot reloads in development.
const g = globalThis as unknown as { __outpostDb?: ReturnType<typeof create> };
export const db = g.__outpostDb ?? create();
if (process.env.NODE_ENV !== "production") g.__outpostDb = db;
