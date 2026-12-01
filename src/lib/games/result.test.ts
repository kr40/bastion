import { describe, expect, it } from "vitest";
import { playingFrom, playingFromLink } from "@/components/watch/play";
import { flagOf } from "@/lib/flags";
import { resultCode, resultOverlay, vsTitle } from "./result";

describe("how a game's result is said", () => {
  it("reads the ways a result is written", () => {
    expect(resultCode("1-0")).toBe("1-0");
    expect(resultCode("0-1")).toBe("0-1");
    expect(resultCode("1/2-1/2")).toBe("1/2-1/2");
    expect(resultCode("½-½")).toBe("1/2-1/2");
    expect(resultCode("*")).toBeNull();
    expect(resultCode(null)).toBeNull();
  });

  it("names the winner by family name for someone else's game", () => {
    expect(resultOverlay("1-0", { white: "Carlsen, Magnus", black: "Nakamura, Hikaru" })).toEqual({ score: "1–0", words: "Carlsen won" });
    expect(resultOverlay("0-1", { white: "Carlsen, Magnus", black: "Nakamura, Hikaru" })?.words).toBe("Nakamura won");
    expect(resultOverlay("½-½", { white: "A", black: "B" })).toEqual({ score: "½–½", words: "Draw" });
  });

  it("says a game of your own as yours, with how it ended", () => {
    expect(resultOverlay("0-1", { white: "them", black: "player1" }, "black", "Checkmate")?.words).toBe("You won, checkmate");
    expect(resultOverlay("0-1", { white: "player1", black: "them" }, "white", "Resignation.")?.words).toBe("You lost, resignation");
  });

  it("has nothing to draw over a game that isn't finished", () => {
    expect(resultOverlay("*", { white: "A", black: "B" })).toBeNull();
  });

  it("titles every game the same way", () => {
    expect(vsTitle("Anand", "Kramnik")).toBe("Anand vs Kramnik");
    expect(vsTitle(null, "")).toBe("White vs Black");
  });
});

describe("flags", () => {
  it("knows FIDE's three letters and a site's two", () => {
    expect(flagOf("IND")).toBe("/flags/IN.svg");
    expect(flagOf("USA")).toBe("/flags/US.svg");
    expect(flagOf("GER")).toBe("/flags/DE.svg");
    expect(flagOf("ENG")).toBe("/flags/GB-ENG.svg");
    expect(flagOf("in")).toBe("/flags/IN.svg");
    expect(flagOf("XE")).toBe("/flags/GB-ENG.svg");
  });

  it("gives nothing for what isn't a country", () => {
    expect(flagOf("FID")).toBeNull();
    expect(flagOf("")).toBeNull();
    expect(flagOf(null)).toBeNull();
    expect(flagOf("ZZ")).toBeNull();
  });
});

describe("what the app's player is asked to play", () => {
  it("reads a stream chosen on another page", () => {
    expect(playingFrom("twitch:hannahsayce")).toMatchObject({ platform: "twitch", id: "hannahsayce" });
    expect(playingFrom("youtube:qip8b1CicBY")).toMatchObject({ platform: "youtube", id: "qip8b1CicBY" });
    expect(playingFrom("vimeo:1")).toBeNull();
    expect(playingFrom("twitch:bad name")).toBeNull();
  });

  it("reads a pasted address", () => {
    expect(playingFromLink("https://www.youtube.com/watch?v=qip8b1CicBY")).toMatchObject({ platform: "youtube", id: "qip8b1CicBY" });
    expect(playingFromLink("https://www.youtube.com/watch?list=PL1&v=qip8b1CicBY&t=3")?.id).toBe("qip8b1CicBY");
    expect(playingFromLink("https://youtu.be/qip8b1CicBY")?.id).toBe("qip8b1CicBY");
    expect(playingFromLink("https://www.youtube.com/live/qip8b1CicBY?si=x")?.id).toBe("qip8b1CicBY");
    expect(playingFromLink("https://www.twitch.tv/chess")).toMatchObject({ platform: "twitch", id: "chess" });
    expect(playingFromLink("https://www.twitch.tv/videos/12345")).toBeNull();
    expect(playingFromLink("https://example.com/watch?v=abc")).toBeNull();
  });
});
