import { test } from "node:test";
import { strict as a } from "node:assert";
import {
  plainDate as d,
  localTime as t,
  instant as i,
  compare,
  duration,
  fromEpoch,
  after,
  day,
  contains,
  period,
  preview,
  zone,
  timer,
  displayDate,
  deadline,
  type Clock,
} from "../src";
import { oneTime, recurrence, quiet, staffedDeadline } from "../src/server";
const ny = "America/New_York",
  lh = "Australia/Lord_Howe",
  ist = "Asia/Kolkata";
const req = (date: string, time: string, zone = ny) => ({
  date: d(date),
  time: t(time),
  zone,
  revision: 1,
  source: "manual",
});
const gap = req("2027-03-14", "02:30"),
  fold = req("2027-11-07", "01:30");
const hours = (n: number) => duration(n, "hours");
test("strict dates, times and lossless UTC", () => {
  for (const x of [
    "2026-02-30",
    "2026-02-29",
    "1900-02-29",
    "2026-2-01",
    "2026-01-01Z",
    "0000-01-01",
  ])
    a.throws(() => d(x));
  a.equal(d("2028-02-29"), "2028-02-29");
  for (const x of ["2:00", "24:00", "01:60", "12:30:00"]) a.throws(() => t(x));
  for (const x of [
    "2026-12-18",
    "2026-12-18T12:00:00",
    "2026-12-18T12:00Z",
    "2026-12-18T12:00:60Z",
    "2026-12-18T12:00:00+24:00",
    "2026-12-18T12:00:00+05:60",
    "2026-12-18T12:00:00.1234567Z",
    "2026-02-29T12:00:00Z",
  ])
    a.throws(() => i(x));
  for (const f of ["", ".0", ".10", ".120", ".1234", ".12345", ".123456"])
    a.equal(
      i("2026-12-20T18:00:00" + f + "+05:30"),
      "2026-12-20T12:30:00" + f + "Z",
    );
  a.equal(
    compare(
      i("2026-12-19T05:45:00.123456+05:45"),
      i("2026-12-19T00:00:00.123457Z"),
    ),
    -1,
  );
  a.equal(
    compare(fromEpoch(123, "seconds"), fromEpoch(123000, "milliseconds")),
    0,
  );
  for (const bad of [NaN, Infinity, -1, 0.1, Number.MAX_SAFE_INTEGER])
    a.throws(() => hours(bad));
});
test("alias and authoritative correction", () => {
  for (const name of ["UTC", "Asia/Kathmandu", ny]) a.equal(zone(name), name);
  for (const name of ["Invalid/Zone", "+05:30", "EST", ""])
    a.throws(() => oneTime({ ...gap, zone: name }));
  const r = oneTime(req("2027-01-01", "10:00", "US/Eastern"), {
    utc: i("2027-01-01T14:00:00Z"),
    offset: "-04:00",
  });
  a.equal(r.status, "confirm-correction");
  a.equal(r.preview.utc, "2027-01-01T15:00:00Z");
  a.equal(r.preview.zone, ny);
  a.equal(r.preview.originalZone, "US/Eastern");
  a.ok(r.preview.tzdb && r.preview.icu);
  a.equal(r.preview.revision, 1);
  a.equal(
    oneTime(req("2027-01-01", "10:00", ny), r.preview).status,
    "resolved",
  );
});
test("missing one-offs and explicit fold choices", () => {
  for (const r of [
    gap,
    req("2027-03-28", "01:30", "Europe/London"),
    req("2018-11-04", "00:00", "America/Sao_Paulo"),
    fold,
  ])
    a.throws(() => oneTime(r));
  for (const choice of ["earlier", "later"] as const) {
    const p = oneTime({ ...fold, choice }).preview;
    a.equal(p.offset, choice === "earlier" ? "-04:00" : "-05:00");
    a.equal(
      p.utc,
      choice === "earlier" ? "2027-11-07T05:30:00Z" : "2027-11-07T06:30:00Z",
    );
    a.equal(oneTime({ ...p, revision: 2 }).preview.choice, choice);
  }
  const h = preview(d("2027-04-04"), t("01:45"), lh);
  a.ok(h.kind === "fold");
  a.equal(h.later.utc, after(h.earlier.utc, duration(30, "minutes")));
});
test("actual gap, resume, weekly and daily replay, skipped day", () => {
  for (const [r, next, expected] of [
    [gap, "2027-03-15", "03:30"],
    [req("2027-10-03", "02:15", lh), "2027-10-04", "02:45"],
  ] as const) {
    a.throws(() => oneTime(r));
    a.equal(recurrence(r)?.local, r.date + "T" + expected + ":00");
    a.equal(
      recurrence({ ...r, date: d(next) })?.local,
      next + "T" + r.time + ":00",
    );
  }
  for (const frequency of ["daily", "weekly"]) {
    const deliveries = new Set<string>();
    for (const utc of ["05:30", "06:30", "05:30"])
      if (recurrence(fold)?.utc === "2027-11-07T" + utc + ":00Z")
        deliveries.add(frequency + fold.date);
    a.equal(deliveries.size, 1);
    a.equal(recurrence(fold)?.choice, "earlier");
  }
  a.equal(recurrence(req("2011-12-30", "12:00", "Pacific/Apia")), null);
});
test("continuous quiet interval, overnight, collapsed gap", () => {
  const before = i("2027-03-14T06:59:59.999999Z"),
    at = i("2027-03-14T07:00:00Z");
  for (const [start, end, inside] of [
    ["01:00", "02:30", true],
    ["02:30", "04:00", false],
  ] as const) {
    const w = quiet(gap.date, t(start), t(end), ny)!;
    a.equal(contains(w, before), inside);
    a.equal(contains(w, at), !inside);
  }
  a.equal(quiet(gap.date, t("02:10"), t("02:40"), ny), null);
  const w = quiet(fold.date, t("01:15"), t("01:45"), ny)!;
  for (const time of ["05:15", "05:30", "05:50", "06:05", "06:30", "06:45"])
    a.equal(contains(w, i("2027-11-07T" + time + ":00Z")), time !== "06:45");
  a.equal(
    quiet(fold.date, t("22:00"), t("06:00"), ny)?.end,
    "2027-11-08T11:00:00Z",
  );
});
test("calendar vs elapsed, independent provider and monotonic clocks", () => {
  let ticks = 1,
    now = fromEpoch(123, "seconds");
  const fake: Clock = { now: () => now },
    elapsed = timer({ ticks: () => ticks });
  const expiry = fake.now();
  for (const [date, n] of [
    [gap.date, 23],
    [fold.date, 25],
  ] as const) {
    const p = day("USER_CALENDAR", date, ny);
    a.equal(after(p.start, hours(n)), p.end);
    now = p.start;
    for (const h of [24, 48, 168])
      a.equal(
        Date.parse(after(fake.now(), hours(h))) - Date.parse(now),
        h * 3600000,
      );
  }
  ticks += 2.5;
  a.equal(elapsed(), 2.5);
  a.equal(expiry, "1970-01-01T00:02:03Z");
  ticks = 0;
  a.throws(elapsed);
});
test("consumer simulation preserves committed instants on rule change", () => {
  const old = recurrence(fold)!,
    changed = after(old.utc, hours(1));
  function reconcile(kind: string, future = true, claimed = false) {
    const update = future && !claimed && kind === "recurrence";
    return {
      id: fold.date,
      utc: update ? changed : old.utc,
      versions: [old.tzdb, "synthetic"],
      review: kind === "contract" || kind === "campaign",
    };
  }
  a.equal(reconcile("recurrence").utc, changed);
  for (const r of [
    reconcile("recurrence", false),
    reconcile("recurrence", true, true),
    reconcile("approved"),
    reconcile("statement"),
    reconcile("campaign"),
    reconcile("contract"),
  ]) {
    a.equal(r.utc, old.utc);
    a.equal(r.id, fold.date);
    a.equal(r.versions[1], "synthetic");
  }
  a.ok(reconcile("contract").review && reconcile("campaign").review);
});
const india = (s: string) => i("2027-01-" + s + ":00+05:30");
function windowFor(name: string, date: string, start: string, end: string) {
  return period(
    name,
    ist,
    d("2027-01-" + date),
    india(date + "T" + start),
    india(date + "T" + end),
  );
}
test("support holiday, moderation and incident staffing", () => {
  const support = "SUPPORT_CALENDAR",
    mod = "MODERATION_CALENDAR",
    incident = "INCIDENT_CALENDAR";
  const shifts = ["04", "06"].map((date) =>
    windowFor(support, date, "10:00", "18:00"),
  );
  const start = india("04T10:00");
  a.equal(
    staffedDeadline(support, start, hours(16), shifts),
    india("06T18:00"),
  );
  a.equal(after(start, hours(336)), india("18T10:00"));
  a.equal(after(start, hours(720)), "2027-02-03T04:30:00Z");
  const staff = ["04", "05"].map((date) =>
    windowFor(mod, date, "08:00", "23:00"),
  );
  a.equal(
    staffedDeadline(mod, india("04T22:30"), hours(1), staff),
    india("05T08:30"),
  );
  a.equal(
    staffedDeadline(mod, india("04T09:00"), hours(8), staff),
    india("04T17:00"),
  );
  a.equal(
    staffedDeadline(incident, india("04T08:15"), duration(30, "minutes"), [
      windowFor(incident, "04", "08:00", "23:00"),
    ]),
    india("04T08:45"),
  );
  a.throws(() => staffedDeadline(mod, start, hours(1), shifts));
});
test("validate the complete roster even for early or zero deadlines", () => {
  const name = "SUPPORT_CALENDAR";
  const shift = windowFor(name, "04", "10:00", "18:00");
  const next = windowFor(name, "05", "10:00", "18:00");
  for (const invalid of [
    { ...next, calendar: "INCIDENT_CALENDAR" },
    { ...next, end: next.start },
    { ...next, start: next.end, end: next.start },
    { ...next, start: india("04T17:59") },
    { ...next, end: "2027-01-05T18:00:00" },
    { ...next, end: "2027-01-05T18:00:00.1234567Z" },
  ]) {
    for (const amount of [hours(0), hours(1)]) {
      a.throws(
        () =>
          staffedDeadline(name, shift.start, amount, [
            shift,
            invalid as typeof shift,
          ]),
        RangeError,
      );
    }
  }
  a.throws(() => staffedDeadline(" ", shift.start, hours(0), []), RangeError);
  a.throws(
    () =>
      staffedDeadline(name, "2027-01-04" as typeof shift.start, hours(0), []),
    RangeError,
  );
});

