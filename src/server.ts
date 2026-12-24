import { Temporal as T } from "@js-temporal/polyfill";
import {
  type PlainDate,
  type LocalTime,
  type Instant,
  type Period,
  type Duration,
  duration,
  compare,
  instant,
  nextDay,
} from "./core";
import { preview, period, zone } from "./zones";
declare const intentBrand: unique symbol;
type Request = {
  date: PlainDate;
  time: LocalTime;
  zone: string;
  source: string;
  revision: number;
  choice?: "earlier" | "later";
};
export type WallClockIntent = Readonly<
  Request & {
    originalZone: string;
    utc: Instant;
    offset: string;
    local: string;
    icu?: string;
    tzdb?: string;
    readonly [intentBrand]: true;
  }
>;
function resolve(r: Request, recurring: boolean) {
  if (!r.source.trim() || !Number.isSafeInteger(r.revision) || r.revision < 0)
    throw RangeError("Source and revision required");
  const p = preview(r.date, r.time, r.zone);
  if (p.kind === "gap" && !recurring)
    throw RangeError("Missing time, confirm a replacement");
  if (p.kind === "gap" && p.missingDate) return null;
  const choice = recurring
    ? p.kind === "fold"
      ? "earlier"
      : undefined
    : r.choice;
  if (
    p.kind === "fold"
      ? choice !== "earlier" && choice !== "later"
      : choice !== undefined
  )
    throw RangeError("Explicit choice only on overlap");
  const result = p.kind === "gap" ? p.shifted : p[choice ?? "earlier"];
  return Object.freeze({
    date: r.date,
    time: r.time,
    zone: zone(r.zone),
    originalZone: r.zone,
    source: r.source,
    revision: r.revision,
    choice,
    ...result,
    icu: process.versions.icu,
    tzdb: process.versions.tz,
  }) as WallClockIntent;
}
export function oneTime(r: Request, client?: { utc: Instant; offset: string }) {
  const authoritative = resolve(r, false)!;
  if (
    client &&
    (compare(authoritative.utc, instant(client.utc)) !== 0 ||
      client.offset !== authoritative.offset)
  ) {
    return { status: "confirm-correction" as const, preview: authoritative };
  }
  return { status: "resolved" as const, preview: authoritative };
}
export function recurrence(r: Omit<Request, "choice">) {
  return resolve(r, true);
}
export function quiet(
  date: PlainDate,
  start: LocalTime,
  end: LocalTime,
  input: string,
) {
  if (start === end) throw RangeError("Empty quiet interval");
  function boundary(d: PlainDate, t: LocalTime, side: "earlier" | "later") {
    const p = preview(d, t, input);
    return (p.kind === "gap" ? p.boundary : p[side]).utc;
  }
  const a = boundary(date, start, "earlier"),
    b = boundary(start > end ? nextDay(date) : date, end, "later");
  return compare(a, b) === 0
    ? null
    : period("USER_CALENDAR", input, date, a, b);
}
// Calendar owners supply sorted staffed windows, excluding holidays and closures.
export function staffedDeadline(
  calendar: string,
  start: Instant,
  amount: Duration,
  windows: Period[],
) {
  let remaining = T.Duration.from({
    milliseconds: duration(amount, "milliseconds"),
  });
  if (typeof calendar !== "string" || !calendar.trim())
    throw RangeError("Staffed calendar required");
  const origin = instant(start);
  // Validate even the unused tail before returning a deadline from this roster.
  let last: Instant | undefined;
  for (const w of windows) {
    const from = instant(w.start);
    const until = instant(w.end);
    if (
      w.calendar !== calendar ||
      compare(from, until) >= 0 ||
      (last && compare(from, last) < 0)
    )
      throw RangeError("Invalid staffed window, calendar mismatch or overlap");
    last = until;
  }
  if (amount === 0) return origin;
  for (const w of windows) {
    if (compare(origin, w.end) >= 0) continue;
    const cursor = T.Instant.from(
      compare(w.start, origin) < 0 ? origin : w.start,
    );
    const finish = cursor.add(remaining);
    if (T.Instant.compare(finish, w.end) <= 0)
      return instant(finish.toString());
    remaining = T.Instant.from(w.end).until(finish);
  }
  throw RangeError("More staffed windows required");
}
