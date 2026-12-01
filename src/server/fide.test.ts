import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { parseFideList, unzipFirstText } from "./fide";

// The header and two rows in the layout of FIDE's players_list_foa.txt.
const SAMPLE = [
  "ID Number      Name                                                         Fed Sex Tit  WTit OTit           FOA SRtng SGm SK RRtng RGm Rk BRtng BGm BK B-day Flag ",
  "1503014        Carlsen, Magnus                                              NOR M   GM                           2831  0   10 2823  0   20 2886  0   20 1990       ",
  "25059530       Praggnanandhaa R                                             IND M   GM                           2767  0   10 2700  0   20 2740  0   20 2005       ",
  "",
].join("\n");

/** A one-file zip archive, built the way any zip tool writes it. */
function zipOf(name: string, text: string): Buffer {
  const data = deflateRawSync(Buffer.from(text, "latin1"));
  const nameBuf = Buffer.from(name);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(text.length, 22);
  local.writeUInt16LE(nameBuf.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(text.length, 24);
  central.writeUInt16LE(nameBuf.length, 28);
  central.writeUInt32LE(0, 42);
  const cdAt = local.length + nameBuf.length + data.length;
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(central.length + nameBuf.length, 12);
  eocd.writeUInt32LE(cdAt, 16);
  return Buffer.concat([local, nameBuf, data, central, nameBuf, eocd]);
}

describe("FIDE rating list", () => {
  it("reads the fixed-width list by its header", () => {
    const players = parseFideList(SAMPLE);
    expect(players).toEqual([
      { id: 1503014, name: "Carlsen, Magnus", fed: "NOR", sex: "M", title: "GM", standard: 2831, rapid: 2823, blitz: 2886, birth: 1990 },
      { id: 25059530, name: "Praggnanandhaa R", fed: "IND", sex: "M", title: "GM", standard: 2767, rapid: 2700, blitz: 2740, birth: 2005 },
    ]);
  });

  it("unpacks the list from the downloaded zip", () => {
    const zip = zipOf("players_list_foa.txt", SAMPLE);
    expect(unzipFirstText(zip).toString("latin1")).toBe(SAMPLE);
  });
});
