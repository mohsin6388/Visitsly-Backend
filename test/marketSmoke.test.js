/* eslint-disable no-console */
/**
 * Market smoke test (no database).
 *   - market lookup: IN, AE, unknown -> IN
 *   - pricing env override: PRICE_AED_* badalne par price badle, IN same
 *   - phone: purane IN inputs same output + AE formats
 *   node --test test/marketSmoke.test.js
 */
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");

const ROOT = path.join(__dirname, "..");
process.chdir(ROOT);
const load = (m) => require(path.join(ROOT, m));

// ---------- 1) market lookup ----------
test("market: IN, AE, unknown -> IN", () => {
  const { getMarket, DEFAULT_MARKET } = load("src/config/markets");
  assert.strictEqual(DEFAULT_MARKET, "IN");
  assert.strictEqual(getMarket("IN").currency, "INR");
  assert.strictEqual(getMarket("IN").timezone, "Asia/Kolkata");
  assert.strictEqual(getMarket("AE").currency, "AED");
  assert.strictEqual(getMarket("ae").code, "AE"); // chhota/bada case
  assert.strictEqual(getMarket("AE").timezone, "Asia/Dubai");
  for (const unknown of ["US", "ZZ", "", "  ", null, undefined]) {
    assert.strictEqual(getMarket(unknown).code, "IN", `unknown=${unknown}`);
  }
});

// ---------- 2) pricing env override ----------
function freshPricing(env) {
  const key = require.resolve(path.join(ROOT, "src/config/pricing"));
  const saved = {};
  for (const [k, v] of Object.entries(env)) {
    saved[k] = process.env[k];
    process.env[k] = v;
  }
  delete require.cache[key];
  const pricing = require(key);
  const restore = () => {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    delete require.cache[key];
  };
  return { pricing, restore };
}

test("pricing: defaults (IN 7999 + 18% GST, AED 499)", () => {
  const { pricing, restore } = freshPricing({});
  try {
    assert.strictEqual(pricing.planPrice("growth", "INR").monthly, 7999);
    assert.strictEqual(pricing.taxRate("INR"), 0.18);
    assert.strictEqual(pricing.planPrice("growth", "AED").monthly, 499);
  } finally {
    restore();
  }
});

test("pricing: PRICE_AED_* env badalne par AED price badle, INR same", () => {
  const { pricing, restore } = freshPricing({
    PRICE_AED_GROWTH_MONTHLY: "555",
    PRICE_AED_ADDON_EXTRA_USER: "40",
  });
  try {
    assert.strictEqual(pricing.planPrice("growth", "AED").monthly, 555);
    assert.strictEqual(pricing.planPrice("growth", "AED").annual, 5550); // 555 x 10 months
    assert.strictEqual(pricing.addonPrice("extraUser", "AED"), 40);
    // INR par koi asar nahi
    assert.strictEqual(pricing.planPrice("growth", "INR").monthly, 7999);
    assert.strictEqual(pricing.taxRate("INR"), 0.18);
  } finally {
    restore();
  }
});

test("pricing: galat env value -> default price (crash nahi)", () => {
  const { pricing, restore } = freshPricing({
    PRICE_AED_GROWTH_MONTHLY: "abc",
  });
  try {
    assert.strictEqual(pricing.planPrice("growth", "AED").monthly, 499);
  } finally {
    restore();
  }
});

// ---------- 3) phone normalization (leadCapture.normalizePhone) ----------
const { normalizePhone } = load("src/services/leads/leadCapture");

// Purana function, copy: IN / missing / unknown country par output isse barabar hona chahiye.
function oldNormalizePhone(raw) {
  if (!raw) return null;
  let digits = String(raw).replace(/[^\d]/g, "");
  if (digits.startsWith("0") && digits.length === 11) digits = digits.slice(1);
  if (digits.length === 10) digits = `91${digits}`;
  if (digits.length < 10 || digits.length > 15) return null;
  return digits;
}

const OLD_CORRECT_INPUTS = [
  "9876543210",
  "+91 98765 43210",
  "919876543210",
  "+91-98765-43210",
  "09876543210",
  "6123456789",
  "+971501234567",
  "971501234567",
  "+14155552671",
  "12345",
  "",
  null,
  undefined,
];

test("phone: purane sahi inputs par output bilkul same (har org type)", () => {
  const orgs = [
    undefined,
    null,
    {},
    { country: "IN" },
    { country: "US" },
    { country: "AE" },
  ];
  for (const input of OLD_CORRECT_INPUTS) {
    for (const org of orgs) {
      assert.strictEqual(
        normalizePhone(input, org),
        oldNormalizePhone(input),
        `input=${input} org=${JSON.stringify(org)}`,
      );
    }
  }
});

test("phone: IN org par har input purane jaisa (05xxxxxxxx, 5xxxxxxxx, 00971 bhi)", () => {
  for (const input of ["0501234567", "501234567", "00971501234567"]) {
    for (const org of [undefined, {}, { country: "IN" }]) {
      assert.strictEqual(
        normalizePhone(input, org),
        oldNormalizePhone(input),
        input,
      );
    }
  }
});

test("phone: AE org par UAE formats -> 971501234567", () => {
  const ae = { country: "AE" };
  for (const input of [
    "0501234567",
    "050 123 4567",
    "501234567",
    "00971501234567",
    "00971 50 123 4567",
    "+971501234567",
  ]) {
    assert.strictEqual(normalizePhone(input, ae), "971501234567", input);
  }
  // AE org par Indian number abhi bhi Indian hi rahe
  assert.strictEqual(normalizePhone("9876543210", ae), "919876543210");
  // galat UAE number -> null
  assert.strictEqual(normalizePhone("00971123", ae), null);
});
