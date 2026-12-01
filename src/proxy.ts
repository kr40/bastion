import { type NextRequest, NextResponse } from "next/server";

/**
 * Bastion has no login: whoever can reach the port can use it. That is fine on your own computer or
 * tailnet, but it also means a page from another website, open in the same browser, could send the app
 * a request that changes your data (delete games, restore a backup, set a key). Browsers say where a
 * request comes from, so every request that changes something is refused unless it comes from Bastion's
 * own pages. Reading (GET) is left alone: browsers don't let another site read the answers.
 *
 * Requests with no browser headers at all (the app's own scripts, curl) are let through: they can only
 * come from a program already running on this computer or network.
 */
export function proxy(request: NextRequest) {
  if (request.method === "GET" || request.method === "HEAD" || request.method === "OPTIONS") return NextResponse.next();
  const site = request.headers.get("sec-fetch-site");
  let elsewhere = !!site && site !== "same-origin" && site !== "none";
  const origin = request.headers.get("origin");
  if (!elsewhere && origin) {
    try {
      const originHost = new URL(origin).host;
      const host = request.headers.get("host");
      const forwarded = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
      elsewhere = originHost !== host && (!forwarded || originHost !== forwarded);
    } catch {
      elsewhere = true;
    }
  }
  return elsewhere ? NextResponse.json({ error: "Not allowed from another site." }, { status: 403 }) : NextResponse.next();
}

export const config = { matcher: "/api/:path*" };
