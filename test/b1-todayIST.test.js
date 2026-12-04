const test = require("node:test");
const assert = require("node:assert");
const { todayIST } = require("../src/services/queue/outboundQueue");

// 2026-03-01 19:00 UTC = 2026-03-02 00:30 IST = 2026-03-01 23:00 Dubai
// Is time par IST aur Dubai ki date alag hoti hai, isliye tz fix pakda jata hai.
const FIXED = Date.parse("2026-03-01T19:00:00Z");

function withFixedNow(fn) {
  const RealDate = Date;
  global.Date = class extends RealDate {
    constructor(...args) {
      if (args.length) super(...args);
      else super(FIXED);
    }
    static now() {
      return FIXED;
    }
  };
  try {
    return fn();
  } finally {
    global.Date = RealDate;
  }
}

test("IN org: no tz argument does not throw and uses IST", () => {
  assert.strictEqual(
    withFixedNow(() => todayIST()),
    "2026-03-02",
  );
});

test("IN org: explicit Asia/Kolkata gives the IST date", () => {
  assert.strictEqual(
    withFixedNow(() => todayIST("Asia/Kolkata")),
    "2026-03-02",
  );
});

test("AE org: Asia/Dubai gives the Gulf date", () => {
  assert.strictEqual(
    withFixedNow(() => todayIST("Asia/Dubai")),
    "2026-03-01",
  );
});
