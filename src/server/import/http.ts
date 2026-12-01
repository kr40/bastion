import "server-only";
import { ImportError } from "./types";

/**
 * Identifies the app to Lichess and Chess.com, which ask API clients for a
 * User-Agent. Deliberately generic: no personal details.
 */
const USER_AGENT = "Bastion/1.0 (+https://github.com/kr40/bastion)";

/**
 * GET with one polite retry: on 429 the sites ask clients to wait a full
 * minute (PLAN.md 5.1/5.2). Requests are made one at a time by callers.
 */
export async function politeFetch(url: string, accept: string, site: string): Promise<Response> {
  for (let attempt = 0; attempt < 2; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, { headers: { Accept: accept, "User-Agent": USER_AGENT }, cache: "no-store" });
    } catch {
      throw new ImportError(`Couldn't reach ${site}. Check your internet connection and try again.`, 502);
    }
    if (res.status === 429 && attempt === 0) {
      await new Promise((r) => setTimeout(r, 61_000));
      continue;
    }
    return res;
  }
  throw new ImportError(`${site} is asking us to slow down. Try again in a few minutes.`, 429);
}
