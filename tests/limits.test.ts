import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { createRateLimiter, limitsFromEnv } from "../src/limits.js";

const HOUR = 60 * 60 * 1000;

describe("createRateLimiter", () => {
  it("allows up to the hourly cap, then refuses without counting", () => {
    let t = 0;
    const limiter = createRateLimiter({ maxPerHour: 2, maxPerDay: 0 }, () => t);
    limiter.take();
    limiter.take();
    assert.throws(() => limiter.take(), /Hourly generation limit reached \(2\/2\)/);
    assert.deepEqual(limiter.usage(), { lastHour: 2, lastDay: 2 });
  });

  it("frees hourly slots once an hour has passed", () => {
    let t = 0;
    const limiter = createRateLimiter({ maxPerHour: 1, maxPerDay: 0 }, () => t);
    limiter.take();
    t = HOUR - 1;
    assert.throws(() => limiter.take());
    t = HOUR + 1;
    limiter.take();
  });

  it("enforces the daily cap across hours", () => {
    let t = 0;
    const limiter = createRateLimiter({ maxPerHour: 0, maxPerDay: 3 }, () => t);
    for (let i = 0; i < 3; i++) {
      limiter.take();
      t += 2 * HOUR;
    }
    assert.throws(() => limiter.take(), /Daily generation limit reached \(3\/3\)/);
    t = 24 * HOUR + 1;
    limiter.take();
  });

  it("treats 0 as unlimited", () => {
    const limiter = createRateLimiter({ maxPerHour: 0, maxPerDay: 0 }, () => 0);
    for (let i = 0; i < 500; i++) limiter.take();
  });
});

describe("limitsFromEnv", () => {
  it("uses defaults when unset", () => {
    assert.deepEqual(limitsFromEnv({}), { maxPerHour: 20, maxPerDay: 100 });
  });

  it("reads values and accepts 0", () => {
    assert.deepEqual(
      limitsFromEnv({ IMAGENATE_MAX_PER_HOUR: "5", IMAGENATE_MAX_PER_DAY: "0" }),
      { maxPerHour: 5, maxPerDay: 0 },
    );
  });

  it("ignores invalid values", () => {
    assert.deepEqual(
      limitsFromEnv({ IMAGENATE_MAX_PER_HOUR: "-1", IMAGENATE_MAX_PER_DAY: "abc" }),
      { maxPerHour: 20, maxPerDay: 100 },
    );
  });
});
