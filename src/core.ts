import { Temporal as T } from "@js-temporal/polyfill";
declare const brand: unique symbol;
type Field<T, K extends string> = T & { readonly [brand]: K };
export type PlainDate = Field<string, "PlainDate">;
export type LocalTime = Field<string, "LocalTime">;
export type Instant = Field<string, "Instant">;
export type Duration = Field<number, "elapsedMilliseconds">;
export type Period = Field<
  Readonly<{
    calendar: string;
    zone: string;
    anchor: PlainDate;
    start: Instant;
    end: Instant;
  }>,
  "Period"
>;

export function plainDate(s: string): PlainDate {
  if (
    typeof s !== "string" ||
    !/^\d{4}-\d\d-\d\d$/.test(s) ||
    s.startsWith("0000") ||
    T.PlainDate.from(s).toString() !== s
  )
    throw RangeError("Gregorian date required");
  return s as PlainDate;
}
export function localTime(s: string): LocalTime {
  if (typeof s !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(s))
    throw RangeError("HH:mm required");
  return s as LocalTime;
}
function serialize(i: T.Instant, digits?: number): Instant {
  const s = i.toString({
    fractionalSecondDigits: digits as 0 | 1 | 2 | 3 | 4 | 5 | 6 | undefined,
  });
  plainDate(s.slice(0, 10));
  return s as Instant;
}
export function instant(s: string): Instant {
  const m =
    typeof s === "string" &&
    /^(\d{4}-\d\d-\d\d)T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.(\d{1,6}))?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(
      s,
    );
  if (!m)
    throw RangeError(
      "Offset timestamp required, maximum six fractional digits",
    );
  plainDate(m[1]);
  return serialize(T.Instant.from(s), m[2]?.length ?? 0);
}
export function compare(a: Instant, b: Instant): -1 | 0 | 1 {
  return T.Instant.compare(a, b);
}
export function nextDay(d: PlainDate) {
  return plainDate(T.PlainDate.from(d).add({ days: 1 }).toString());
}
function scale(n: number, unit: string) {
  const factor = new Map([
    ["milliseconds", 1],
    ["seconds", 1000],
    ["minutes", 60000],
    ["hours", 3600000],
  ]).get(unit);
  if (!factor || !Number.isSafeInteger(n) || !Number.isSafeInteger(n * factor))
    throw RangeError("Expected safe integral units");
  return n * factor;
}
export function duration(
  n: number,
  unit: "milliseconds" | "seconds" | "minutes" | "hours",
): Duration {
  if (n < 0) throw RangeError("Negative duration");
  return scale(n, unit) as Duration;
}
export function fromEpoch(n: number, unit: "seconds" | "milliseconds") {
  if (unit !== "seconds" && unit !== "milliseconds")
    throw RangeError("Invalid epoch unit");
  return serialize(
    T.Instant.fromEpochMilliseconds(scale(n, unit)),
    unit === "seconds" ? 0 : 3,
  );
}
export function after(start: Instant, elapsed: Duration) {
  const value = instant(start);
  const precision = value.includes(".")
    ? value.length - value.indexOf(".") - 2
    : 0;
  return serialize(
    T.Instant.from(value).add({
      milliseconds: duration(elapsed, "milliseconds"),
    }),
    Math.max(precision, elapsed % 1000 ? 3 : 0),
  );
}
export function contains(p: Period, i: Instant) {
  return compare(p.start, i) <= 0 && compare(i, p.end) < 0;
}
