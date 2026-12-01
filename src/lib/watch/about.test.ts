import { describe, expect, it } from "vitest";
import { aboutEvent, aboutNews, englishName, roundName } from "./about";

describe("whether a broadcaster's stream is about an event", () => {
  const wc = "FIDE World Chess Championship 2026";
  const players = "Gukesh Dommaraju vs Javokhir Sindarov";

  it("takes a stream that names the players", () => {
    expect(aboutEvent("Gukesh vs Sindarov | Game 1 | World Championship 2026", wc, players)).toBe(true);
  });

  it("takes a stream that names two telling words of the event", () => {
    expect(aboutEvent("Jerusalem Masters 2026 Day 1", "Jerusalem Masters 2026 | Round Robin", null)).toBe(true);
    expect(aboutEvent("Tata Steel Masters Round 5 with commentary", "Tata Steel Chess 2027 | Masters", null)).toBe(true);
  });

  it("takes one word of the event with one player", () => {
    expect(aboutEvent("Norway round 3: Carlsen in trouble?", "Norway Chess 2027", "Carlsen, Nakamura, Gukesh")).toBe(true);
  });

  it("leaves out a stream that shares only common words", () => {
    expect(aboutEvent("World Rapid Championship: live from the hall", wc, players)).toBe(false);
    expect(aboutEvent("Grand Chess Tour Final", "WR Women's Chess Tour 2026 - Grand Final | Rapid", "Zhu, Muzychuk, Lagno")).toBe(false);
    expect(aboutEvent("PSALM 91 & PSALM 23", "Jerusalem Masters 2026", null)).toBe(false);
  });

  it("matches words from their start, not letters inside another word", () => {
    expect(aboutEvent("Lagno against Muzychuk, live", "Some Open", "Lagno, Muzychuk")).toBe(true);
    expect(aboutEvent("Flagno and Amuzychuk play bullet", "Some Open", "Lagno, Muzychuk")).toBe(false);
  });
});

describe("the news of an event", () => {
  const wc = "How To Watch FIDE World Championship 2026 Game 1";
  it("keeps the world championship's news off the cadets' and the juniors' pages", () => {
    expect(aboutNews(wc, "FIDE World Cadet Championship 2026 | O12")).toBe(false);
    expect(aboutNews(wc, "FIDE World Junior Chess Championship 2026 | Open")).toBe(false);
    expect(aboutNews("Watch The Salesforce FIDE World Chess Championship On Twitch To Earn Exclusive Flairs", "FIDE World Cadet Championship 2026 | O12")).toBe(false);
  });
  it("gives the world championship its own news, and not the women's or the juniors'", () => {
    expect(aboutNews(wc, "FIDE World Chess Championship 2026")).toBe(true);
    expect(aboutNews("Ju Wenjun leads the Women's World Championship", "FIDE World Chess Championship 2026")).toBe(false);
    expect(aboutNews("Vaz leads the World Junior Championship after six rounds", "FIDE World Chess Championship 2026")).toBe(false);
  });
  it("matches an event by its telling words", () => {
    expect(aboutNews("Vaz leads the World Junior Championship after six rounds", "FIDE World Junior Chess Championship 2026 | Open")).toBe(true);
    expect(aboutNews("Carlsen wins again in London: Chess Classic round 3", "XTX Markets London Chess Classic 2026: Masters")).toBe(true);
    expect(aboutNews("Titled Tuesday: Nakamura wins", "XTX Markets London Chess Classic 2026: Masters")).toBe(false);
  });
});

describe("an event's name in English", () => {
  it("keeps the names written in English", () => {
    for (const n of ["2026 US Masters", "Funchal Chess Open 2026", "39th BELGRADE TROPHY", "Bergen Grand Prix 2026", "Goris Open 2026 | Group A", "Hungarian Superleague 2026/27", "ACC Monday Nights 2026 | Spring", "European Small Nations Individual Chess Championship", "35. ekipno prvenstvo Hrvatske 2026 (Croatian Team Championship)", "Penang Age Group 2026 | Under-17"]) expect(englishName(n), n).toBe(true);
  });
  it("leaves out the names written in another language", () => {
    for (const n of ["Indywidualne Mistrzostwa Polski do 20 lat", "Campeonato da Cidade de Bauru 2026", "20. POJEDINACNO PRVENSTVO SRBIJE ZA SAHISTKINJE", "Schach im Turm D\u00fcrnstein Blitz", "Juegos Intercolegiados Nacionales 2026", "Lag dm 2026", "Tyres\u00f6 SK KM 2026", "N\u00e6stved H\u00f8st EMT 2026", "1. Bundesliga Austria 2026/2027"]) expect(englishName(n), n).toBe(false);
  });
});

describe("a round's name", () => {
  it("is in English whatever the broadcast answers in", () => {
    expect(["Runde 2", "Ronda 5", "6.\u00aa Rodada", "Runda 5", "Round 8", "Quarterfinals | Game 1", "Kolo 3"].map(roundName)).toEqual(["Round 2", "Round 5", "Round 6", "Round 5", "Round 8", "Quarterfinals | Game 1", "Round 3"]);
  });
});
