import "server-only";
import { COUNTRIES, type Region, validTimeZone } from "@/lib/region";
import { getSetting, setSetting } from "./settings";

const KEY = "region";

/** The time zone this computer is set to, for when none has been chosen. */
const systemZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

/**
 * Makes the server count days in your time zone. Everything that says "today", "yesterday" or "this
 * week" (Today, the streak, your sessions, the puzzle count) works from the server's clock, which on
 * a home server or in a container is often UTC, not where you live.
 */
function apply(timeZone: string) {
  if (process.env.TZ !== timeZone) process.env.TZ = timeZone;
}

/** Your country and time zone; null until setup or Settings has stored them. */
export async function getRegion(): Promise<Region | null> {
  const v = await getSetting<Partial<Region>>(KEY);
  if (!v || typeof v.country !== "string" || !validTimeZone(v.timeZone)) return null;
  return { country: v.country, timeZone: v.timeZone, clock: v.clock === "12" ? "12" : "24" };
}

/** The region to work with: what you chose, or this computer's time zone and no country. */
export async function regionOrDefault(): Promise<Region> {
  return (await getRegion().catch(() => null)) ?? { country: "ZZ", timeZone: systemZone() };
}

export async function setRegion(input: { country?: unknown; timeZone?: unknown; clock?: unknown }): Promise<Region> {
  const country = COUNTRIES.some((c) => c.code === input.country) ? (input.country as string) : "ZZ";
  const timeZone = validTimeZone(input.timeZone) ? input.timeZone : systemZone();
  const value: Region = { country, timeZone, clock: input.clock === "12" ? "12" : "24" };
  await setSetting(KEY, value);
  apply(timeZone);
  return value;
}

/** Called once when the server starts. */
export async function applyStoredRegion() {
  const r = await getRegion().catch(() => null);
  if (r) apply(r.timeZone);
}
