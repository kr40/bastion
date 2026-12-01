import { describe, expect, it } from "vitest";
import { estimatePass, formatUsd } from "./cost";

describe("coach pass cost", () => {
  it("prices Claude models from the token estimate", () => {
    const e = estimatePass("claude-sonnet-5-5", 4);
    expect(e).toMatchObject({ calls: 4, inputTokens: 6_000, outputTokens: 6_000 });
    expect(e.usd).toBeCloseTo((6_000 * 2 + 6_000 * 10) / 1_000_000);
    expect(formatUsd(e.usd!)).toBe("$0.07");
  });

  it("gives tokens only where no price is known", () => {
    expect(estimatePass("gemini-3.8-flash", 3).usd).toBeNull();
    expect(formatUsd(0.002)).toBe("under a cent");
  });
});
