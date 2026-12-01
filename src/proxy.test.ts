import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy } from "./proxy";

const req = (method: string, headers: Record<string, string> = {}) => new NextRequest("http://localhost:3000/api/habits", { method, headers: { host: "localhost:3000", ...headers } });

describe("requests that change data must come from the app's own pages", () => {
  it("refuses a change sent from another site", () => {
    expect(proxy(req("POST", { origin: "https://elsewhere.example" })).status).toBe(403);
    expect(proxy(req("DELETE", { "sec-fetch-site": "cross-site" })).status).toBe(403);
    // Another port on this computer is another site too.
    expect(proxy(req("PUT", { origin: "http://localhost:8080" })).status).toBe(403);
  });
  it("lets the app's own pages, forwarded proxy hosts, and programs with no browser headers through", () => {
    expect(proxy(req("POST", { origin: "http://localhost:3000", "sec-fetch-site": "same-origin" })).status).toBe(200);
    expect(proxy(req("POST", { origin: "https://anon.tailnet.ts.net", "x-forwarded-host": "anon.tailnet.ts.net", "sec-fetch-site": "same-origin" })).status).toBe(200);
    expect(proxy(req("POST")).status).toBe(200);
  });
  it("leaves reading alone", () => {
    expect(proxy(req("GET", { origin: "https://elsewhere.example" })).status).toBe(200);
  });
});
