import { describe, expect, it } from "vitest";
import { calendarDaysAgo, outcomeOf, plural } from "./outcome";

describe("outcomeOf", () => {
  it("reads decided games from your side", () => {
    expect(outcomeOf("1-0", "white")).toBe("win");
    expect(outcomeOf("1-0", "black")).toBe("loss");
    expect(outcomeOf("0-1", "black")).toBe("win");
    expect(outcomeOf("0-1", "white")).toBe("loss");
    expect(outcomeOf("1/2-1/2", "black")).toBe("draw");
  });

  it("never scores an unfinished game", () => {
    expect(outcomeOf("*", "white")).toBeNull();
    expect(outcomeOf("*", "black")).toBeNull();
    expect(outcomeOf("", "black")).toBeNull();
  });

  it("has no outcome when you weren't playing", () => {
    expect(outcomeOf("1-0", null)).toBeNull();
  });
});

describe("calendarDaysAgo", () => {
  const at = (s: string) => new Date(s); // no zone: local time

  it("counts by the calendar, not by hours", () => {
    // Yesterday evening, seen just after midnight: under eight hours ago, but yesterday.
    expect(calendarDaysAgo(at("2026-11-20T18:35:00"), at("2026-11-21T02:00:00"))).toBe(1);
    expect(calendarDaysAgo(at("2026-11-21T00:05:00"), at("2026-11-21T23:55:00"))).toBe(0);
    expect(calendarDaysAgo(at("2026-11-19T15:30:00"), at("2026-11-21T02:00:00"))).toBe(2);
  });

  it("crosses month and year ends", () => {
    expect(calendarDaysAgo(at("2026-12-31T23:00:00"), at("2027-01-01T01:00:00"))).toBe(1);
  });
});

describe("plural", () => {
  it("picks the right form", () => {
    expect(plural(1, "loss", "losses")).toBe("1 loss");
    expect(plural(0, "draw")).toBe("0 draws");
    expect(plural(3, "game")).toBe("3 games");
  });
});
