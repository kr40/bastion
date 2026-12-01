import { describe, expect, it } from "vitest";
import {
  dateFromTimestamp,
  defaultGigabaseDbName,
  inferGigabaseKind,
  isNewerGigabaseVersion,
  matchGigabaseDbKind,
  parseGigabaseHtml,
} from "./gigabase-parse";
import { compareVersionTuples, formatVersionTuple, parseGithubRepo, parseStockfishVersion, pickStockfishAsset } from "./versions";

const SAMPLE_GIGABASE_HTML = `
<ul class="lgb-download__items">
  <li><article class="lgb-download__card">
    <div class="lgb-download__card-content">
      <h3 class="lgb-download__title">Lumbra's Gigabase OTB, si5</h3>
      <p class="lgb-download__version">Version: 2026-12-01</p>
      <p class="lgb-download__description">Database with OTB games</p>
    </div>
    <footer class="lgb-download__card-footer"><span class="lgb-download__size">1.44 GB</span></footer>
  </article></li>
  <li><article class="lgb-download__card">
    <div class="lgb-download__card-content">
      <h3 class="lgb-download__title">OTB Complete</h3>
      <p class="lgb-download__version">Version: 2026-12-01</p>
      <p class="lgb-download__description">All OTB games as one PGN.</p>
    </div>
    <footer class="lgb-download__card-footer"><span class="lgb-download__size">2.58 GB</span></footer>
  </article></li>
  <li><article class="lgb-download__card">
    <div class="lgb-download__card-content">
      <h3 class="lgb-download__title">Online Complete</h3>
      <p class="lgb-download__version">Version: 2026-12-01</p>
      <p class="lgb-download__description">All online games as one PGN.</p>
    </div>
    <footer class="lgb-download__card-footer"><span class="lgb-download__size">1.43 GB</span></footer>
  </article></li>
</ul>
`;

describe("parseGigabaseHtml", () => {
  it("extracts OTB Complete and Online Complete PGN entries and ignores Scid entries", () => {
    const res = parseGigabaseHtml(SAMPLE_GIGABASE_HTML);
    expect(res.otb).toMatchObject({
      kind: "otb",
      title: "OTB Complete",
      version: "2026-12-01",
      size: "2.58 GB",
    });
    expect(res.online).toMatchObject({
      kind: "online",
      title: "Online Complete",
      version: "2026-12-01",
      size: "1.43 GB",
    });
  });

  it("returns nulls when page markup is empty", () => {
    expect(parseGigabaseHtml("<html></html>")).toEqual({ otb: null, online: null });
  });
});

describe("Gigabase version and database matching", () => {
  it("compares YYYY-MM-DD versions accurately", () => {
    expect(isNewerGigabaseVersion(null, "2026-12-01")).toBe(true);
    expect(isNewerGigabaseVersion("2026-11-01", "2026-12-01")).toBe(true);
    expect(isNewerGigabaseVersion("2026-12-01", "2026-12-01")).toBe(false);
    expect(isNewerGigabaseVersion("2026-12-01", "2026-11-01")).toBe(false);
    expect(isNewerGigabaseVersion("2026-12-01", null)).toBe(false);
  });

  it("infers OTB vs Online kind from file names and database sources", () => {
    expect(inferGigabaseKind("LumbrasGigabase_OTB_Complete.pgn.7z")).toBe("otb");
    expect(inferGigabaseKind("LumbrasGigabase_Online_Complete.pgn.7z")).toBe("online");
    expect(inferGigabaseKind("twic1590.pgn")).toBeNull();

    expect(matchGigabaseDbKind("Lumbra OTB", ["C:/Chess/Databases/LumbrasGigabase_OTB_Complete.pgn"])).toBe("otb");
    expect(matchGigabaseDbKind("Lumbra Online", ["C:/Chess/Databases/LumbrasGigabase_Online_Complete.pgn"])).toBe("online");
    expect(matchGigabaseDbKind("TWIC", ["/tmp/twic_otb.pgn"])).toBeNull();
    expect(defaultGigabaseDbName("otb")).toBe("Lumbra OTB");
    expect(defaultGigabaseDbName("online")).toBe("Lumbra Online");
  });

  it("formats Unix second and millisecond timestamps", () => {
    expect(dateFromTimestamp(1764547200)).toBe("2025-12-01");
    expect(dateFromTimestamp(1764547200_000)).toBe("2025-12-01");
    expect(dateFromTimestamp(null)).toBeNull();
  });
});

describe("service version helpers", () => {
  it("parses and compares Stockfish release tags and UCI names", () => {
    const sf17 = parseStockfishVersion("Stockfish 17.1");
    const sf19Tag = parseStockfishVersion("sf_19");
    const sf19Name = parseStockfishVersion("Stockfish 19");
    expect(sf17).toEqual([17, 1]);
    expect(sf19Tag).toEqual([19]);
    expect(sf19Name).toEqual([19]);
    expect(compareVersionTuples(sf17!, sf19Tag!)).toBe(-1);
    expect(compareVersionTuples(sf19Tag!, sf19Name!)).toBe(0);
    expect(compareVersionTuples([19, 1], [19])).toBe(1);
    expect(formatVersionTuple([17, 1])).toBe("17.1");
    expect(parseStockfishVersion("Lc0 v0.31")).toBeNull();
  });

  it("parses GitHub HTTPS and SSH remote URLs", () => {
    expect(parseGithubRepo("https://github.com/kr40/bastion.git")).toBe("kr40/bastion");
    expect(parseGithubRepo("https://github.com/kr40/bastion")).toBe("kr40/bastion");
    expect(parseGithubRepo("git@github.com:kr40/bastion.git")).toBe("kr40/bastion");
    expect(parseGithubRepo("https://gitlab.com/user/repo.git")).toBeNull();
  });

  it("picks the right Stockfish universal release asset per platform and arch", () => {
    const assets = [
      { name: "stockfish-linux-x86-64-universal.tar.gz", browser_download_url: "https://example.com/linux-x64.tar.gz", size: 50_000_000 },
      { name: "stockfish-linux-arm64-universal.tar.gz", browser_download_url: "https://example.com/linux-arm64.tar.gz", size: 48_000_000 },
      { name: "stockfish-macos-universal.tar.gz", browser_download_url: "https://example.com/macos.tar.gz", size: 52_000_000 },
      { name: "stockfish-windows-x86-64-universal.zip", browser_download_url: "https://example.com/win-x64.zip", size: 51_000_000 },
    ];
    expect(pickStockfishAsset(assets, "linux", "x64")?.name).toBe("stockfish-linux-x86-64-universal.tar.gz");
    expect(pickStockfishAsset(assets, "linux", "arm64")?.name).toBe("stockfish-linux-arm64-universal.tar.gz");
    expect(pickStockfishAsset(assets, "darwin", "arm64")?.name).toBe("stockfish-macos-universal.tar.gz");
    expect(pickStockfishAsset(assets, "win32", "x64")?.name).toBe("stockfish-windows-x86-64-universal.zip");
    expect(pickStockfishAsset(assets, "freebsd", "x64")).toBeNull();
  });
});
