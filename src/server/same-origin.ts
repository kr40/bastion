import "server-only";
import type { NextRequest } from "next/server";

/**
 * True when a request came from a page on another site (or another port on
 * this machine). Requests that change engine programs or run them must come
 * from Bastion itself, so another web page open in the browser can't make the
 * app run a program on this computer.
 */
export function fromAnotherSite(request: NextRequest): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return true;
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    const originHost = new URL(origin).host;
    const host = request.headers.get("host");
    const forwarded = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
    return originHost !== host && (!forwarded || originHost !== forwarded);
  } catch {
    return true;
  }
}
