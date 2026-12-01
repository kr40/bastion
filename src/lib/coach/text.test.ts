import { describe, expect, it } from "vitest";
import { coachBlocks } from "./text";

describe("the coach's text", () => {
  it("makes a list of bullets that follow their introduction with no empty line", () => {
    expect(coachBlocks("Three reasons:\n- You moved the knight twice\n- The king stayed in the middle\n- The queen came out early")).toEqual([
      { kind: "p", lines: ["Three reasons:"] },
      { kind: "ul", lines: ["You moved the knight twice", "The king stayed in the middle", "The queen came out early"] },
    ]);
  });

  it("starts a bullet written in the middle of a line on a line of its own", () => {
    expect(coachBlocks("Work on these: - Checks first. - Then captures.")).toEqual([
      { kind: "p", lines: ["Work on these:"] },
      { kind: "ul", lines: ["Checks first.", "Then captures."] },
    ]);
  });

  it("keeps a minus sign in a sentence where it is", () => {
    expect(coachBlocks("The evaluation went from +0.7 to -6.2 after 3.Bg5.")).toEqual([{ kind: "p", lines: ["The evaluation went from +0.7 to -6.2 after 3.Bg5."] }]);
  });

  it("reads numbered steps as a numbered list, and paragraphs apart by an empty line", () => {
    expect(coachBlocks("First paragraph.\nSame paragraph.\n\nSecond.\n1. Castle\n2) Develop")).toEqual([
      { kind: "p", lines: ["First paragraph.", "Same paragraph."] },
      { kind: "p", lines: ["Second."] },
      { kind: "ol", lines: ["Castle", "Develop"] },
    ]);
  });

  it("keeps one list across an empty line between its items", () => {
    expect(coachBlocks("- one\n\n- two")).toEqual([{ kind: "ul", lines: ["one", "two"] }]);
  });
});
