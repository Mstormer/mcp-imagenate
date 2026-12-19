import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

import { createLedger, estimateCost, formatUSD } from "../src/cost.js";
import { tokenUsageFrom } from "../src/providers/google.js";

describe("estimateCost", () => {
  it("matches the published 1K price for Nano Banana 3 (1,120 image tokens)", () => {
    const cost = estimateCost("gemini-nano-banana-3", {
      inputTokens: 0, textOutputTokens: 0, imageOutputTokens: 1120, thinkingTokens: 0,
    });
    assert.equal(formatUSD(cost!), "$0.0336");
  });

  it("bills input, text and thinking at their own rates", () => {
    const cost = estimateCost("gemini-3.1-flash-image-preview", {
      inputTokens: 1_000_000, textOutputTokens: 500_000, imageOutputTokens: 0, thinkingTokens: 500_000,
    });
    assert.equal(cost, 0.5 + 3);
  });

  it("returns undefined for a model with no price", () => {
    assert.equal(
      estimateCost("gpt-image-2", { inputTokens: 1, textOutputTokens: 1, imageOutputTokens: 1, thinkingTokens: 0 }),
      undefined,
    );
  });
});

describe("tokenUsageFrom", () => {
  it("splits candidate tokens by modality", () => {
    assert.deepEqual(
      tokenUsageFrom({
        promptTokenCount: 10,
        candidatesTokenCount: 1130,
        candidatesTokensDetails: [
          { modality: "IMAGE" as never, tokenCount: 1120 },
          { modality: "TEXT" as never, tokenCount: 10 },
        ],
        thoughtsTokenCount: 50,
      }),
      { inputTokens: 10, textOutputTokens: 10, imageOutputTokens: 1120, thinkingTokens: 50 },
    );
  });

  it("counts all candidate tokens as image output when there is no breakdown", () => {
    assert.equal(tokenUsageFrom({ candidatesTokenCount: 1500 })?.imageOutputTokens, 1500);
  });

  it("returns undefined without metadata", () => {
    assert.equal(tokenUsageFrom(undefined), undefined);
  });
});

describe("createLedger", () => {
  let dir: string;
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "imagenate-ledger-")); });
  afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  it("sums only the current month and survives a new ledger on the same file", () => {
    const file = path.join(dir, "sub", "costs.jsonl");
    const a = createLedger(file);
    a.record({ time: new Date(2026, 11, 1, 12).toISOString(), model: "m", estimatedUSD: 0.05 });
    a.record({ time: new Date(2026, 11, 18, 12).toISOString(), model: "m", estimatedUSD: 0.1 });
    a.record({ time: new Date(2026, 11, 19, 12).toISOString(), model: "x", estimatedUSD: null });
    a.record({ time: new Date(2026, 10, 30, 12).toISOString(), model: "m", estimatedUSD: 5 });
    fs.appendFileSync(file, "not json\n");

    const totals = createLedger(file).monthToDate(new Date(2026, 11, 19, 15));
    assert.equal(totals.generations, 3);
    assert.equal(totals.unpriced, 1);
    assert.ok(Math.abs(totals.estimatedUSD - 0.15) < 1e-9);
  });

  it("reports zero when the file does not exist", () => {
    assert.deepEqual(createLedger(path.join(dir, "none.jsonl")).monthToDate(), {
      estimatedUSD: 0, generations: 0, unpriced: 0,
    });
  });
});
