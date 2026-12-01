// Applies migrations in ./drizzle to the database. Run: npm run db:migrate
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";

function resolveUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const dir = path.resolve(process.env.BASTION_DATA_DIR ?? process.env.OUTPOST_DATA_DIR ?? path.join(process.cwd(), "data"));
  const primary = path.join(dir, "bastion.db");
  const legacy = path.join(dir, "outpost.db");
  const chosen = !existsSync(primary) && existsSync(legacy) ? legacy : primary;
  return `file:${chosen.replace(/\\/g, "/")}`;
}

const url = resolveUrl();
if (url.startsWith("file:")) mkdirSync(path.dirname(url.slice("file:".length)), { recursive: true });

const client = createClient({ url, authToken: process.env.DATABASE_AUTH_TOKEN });
await migrate(drizzle(client), { migrationsFolder: "./drizzle" });
client.close();
console.log(`Migrations applied to ${url}`);
