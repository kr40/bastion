export type GigabaseKind = "otb" | "online";

export interface GigabaseRelease {
  kind: GigabaseKind;
  title: string;
  version: string;
  size: string;
  description: string;
  pageUrl: string;
}

export const GIGABASE_DOWNLOAD_PAGE = "https://lumbrasgigabase.com/en/download-area-en/";

function stripTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#8211;|&ndash;/gi, "-")
    .replace(/&#8217;|&rsquo;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Parses Lumbra's Gigabase download area HTML and extracts the latest
 * PGN OTB Complete and PGN Online Complete releases.
 */
export function parseGigabaseHtml(html: string): { otb: GigabaseRelease | null; online: GigabaseRelease | null } {
  const articles = [...html.matchAll(/<article[^>]*class="[^"]*lgb-download__card[^"]*"[^>]*>([\s\S]*?)<\/article>/gi)];
  let otb: GigabaseRelease | null = null;
  let online: GigabaseRelease | null = null;

  for (const m of articles) {
    const body = m[1];
    const titleMatch = /class="[^"]*lgb-download__title[^"]*"[^>]*>([\s\S]*?)<\/h\d>/i.exec(body);
    const versionMatch = /class="[^"]*lgb-download__version[^"]*"[^>]*>([\s\S]*?)<\/p>/i.exec(body);
    const sizeMatch = /class="[^"]*lgb-download__size[^"]*"[^>]*>([\s\S]*?)<\/span>/i.exec(body);
    const descMatch = /class="[^"]*lgb-download__description[^"]*"[^>]*>([\s\S]*?)<\/p>/i.exec(body);

    const title = titleMatch ? stripTags(titleMatch[1]) : "";
    const versionRaw = versionMatch ? stripTags(versionMatch[1]) : "";
    const dateMatch = /\b(\d{4}-\d{2}-\d{2})\b/.exec(versionRaw);
    const version = dateMatch ? dateMatch[1] : versionRaw.replace(/^Version:\s*/i, "").trim();
    const size = sizeMatch ? stripTags(sizeMatch[1]) : "";
    const description = descMatch ? stripTags(descMatch[1]) : "";

    if (!title || !version) continue;

    if (!otb && /^OTB\s+Complete$/i.test(title)) {
      otb = { kind: "otb", title, version, size, description, pageUrl: GIGABASE_DOWNLOAD_PAGE };
    } else if (!online && /^Online\s+Complete$/i.test(title)) {
      online = { kind: "online", title, version, size, description, pageUrl: GIGABASE_DOWNLOAD_PAGE };
    }
  }

  return { otb, online };
}

/**
 * Compares two YYYY-MM-DD (or comparable) release version strings.
 * Returns true if `remote` is strictly newer than `installed`.
 */
export function isNewerGigabaseVersion(installed: string | null | undefined, remote: string | null | undefined): boolean {
  if (!remote) return false;
  if (!installed) return true;
  return remote.trim() > installed.trim();
}

/** Infers whether a file or database name/source belongs to Lumbra OTB or Online. */
export function inferGigabaseKind(text: string): GigabaseKind | null {
  const lower = text.toLowerCase();
  const isOnline = /\bonline\b|_online|online_|online-/.test(lower);
  const isOtb = /\botb\b|_otb|otb_|otb-/.test(lower);
  if (isOnline && !isOtb) return "online";
  if (isOtb && !isOnline) return "otb";
  return null;
}

/** Matches an existing Bastion reference database to OTB or Online Gigabase. */
export function matchGigabaseDbKind(name: string, sources: string[]): GigabaseKind | null {
  const combined = `${name} ${sources.join(" ")}`;
  if (!/lumbra|gigabase/i.test(combined)) return null;
  return inferGigabaseKind(combined);
}

/** Default clean database name for a Gigabase kind. */
export function defaultGigabaseDbName(kind: GigabaseKind): string {
  return kind === "otb" ? "Lumbra OTB" : "Lumbra Online";
}

/**
 * Normalizes a release date from a RefDatabase finishedAt timestamp (handles both
 * Unix seconds and milliseconds).
 */
export function dateFromTimestamp(ts: number | null | undefined): string | null {
  if (!ts || !Number.isFinite(ts) || ts <= 0) return null;
  const ms = ts > 1e12 ? ts : ts * 1000;
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}
