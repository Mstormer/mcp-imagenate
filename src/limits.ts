/**
 * In-process request caps for the standalone server.
 *
 * An agent stuck in a retry loop can spend a month's budget in minutes. These
 * caps stop that early, independently of whatever spending cap the provider
 * account has. They live in memory only: restarting the server resets them.
 */

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export interface RateLimits {
  /** Max generations in any rolling hour. 0 disables the check. */
  maxPerHour: number;
  /** Max generations in any rolling 24 hours. 0 disables the check. */
  maxPerDay: number;
}

export interface RateLimiter {
  /**
   * Count one generation, or throw without counting it when a cap is reached.
   * Call it before the provider request: a request that fails after reaching
   * the provider may still be billed, so it counts too.
   */
  take(): void;
  /** Generations counted in the last hour and day. */
  usage(): { lastHour: number; lastDay: number };
}

export function createRateLimiter(
  limits: RateLimits,
  now: () => number = Date.now,
): RateLimiter {
  let stamps: number[] = [];

  const prune = (t: number): void => {
    const cutoff = t - DAY_MS;
    let drop = 0;
    while (drop < stamps.length && stamps[drop] <= cutoff) drop++;
    if (drop > 0) stamps = stamps.slice(drop);
  };

  const countSince = (from: number): number =>
    stamps.reduce((n, s) => (s > from ? n + 1 : n), 0);

  return {
    take() {
      const t = now();
      prune(t);
      const lastHour = countSince(t - HOUR_MS);
      const lastDay = stamps.length;
      if (limits.maxPerHour > 0 && lastHour >= limits.maxPerHour) {
        throw new Error(
          `Hourly generation limit reached (${lastHour}/${limits.maxPerHour}). ` +
            "Wait, or raise IMAGENATE_MAX_PER_HOUR in the server's environment.",
        );
      }
      if (limits.maxPerDay > 0 && lastDay >= limits.maxPerDay) {
        throw new Error(
          `Daily generation limit reached (${lastDay}/${limits.maxPerDay}). ` +
            "Wait, or raise IMAGENATE_MAX_PER_DAY in the server's environment.",
        );
      }
      stamps.push(t);
    },
    usage() {
      const t = now();
      prune(t);
      return { lastHour: countSince(t - HOUR_MS), lastDay: stamps.length };
    },
  };
}

/**
 * Read caps from the environment. Unset or invalid values fall back to the
 * defaults; "0" disables a cap.
 */
export function limitsFromEnv(
  env: NodeJS.ProcessEnv = process.env,
  defaults: RateLimits = { maxPerHour: 20, maxPerDay: 100 },
): RateLimits {
  const read = (value: string | undefined, fallback: number): number => {
    if (value === undefined || value.trim() === "") return fallback;
    const n = Number(value);
    return Number.isInteger(n) && n >= 0 ? n : fallback;
  };
  return {
    maxPerHour: read(env.IMAGENATE_MAX_PER_HOUR, defaults.maxPerHour),
    maxPerDay: read(env.IMAGENATE_MAX_PER_DAY, defaults.maxPerDay),
  };
}
