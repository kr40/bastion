import { describe, expect, it } from "vitest";
import { curateGoogle } from "./models";

const raw = [
  { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash" },
  { id: "gemini-3.8-flash-001", label: "Gemini 3.8 Flash" },
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite" },
  { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro" },
  { id: "gemini-pro-latest", label: "Gemini Pro Latest" },
  { id: "gemini-4-carbon", label: "Gemini 4 Carbon" },
  { id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen" },
  { id: "gemini-4-argon", label: "Gemini 4 Argon" },
  { id: "gemini-3.1-pro-preview", label: "Gemini 3.1 Pro Preview" },
  { id: "gemini-3.5-transcribe", label: "Gemini 3.5 Transcribe" },
  { id: "nano-banana-pro", label: "Nano Banana Pro" },
  { id: "lyria-3.5", label: "Lyria 3.5" },
  { id: "lyria-3-clip-preview", label: "Lyria 3 Clip Preview" },
  { id: "deep-research-preview", label: "Deep Research Preview" },
  { id: "antigravity-agent-preview", label: "Antigravity Agent Preview" },
  { id: "antigravity-agent-preview-2", label: "Antigravity Agent Preview" },
  { id: "gemini-3.8-flash-image", label: "Gemini 3.8 Flash Image" },
  { id: "gemma-4-27b", label: "Gemma 4 27B" },
];

describe("the short list of Google models", () => {
  const { picks, all } = curateGoogle(raw);

  it("offers three to five models, each a different one", () => {
    expect(picks.length).toBeGreaterThanOrEqual(3);
    expect(picks.length).toBeLessThanOrEqual(5);
    expect(new Set(picks.map((p) => p.id)).size).toBe(picks.length);
    expect(new Set(picks.map((p) => p.label)).size).toBe(picks.length);
  });

  it("picks the newest finished model of each size, Google's latest name for a size that is a generation behind, and the named ones it knows", () => {
    expect(picks.map((p) => p.id)).toEqual(["gemini-3.8-flash", "gemini-pro-latest", "gemini-3.5-flash-lite", "gemini-4-hydrogen", "gemini-4-carbon"]);
  });

  it("leaves out pictures, music, transcription, research and agent models, in both lists", () => {
    for (const list of [picks, all]) {
      for (const m of list) expect(m.id).not.toMatch(/banana|lyria|transcribe|research|agent|image/);
    }
  });

  it("lists a name once in the full list", () => {
    expect(all.filter((m) => m.label === "Gemini 3.8 Flash")).toHaveLength(1);
    expect(all.some((m) => m.id === "gemma-4-27b")).toBe(true);
  });

  it("gives nothing for nothing", () => {
    expect(curateGoogle([])).toEqual({ picks: [], all: [] });
  });
});
