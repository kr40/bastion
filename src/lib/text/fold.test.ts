import { describe, expect, it } from "vitest";
import { FAMOUS_GAMES } from "@/data/famous-games";
import { fold } from "./fold";

describe("fold: a word as a search box compares it", () => {
  it("drops case and accents", () => {
    expect(fold("Castellví")).toBe("castellvi");
    expect(fold("Judit Polgár")).toBe("judit polgar");
    expect(fold("Minić")).toBe("minic");
    expect(fold("Réti")).toBe("reti");
    expect(fold("Łódź, Søren, Weiß")).toBe("lodz, soren, weiss");
    expect(fold("plain words 123")).toBe("plain words 123");
  });

  it("leaves every famous game findable by typing plain English letters", () => {
    // Found in the audit of 28 November 2026: "Castellvi" found nothing, because the name has an accent.
    for (const g of FAMOUS_GAMES) expect(fold(`${g.title} ${g.white} ${g.black}`), g.id).toMatch(/^[\x20-\x7e]*$/);
  });
});
