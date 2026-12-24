import { aliases, spellings } from "./aliases";
import { Temporal as T } from "@js-temporal/polyfill";
import {
  type PlainDate,
  type LocalTime,
  type Period,
  type Instant,
  compare,
  instant,
  plainDate,
  localTime,
  nextDay,
} from "./core";
export function zone(input: string) {
  if (
    typeof input !== "string" ||
    !/^(?:UTC|GMT|[A-Za-z_]+(?:\/[A-Za-z0-9_+.-]+)+)$/i.test(input)
  )
    throw RangeError("Named zone required");
  // Hermes can cache accepted spellings. Resolve known names before that cache.
  const spelling = spellings.get(input.toLowerCase()) ?? input;
  const id = new Intl.DateTimeFormat("en", {
    timeZone: aliases.get(spelling) ?? spelling,
  }).resolvedOptions().timeZone;
  return aliases.get(id) ?? id;
}
export function preview(date: PlainDate, time: LocalTime, input: string) {
  const name = zone(input);
  const local = T.PlainDateTime.from(plainDate(date) + "T" + localTime(time));
  const early = local.toZonedDateTime(name, { disambiguation: "earlier" });
  const late = local.toZonedDateTime(name, { disambiguation: "later" });
  const point = (z: T.ZonedDateTime) => ({
    utc: instant(z.toInstant().toString()),
    offset: z.offset,
    local: z.toPlainDateTime().toString(),
  });
  if (!early.toPlainDateTime().equals(local)) {
    const transition = early.getTimeZoneTransition("next");
    if (!transition) throw RangeError("Unknown transition");
    return {
      kind: "gap" as const,
      shifted: point(late),
      boundary: point(transition),
      missingDate: !local
        .toPlainDate()
        .toZonedDateTime(name)
        .toPlainDate()
        .equals(local.toPlainDate()),
    };
  }
  return {
    kind: early.equals(late) ? ("unique" as const) : ("fold" as const),
    earlier: point(early),
    later: point(late),
  };
}
export function period(
  calendar: string,
  input: string,
  anchor: PlainDate,
  start: Instant,
  end: Instant,
): Period {
  if (!calendar.trim() || compare(start, end) >= 0)
    throw RangeError("Invalid calendar or interval");
  return Object.freeze({
    calendar,
    zone: zone(input),
    anchor: plainDate(anchor),
    start,
    end,
  }) as Period;
}
export function day(calendar: string, date: PlainDate, input: string) {
  const name = zone(input);
  const start = (d: PlainDate) =>
    instant(T.PlainDate.from(d).toZonedDateTime(name).toInstant().toString());
  return period(calendar, name, date, start(date), start(nextDay(date)));
}
