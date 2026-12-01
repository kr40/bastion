import "server-only";
import path from "node:path";

/** Root directory for local user data (DB, refdb, syzygy, courses, photos, fide.db). */
export function dataDir(): string {
  return path.resolve(/*turbopackIgnore: true*/ process.env.BASTION_DATA_DIR ?? process.env.OUTPOST_DATA_DIR ?? path.join(process.cwd(), "data"));
}

/** Resolves a path inside the Bastion data directory. */
export function dataPath(...parts: string[]): string {
  return path.join(dataDir(), ...parts);
}
