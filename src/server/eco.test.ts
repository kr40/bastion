import { describe, expect, it } from "vitest";
import { ecoName } from "./eco";

describe("the name of an ECO code", () => {
  it("is the most general opening with that code", () => {
    expect(ecoName("B01")).toBe("Scandinavian Defense");
    expect(ecoName("C50")).toBe("Italian Game");
  });

  it("names a code that holds several openings for the group, not for one of them", () => {
    expect(ecoName("A00")).toBe("Uncommon first moves");
    expect(ecoName("C44")).toBe("Scotch Game and Ponziani");
  });

  it("has nothing to say about a code that is not one", () => {
    expect(ecoName("Z99")).toBeNull();
  });
});
