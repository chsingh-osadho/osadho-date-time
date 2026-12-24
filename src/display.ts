import { Temporal as T } from "@js-temporal/polyfill";
import { plainDate, instant } from "./core";
import { zone } from "./zones";
export function displayDate(s: string, locale: string) {
  try {
    return new Intl.DateTimeFormat(locale, {
      calendar: "gregory",
      year: "numeric",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    }).format(T.Instant.from(plainDate(s) + "T00:00:00Z").epochMilliseconds);
  } catch {
    return "—";
  }
}
export function deadline(
  s: string,
  locale: string,
  input = Intl.DateTimeFormat().resolvedOptions().timeZone,
  cycle: "device" | 12 | 24 = "device",
) {
  try {
    const timeZone = zone(input);
    const ms = T.Instant.from(instant(s)).epochMilliseconds;
    const date = new Intl.DateTimeFormat(locale, {
      calendar: "gregory",
      timeZone,
      year: "numeric",
      month: "short",
      day: "numeric",
    }).format(ms);
    const formatter = new Intl.DateTimeFormat(locale, {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: cycle === "device" ? undefined : cycle === 12 ? "h12" : "h23",
    });
    // Some engines ignore two-digit hours on a 12-hour clock. Retain local
    // digits and ordering while making the explicit width reproducible.
    const time = formatter
      .formatToParts(ms)
      .map(({ type, value }) => {
        if (type === "hour" && Array.from(value).length === 1) {
          const zero = new Intl.NumberFormat(locale, {
            useGrouping: false,
          }).format(0);
          return zero + value;
        }
        // Spanish dayPeriod can contain an internal narrow space on Node.
        return type === "literal" || type === "dayPeriod"
          ? value.replace(/[\u00a0\u202f]/g, " ")
          : value;
      })
      .join("");
    return [date, time, timeZone].join(" ");
  } catch {
    return "—";
  }
}