test("adjacent shifts preserve partial hours and microseconds", () => {
  const name = "MODERATION_CALENDAR";
  const first = windowFor(name, "04", "08:00", "12:00");
  const second = windowFor(name, "04", "12:00", "23:00");
  const start = "2027-01-04T11:30:00.000001+05:30" as typeof first.start;
  a.equal(staffedDeadline(name, start, hours(0), []), i(start));
  a.equal(
    staffedDeadline(name, start, hours(1), [first, second]),
    "2027-01-04T07:00:00.000001Z",
  );
  a.throws(() => staffedDeadline(name, start, hours(1), [first]), RangeError);
});

test("separate deadlines and calendar anchors", () => {
  a.equal(after(india("04T10:00"), hours(24)), india("05T10:00"));
  a.equal(after(india("04T10:00"), hours(168)), india("11T10:00"));
  function calendars(user: string, ops: string) {
    const date = d("2027-01-05");
    return [
      day("USER_CALENDAR", date, user).start,
      windowFor("OPERATIONS_CALENDAR", "05", ops, "18:00").start,
      windowFor("BANKING_CALENDAR", "06", "10:00", "17:00").start,
      day("REWARDS_CALENDAR", date, ist).start,
      day("REPORTING_CALENDAR", date, "UTC").start,
    ];
  }
  const first = calendars(ny, "09:00"),
    second = calendars(ist, "11:00");
  a.notEqual(first[0], second[0]);
  a.notEqual(first[1], second[1]);
  a.deepEqual(first.slice(2), second.slice(2));
  a.deepEqual(second.slice(2), [
    india("06T10:00"),
    india("05T00:00"),
    "2027-01-05T00:00:00Z",
  ]);
});
test("localized output", () => {
  a.equal(displayDate("invalid", "en-US"), "—");
  a.equal(displayDate("2028-02-29", "en-US"), "Feb 29, 2028");
  a.match(deadline(india("04T17:00"), "en-US", ist, 12), /PM/);
  a.match(deadline(india("04T17:00"), "en-US", ist, 24), /17:00/);
});
test("precision and invalid elapsed values at the JavaScript boundary", () => {
  const start = i("2026-12-18T12:00:00.120000Z");
  a.equal(after(start, hours(1)), "2026-12-18T13:00:00.120000Z");
  a.throws(() => after(start, -1 as ReturnType<typeof hours>));
});
test("legacy spellings and explicit named deadline zone", () => {
  for (const [alias, primary] of [
    ["US/Eastern", ny],
    ["Asia/Calcutta", ist],
    ["Asia/Katmandu", "Asia/Kathmandu"],
    ["US/Pacific", "America/Los_Angeles"],
    ["Etc/UTC", "UTC"],
  ])
    a.equal(zone(alias), primary);
  a.equal(
    deadline("2026-12-20T12:30:00Z", "en-US", "UTC", 24),
    "Dec 20, 2026 12:30 UTC",
  );
  a.equal(
    deadline("2026-12-20T12:30:00Z", "en-US", "US/Eastern", 24),
    "Dec 20, 2026 07:30 America/New_York",
  );
});
test("territory names survive legacy ICU aliases", () => {
  for (const z of [
    "Africa/Asmara",
    "America/Atikokan",
    "Pacific/Chuuk",
    "Pacific/Pohnpei",
    "Atlantic/Reykjavik",
  ])
    a.equal(zone(z), z);
});
test("zone inputs have stable casing and preserve intent", () => {
  for (const names of [
    ["us/eastern", "US/Eastern", "us/eastern"],
    ["US/Eastern", "us/eastern", "uS/eAstern"],
    ["america/new_york", "AMERICA/NEW_YORK"],
  ]) {
    for (const name of names) {
      a.equal(zone(name), ny);
      const resolved = oneTime(req("2027-01-01", "10:00", name)).preview;
      a.equal(resolved.originalZone, name);
      a.equal(resolved.zone, ny);
      a.equal(resolved.utc, "2027-01-01T15:00:00Z");
    }
  }
  a.equal(zone("asia/katmandu"), "Asia/Kathmandu");
  a.equal(zone("utc"), "UTC");
  for (const name of ["us/easternx", "us/eastern ", "+05:30", "Etc/Unknown"])
    a.throws(() => zone(name));
});
test("localized two-digit clocks and ordinary spaces", () => {
  const value = "2026-12-20T12:30:00Z";
  a.equal(
    deadline(value, "en-US", "Asia/Kathmandu", 12),
    "Dec 20, 2026 06:15 PM Asia/Kathmandu",
  );
  a.equal(
    deadline(value, "en-US", "Asia/Kathmandu", 24),
    "Dec 20, 2026 18:15 Asia/Kathmandu",
  );
  a.match(deadline(value, "ar-EG-u-nu-arab", "Asia/Kathmandu", 12), /٠٦:١٥/);
  a.match(deadline("2026-12-20T00:01:00Z", "en-US", "UTC", 12), /12:01 AM/);
});

test("Spanish AM and PM use ordinary spaces in day periods", () => {
  for (const locale of ["es", "es-ES"]) {
    for (const hour of ["00", "06", "12", "18"]) {
      const value = `2027-01-01T${hour}:01:00Z`;
      const text = deadline(value, locale, "UTC", 12);
      a.doesNotMatch(text, /[\u00a0\u202f]/);
      a.match(text, hour < "12" ? /a\. m\. UTC$/ : /p\. m\. UTC$/);
      a.ok(deadline(value, locale, "UTC", 24).endsWith(`${hour}:01 UTC`));
    }
  }
});
