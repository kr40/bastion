/**
 * Where you are (PLAN-6): the country decides the currency book prices are shown in and which shop
 * is linked, and the time zone decides what "today" and "yesterday" mean for your games. Asked in
 * setup, changed in Settings. Nothing about it leaves this computer.
 */

export interface Region {
  /** Two-letter country code, or "ZZ" when none was chosen. */
  country: string;
  /** An IANA time zone name, "Asia/Kolkata". */
  timeZone: string;
  /** How times of day are written: "19:30" or "7:30 pm". The 24-hour clock when none was chosen. */
  clock?: "12" | "24";
}

/** The part of a date format that writes the time of day, in the clock chosen in Settings. */
export function timeOfDay(r: Pick<Region, "clock"> | null | undefined): { hour: "numeric" | "2-digit"; minute: "2-digit"; hour12: boolean } {
  return r?.clock === "12" ? { hour: "numeric", minute: "2-digit", hour12: true } : { hour: "2-digit", minute: "2-digit", hour12: false };
}

export const COUNTRIES: { code: string; name: string; currency: string }[] = [
  { code: "IN", name: "India", currency: "INR" },
  { code: "US", name: "United States", currency: "USD" },
  { code: "GB", name: "United Kingdom", currency: "GBP" },
  { code: "CA", name: "Canada", currency: "CAD" },
  { code: "AU", name: "Australia", currency: "AUD" },
  { code: "DE", name: "Germany", currency: "EUR" },
  { code: "FR", name: "France", currency: "EUR" },
  { code: "ES", name: "Spain", currency: "EUR" },
  { code: "IT", name: "Italy", currency: "EUR" },
  { code: "NL", name: "Netherlands", currency: "EUR" },
  { code: "BR", name: "Brazil", currency: "BRL" },
  { code: "AE", name: "United Arab Emirates", currency: "AED" },
  { code: "SG", name: "Singapore", currency: "SGD" },
  { code: "ZZ", name: "Somewhere else", currency: "USD" },
];

/** A first guess at the country from the device's time zone, so the question in setup arrives answered. */
const BY_ZONE: [RegExp, string][] = [
  [/^Asia\/(Kolkata|Calcutta)$/, "IN"],
  [/^America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Detroit|Boise)|^Pacific\/Honolulu$/, "US"],
  [/^Europe\/London$/, "GB"],
  [/^America\/(Toronto|Vancouver|Edmonton|Winnipeg|Halifax|St_Johns|Regina)$/, "CA"],
  [/^Australia\//, "AU"],
  [/^Europe\/Berlin$/, "DE"],
  [/^Europe\/Paris$/, "FR"],
  [/^Europe\/Madrid$/, "ES"],
  [/^Europe\/Rome$/, "IT"],
  [/^Europe\/Amsterdam$/, "NL"],
  [/^America\/(Sao_Paulo|Fortaleza|Manaus|Recife|Bahia)$/, "BR"],
  [/^Asia\/Dubai$/, "AE"],
  [/^Asia\/Singapore$/, "SG"],
];

export function guessCountry(timeZone: string): string {
  return BY_ZONE.find(([re]) => re.test(timeZone))?.[1] ?? "ZZ";
}

/** True for a name the runtime knows as a time zone. */
export function validTimeZone(tz: unknown): tz is string {
  if (typeof tz !== "string" || !tz || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
