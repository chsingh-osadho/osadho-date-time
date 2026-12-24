import { fromEpoch, type Instant } from "./core";
export interface Clock {
  now(): Instant;
}
export interface ElapsedClock {
  ticks(): number;
}
export const wall: Clock = { now: () => fromEpoch(Date.now(), "milliseconds") };
export function timer(
  clock: ElapsedClock = { ticks: () => performance.now() },
) {
  const start = clock.ticks();
  let last = start;
  return () => {
    const now = clock.ticks();
    if (!Number.isFinite(now - start) || now < last)
      throw RangeError("Non-monotonic clock");
    last = now;
    return now - start;
  };
}
