/**
 * Pure version parsing and comparison helpers for Bastion's service update checker.
 */

/** Parses a Stockfish release tag or UCI `id name` (e.g. "sf_19", "Stockfish 17.1") into numeric parts. */
export function parseStockfishVersion(raw: string | null | undefined): number[] | null {
  if (!raw) return null;
  const tag = /\bsf[_-]?(\d+(?:\.\d+)*)\b/i.exec(raw);
  if (tag) return tag[1].split(".").map(Number);
  const name = /\bstockfish\s+(\d+(?:\.\d+)*)\b/i.exec(raw);
  if (name) return name[1].split(".").map(Number);
  return null;
}

/** Compares two numeric version tuples (e.g. [17, 1] vs [19] -> -1). */
export function compareVersionTuples(a: number[], b: number[]): number {
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (av < bv) return -1;
    if (av > bv) return 1;
  }
  return 0;
}

/** Formats a numeric version tuple (e.g. [19] -> "19", [17, 1] -> "17.1"). */
export function formatVersionTuple(v: number[]): string {
  return v.join(".");
}

/** Extracts "owner/repo" from a GitHub HTTPS or SSH remote URL. */
export function parseGithubRepo(remoteUrl: string | null | undefined): string | null {
  if (!remoteUrl) return null;
  const trimmed = remoteUrl.trim();
  const https = /^https?:\/\/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?)(?:\.git)?\/?$/i.exec(trimmed);
  if (https) return https[1];
  const ssh = /^git@github\.com:([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?)(?:\.git)?$/i.exec(trimmed);
  if (ssh) return ssh[1];
  return null;
}

/** Picks the matching official Stockfish universal release asset for the given OS & CPU arch. */
export function pickStockfishAsset(
  assets: { name: string; browser_download_url: string; size?: number }[],
  platform: string,
  arch: string,
): { name: string; url: string; size: number } | null {
  const byName = (re: RegExp) => assets.find((a) => re.test(a.name));
  let hit: (typeof assets)[number] | undefined;

  if (platform === "linux") {
    if (arch === "x64") hit = byName(/linux-x86-64-universal\.(tar\.gz|tar)$/i) ?? byName(/linux-x86-64-avx2\.(tar\.gz|tar)$/i) ?? byName(/linux-x86-64\.(tar\.gz|tar)$/i);
    else if (arch === "arm64") hit = byName(/linux-arm64-universal\.(tar\.gz|tar)$/i) ?? byName(/linux-arm64.*\.(tar\.gz|tar)$/i);
  } else if (platform === "darwin") {
    hit = byName(/macos-universal\.(tar\.gz|tar)$/i) ?? (arch === "arm64" ? byName(/macos-m1-apple-silicon\.(tar\.gz|tar)$/i) : byName(/macos-x86-64.*\.(tar\.gz|tar)$/i));
  } else if (platform === "win32") {
    if (arch === "x64") hit = byName(/windows-x86-64-universal\.zip$/i) ?? byName(/windows-x86-64-avx2\.zip$/i) ?? byName(/windows-x86-64\.zip$/i);
    else if (arch === "arm64") hit = byName(/windows-arm64-universal\.zip$/i);
  }

  return hit ? { name: hit.name, url: hit.browser_download_url, size: hit.size ?? 0 } : null;
}
