/**
 * Cost estimates for image generations, from the token counts the provider
 * reports and a hand-kept price table. There is no API for a Gemini account's
 * balance or spend, so this is the closest the server can get: an estimate,
 * not a bill. Check the provider console for the real figure.
 */

import * as fs from "fs";
import * as path from "path";
import type { TokenUsage } from "./providers/types.js";

export interface TokenPrices {
  /** USD per 1M input tokens (text and image). */
  inputPerMillion: number;
  /** USD per 1M text output tokens; thinking is billed at this rate too. */
  textOutputPerMillion: number;
  /** USD per 1M image output tokens. */
  imageOutputPerMillion: number;
}

/** When the table below was last checked against the provider's pricing page. */
export const PRICES_CHECKED = "2026-12-19";

/**
 * Standard (paid, non-batch) Gemini API rates, keyed by provider model id.
 * Source: https://aistudio.google.com/docs/pricing (formerly
 * ai.google.dev/gemini-api/docs/pricing). Models not listed get no estimate.
 */
export const PRICES: Record<string, TokenPrices> = {
  "gemini-nano-banana-3": { inputPerMillion: 1.5, textOutputPerMillion: 7.5, imageOutputPerMillion: 30 },
  "gemini-nano-banana-2.1": { inputPerMillion: 1.5, textOutputPerMillion: 7.5, imageOutputPerMillion: 30 },
  "gemini-3.1-flash-image": { inputPerMillion: 0.5, textOutputPerMillion: 3, imageOutputPerMillion: 60 },
  "gemini-3.1-flash-image-preview": { inputPerMillion: 0.5, textOutputPerMillion: 3, imageOutputPerMillion: 60 },
  "gemini-3-pro-image": { inputPerMillion: 2, textOutputPerMillion: 12, imageOutputPerMillion: 120 },
  "gemini-3-pro-image-preview": { inputPerMillion: 2, textOutputPerMillion: 12, imageOutputPerMillion: 120 },
};

/** Estimated USD for one request, or undefined when the model has no price. */
export function estimateCost(
  modelId: string,
  usage: TokenUsage,
  prices: Record<string, TokenPrices> = PRICES,
): number | undefined {
  const p = prices[modelId];
  if (!p) return undefined;
  return (
    (usage.inputTokens * p.inputPerMillion +
      (usage.textOutputTokens + usage.thinkingTokens) * p.textOutputPerMillion +
      usage.imageOutputTokens * p.imageOutputPerMillion) /
    1_000_000
  );
}

export interface LedgerEntry {
  /** ISO timestamp. */
  time: string;
  model: string;
  /** Estimated USD, or null when the model has no price. */
  estimatedUSD: number | null;
  usage?: TokenUsage;
  files?: string[];
}

export interface CostLedger {
  /** Append one generation. Never throws: a failed write is not a failed generation. */
  record(entry: LedgerEntry): void;
  /** Sum of estimates for the calendar month (local time) containing `now`. */
  monthToDate(now?: Date): { estimatedUSD: number; generations: number; unpriced: number };
}

/** A JSON-lines ledger at `file`, kept across restarts. */
export function createLedger(file: string): CostLedger {
  return {
    record(entry) {
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.appendFileSync(file, JSON.stringify(entry) + "\n");
      } catch (err) {
        console.error(`Warning: could not write cost ledger ${file}: ${String(err)}`);
      }
    },
    monthToDate(now = new Date()) {
      const totals = { estimatedUSD: 0, generations: 0, unpriced: 0 };
      let text: string;
      try {
        text = fs.readFileSync(file, "utf8");
      } catch {
        return totals;
      }
      for (const line of text.split("\n")) {
        if (!line.trim()) continue;
        let entry: LedgerEntry;
        try {
          entry = JSON.parse(line);
        } catch {
          continue;
        }
        const t = new Date(entry.time);
        if (t.getFullYear() !== now.getFullYear() || t.getMonth() !== now.getMonth()) continue;
        totals.generations++;
        if (typeof entry.estimatedUSD === "number") totals.estimatedUSD += entry.estimatedUSD;
        else totals.unpriced++;
      }
      return totals;
    },
  };
}

/** "$0.0336" — four decimals, since single images cost cents. */
export function formatUSD(value: number): string {
  return `$${value.toFixed(4)}`;
}
