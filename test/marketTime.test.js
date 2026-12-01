/* eslint-disable no-console */
/**
 * Market time test (no database).
 * IN / missing org  => purane `+330*60000` logic se bilkul same output.
 * AE (Asia/Dubai)   => +04:00 aur date boundary sahi.
 *   node --test test/marketTime.test.js
 */
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");

const orgTime = require(path.join(__dirname, "..", "src", "utils", "time"));

// Purana logic (jaisa repo me pehle likha tha)
const IST = 330 * 60000;
const old = {
  dateKey: (t, n = 0) =>
    new Date(t + IST + n * 86400000).toISOString().slice(0, 10),
  monthKey: (t) => new Date(t + IST).toISOString().slice(0, 7),
  hour: (t) => new Date(t + IST).getUTCHours(),
  weekday: (t) => new Date(t + IST).getUTCDay(),
  dayStart: (t) => new Date(`${old.dateKey(t)}T00:00:00+05:30`),
};

const STAMPS = [
  "2026-02-28T18:29:59Z", // Feb 28 23:59:59 IST (mahine ka aakhri second)
  "2026-02-28T18:30:00Z", // Mar 1 00:00:00 IST
  "2026-12-31T18:29:59Z", // saal ka aakhri second IST
  "2026-12-31T18:30:00Z", // 1 Jan 2027 00:00 IST
  "2024-02-29T00:00:00Z", // leap day
  "2024-02-28T18:30:00Z", // leap day 00:00 IST
  "2024-02-29T18:29:59Z", // leap day ka aakhri second IST
  "2024-02-29T18:30:00Z", // 1 Mar 2024 IST
  "2026-01-01T00:00:00Z",
  "2026-03-31T18:29:59Z",
  "2026-03-31T18:30:00Z", // 1 Apr IST
  "2025-12-31T18:30:00Z", // 1 Jan 2026 IST
  "2026-06-15T12:00:00Z",
  "2026-11-30T00:00:00Z",
  "2026-11-30T18:30:00Z", // 1 Dec IST
  "2027-01-01T00:00:00Z",
  "2100-02-28T18:30:00Z", // 2100 leap year nahi hai
  "2000-02-29T18:29:59Z", // 2000 leap year hai
  "1970-01-01T00:00:00Z",
  "2026-07-04T23:59:59Z",
];

const TZ_IN_CASES = [
  ["tzOf({})", orgTime.tzOf({})],
  ["tzOf(null)", orgTime.tzOf(null)],
  ["tzOf({country:'IN'})", orgTime.tzOf({ country: "IN" })],
  ["Asia/Kolkata", "Asia/Kolkata"],
];

test("tzOf: IN / missing / unknown country => Asia/Kolkata", () => {
  for (const [, tz] of TZ_IN_CASES) assert.strictEqual(tz, "Asia/Kolkata");
  assert.strictEqual(orgTime.tzOf({ country: "US" }), "Asia/Kolkata");
});

for (const iso of STAMPS) {
  test(`IN same as old logic: ${iso}`, () => {
    const t = Date.parse(iso);
    for (const [label, tz] of TZ_IN_CASES) {
      const m = (what) => `${what} (${label}) @ ${iso}`;
      assert.strictEqual(
        orgTime.dateKey(tz, 0, t),
        old.dateKey(t),
        m("dateKey"),
      );
      for (const n of [1, -1, 2, 7, -30]) {
        assert.strictEqual(
          orgTime.dateKey(tz, n, t),
          old.dateKey(t, n),
          m(`dateKey(${n})`),
        );
      }
      assert.strictEqual(
        orgTime.monthKey(tz, t),
        old.monthKey(t),
        m("monthKey"),
      );
      assert.strictEqual(orgTime.hour(tz, t), old.hour(t), m("hour"));
      assert.strictEqual(orgTime.weekday(tz, t), old.weekday(t), m("weekday"));
      assert.strictEqual(
        orgTime.dayStart(tz, t).getTime(),
        old.dayStart(t).getTime(),
        m("dayStart"),
      );
    }
  });
}

test("IN: offsetMinutes = 330, offsetString = +05:30", () => {
  assert.strictEqual(orgTime.offsetMinutes("Asia/Kolkata"), 330);
  assert.strictEqual(orgTime.offsetString("Asia/Kolkata"), "+05:30");
  assert.strictEqual(orgTime.localeOf({}), "en-IN");
});

test("AE: tz Asia/Dubai, offset +04:00 (240 min), locale en-AE", () => {
  assert.strictEqual(orgTime.tzOf({ country: "AE" }), "Asia/Dubai");
  assert.strictEqual(orgTime.offsetMinutes("Asia/Dubai"), 240);
  assert.strictEqual(orgTime.offsetString("Asia/Dubai"), "+04:00");
  assert.strictEqual(orgTime.localeOf({ country: "AE" }), "en-AE");
});

test("AE: date 20:00Z par badalti hai (IN me 18:30Z par)", () => {
  const before = Date.parse("2026-02-28T19:59:59Z");
  const after = Date.parse("2026-02-28T20:00:00Z");
  assert.strictEqual(orgTime.dateKey("Asia/Dubai", 0, before), "2026-02-28");
  assert.strictEqual(orgTime.dateKey("Asia/Dubai", 0, after), "2026-03-01");
  // usi waqt India me pehle hi 1 March ho chuka hota hai
  assert.strictEqual(orgTime.dateKey("Asia/Kolkata", 0, before), "2026-03-01");
});

test("AE: saal ki boundary (monthKey, hour, dayStart, weekday)", () => {
  const t = Date.parse("2026-12-31T20:00:00Z"); // 1 Jan 2027 00:00 Dubai (Friday)
  assert.strictEqual(orgTime.monthKey("Asia/Dubai", t), "2027-01");
  assert.strictEqual(orgTime.hour("Asia/Dubai", t), 0);
  assert.strictEqual(orgTime.weekday("Asia/Dubai", t), 5);
  assert.strictEqual(
    orgTime.dayStart("Asia/Dubai", t).toISOString(),
    "2026-12-31T20:00:00.000Z",
  );
  const t2 = Date.parse("2026-12-31T19:59:59Z"); // Dubai me abhi 31 Dec
  assert.strictEqual(orgTime.monthKey("Asia/Dubai", t2), "2026-12");
  assert.strictEqual(orgTime.dateKey("Asia/Dubai", 1, t2), "2027-01-01");
});
