// B4 org timezone: India output must equal the OLD output. Run: node tests/b4-timezone.test.js
const assert = require("assert");
const orgTime = require("../src/utils/time");

const IN_ORGS = [
  null,
  undefined,
  {},
  { country: "IN" },
  { country: "IN", timezone: "Asia/Kolkata" },
];

// ---- OLD formulas (copied from the code before B4) ----
const oldDay = (at, off = 0) =>
  new Date(at + 330 * 60000 + off * 86400000).toISOString().slice(0, 10);
const oldHour = (at) => new Date(at + 330 * 60000).getUTCHours();
const oldVisitDate = (d, t) => new Date(`${d}T${t}:00+05:30`);
const oldRangeStart = (d) => new Date(`${d}T00:00:00+05:30`);
const oldRangeEnd = (d) => new Date(`${d}T23:59:59.999+05:30`);
const oldCampaign = (startDate, sendTime) =>
  new Date(`${startDate}T${sendTime || "10:00"}:00+05:30`);

// ---- NEW expressions (same as in the edited files) ----
const newRangeStart = (tz, d) => orgTime.atLocal(tz, d);
const newRangeEnd = (tz, d) =>
  new Date(orgTime.atLocal(tz, d, "23:59").getTime() + 59999);

const same = (a, b, msg) =>
  assert.strictEqual(
    String(a && a.getTime ? a.getTime() : a),
    String(b && b.getTime ? b.getTime() : b),
    msg,
  );

let n = 0;
for (const org of IN_ORGS) {
  const tz = orgTime.tzOf(org);
  assert.strictEqual(tz, "Asia/Kolkata");
  // every 37 min across 2026 plus year-end boundaries
  const start = Date.UTC(2025, 11, 30),
    end = Date.UTC(2027, 0, 3);
  for (let at = start; at < end; at += 37 * 60000) {
    for (const off of [-30, -1, 0, 1, 2, 31]) {
      same(orgTime.dateKey(tz, off, at), oldDay(at, off), "day");
      n++;
    }
    assert.strictEqual(orgTime.hour(tz, at), oldHour(at), "hour");
    n++;
  }
  for (const [d, t] of [
    ["2026-12-05", "10:00"],
    ["2026-02-28", "23:59"],
    ["2026-03-29", "00:00"],
    ["2028-02-29", "09:30"],
    ["bad", "10:00"],
    ["2026-12-05", "xx"],
    ["", ""],
  ]) {
    same(orgTime.atLocal(tz, d, t), oldVisitDate(d, t), `visitDate ${d} ${t}`);
    n++;
  }
  for (const d of ["2026-01-01", "2026-12-31", "2026-02-28"]) {
    same(newRangeStart(tz, d), oldRangeStart(d), "range start");
    same(newRangeEnd(tz, d), oldRangeEnd(d), "range end");
    n += 2;
  }
  for (const [d, t] of [
    ["2026-12-05", "10:00"],
    ["2026-12-05", undefined],
    ["2026-12-05", ""],
    ["bad", "10:00"],
  ]) {
    same(
      orgTime.atLocal(tz, String(d), t || "10:00"),
      oldCampaign(d, t),
      "campaignStartsAt",
    );
    n++;
  }
}

// ---- Dubai sanity ----
const dxb = orgTime.tzOf({ country: "AE" });
assert.strictEqual(dxb, "Asia/Dubai");
assert.strictEqual(
  orgTime.tzOf({ country: "AE", timezone: "Asia/Dubai" }),
  "Asia/Dubai",
);
assert.strictEqual(orgTime.offsetString(dxb), "+04:00");
same(
  orgTime.atLocal(dxb, "2026-12-05", "10:00"),
  new Date("2026-12-05T06:00:00Z"),
  "dubai visit",
);
const at = Date.UTC(2026, 11, 4, 19, 30); // 23:30 Dubai (4 Dec), 01:00 IST (5 Dec)
assert.strictEqual(orgTime.dateKey(dxb, 0, at), "2026-12-04");
assert.strictEqual(orgTime.dateKey("Asia/Kolkata", 0, at), "2026-12-05");
assert.strictEqual(orgTime.hour(dxb, at), 23);
same(
  newRangeStart(dxb, "2026-12-05"),
  new Date("2026-12-04T20:00:00Z"),
  "dubai range start",
);
same(
  newRangeEnd(dxb, "2026-12-05"),
  new Date("2026-12-05T19:59:59.999Z"),
  "dubai range end",
);

console.log(`OK: ${n} India equality checks + Dubai checks passed`);
