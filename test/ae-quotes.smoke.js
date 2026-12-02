/* eslint-disable no-console */
/**
 * AE cost sheet + IN quote regression smoke test (additive) — NO database, nakli data.
 *   node test/ae-quotes.smoke.js
 *
 * Covers:
 *   1) IN quote: computeTotals / planWithAmounts ke numbers (haath se nikaale hue) + PDF text snapshot.
 *      Snapshot file: test/fixtures/in-quote-golden.json
 *      Naya snapshot banana ho (jaise jaan boojh kar IN PDF badla): UPDATE_GOLDEN=1 node test/ae-quotes.smoke.js
 *   2) AE cost sheet (computeAeSheet) ke numbers: off-plan, resale, developer-pays, discount/items, defaults.
 *   3) AE PDF me AED hai, IN ke GST / Stamp duty / "Rs." nahi.
 * Fee numbers sirf test ke liye nakli hain. Legal / fee logic: verify with DLD / local counsel.
 */
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const ROOT = path.resolve(__dirname, "..");
process.chdir(ROOT);
const R = (p) => require(path.join(ROOT, "src", p));

// PDF text ko test me padhne ke liye compression band (sirf test; production code same).
const PDFKit = require("pdfkit");
class NoCompress extends PDFKit {
  constructor(o = {}) {
    super({ ...o, compress: false });
  }
}
require.cache[require.resolve("pdfkit")].exports = NoCompress;
const pdfText = (buf) => {
  const raw = buf.toString("latin1");
  const hex = (x) =>
    [...x.matchAll(/<([0-9a-fA-F]+)>/g)]
      .map((m) => Buffer.from(m[1], "hex").toString("latin1"))
      .join("");
  const out = [];
  for (const m of raw.matchAll(/\[([^\]]*)\]\s*TJ/g)) out.push(hex(m[1]));
  for (const m of raw.matchAll(/(<[0-9a-fA-F]+>)\s*Tj/g)) out.push(hex(m[1]));
  return out.join("\n");
};

function renderToText(fn) {
  const { PassThrough } = require("stream");
  const stream = new PassThrough();
  const chunks = [];
  stream.on("data", (c) => chunks.push(c));
  return new Promise((resolve, reject) => {
    stream.on("end", () => resolve(pdfText(Buffer.concat(chunks))));
    stream.on("error", reject);
    try {
      fn(stream);
    } catch (e) {
      reject(e);
    }
  });
}

let passed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    console.error(`  ✗ ${name}\n`, err);
    process.exitCode = 1;
  }
}

(async () => {
  const Q = R("services/quotes/quoteService");

  // ---------------- 1) IN quote: pehle / baad same ----------------
  console.log("\nIN quote (unchanged)");

  const IN_PRICING = {
    ratePerSqft: 6000,
    items: [
      { label: "Parking", amount: 300000, taxable: true },
      { label: "Club", amount: 100000, taxable: false },
    ],
    discount: 200000,
    gstPct: 5,
    stampDutyPct: 6,
    registrationPct: 1,
  };
  const IN_UNIT = { areaSqft: 1000 };
  const IN_PLAN = [
    { milestone: "Booking", pct: 10 },
    { milestone: "Slab", pct: 90 },
  ];

  await test("IN computeTotals: haath se nikaale numbers", () => {
    const t = Q.computeTotals(IN_PRICING, IN_UNIT);
    // base 6,000,000 + extras 400,000 - discount 200,000 = 6,200,000
    assert.strictEqual(t.base, 6000000);
    assert.strictEqual(t.extras, 400000);
    assert.strictEqual(t.discount, 200000);
    assert.strictEqual(t.agreementValue, 6200000);
    // GST: (6,000,000 + taxable 300,000 - 200,000) x 5% = 305,000
    assert.strictEqual(t.gst, 305000);
    assert.strictEqual(t.stampDuty, 372000); // 6% of 6,200,000
    assert.strictEqual(t.registration, 62000); // 1% of 6,200,000
    assert.strictEqual(t.grandTotal, 6939000);
  });

  await test("IN planWithAmounts: haath se nikaale numbers", () => {
    const t = Q.computeTotals(IN_PRICING, IN_UNIT);
    const plan = Q.planWithAmounts(IN_PLAN, t);
    // (agreement 6,200,000 + gst 305,000) = 6,505,000
    assert.deepStrictEqual(
      plan.map((p) => p.amount),
      [650500, 5854500],
    );
  });

  await test("IN money(): 'Rs.' format same", () => {
    assert.strictEqual(Q.money(6939000), "Rs. 69,39,000");
    assert.strictEqual(Q.money(-5000), "- Rs. 5,000");
  });

  await test("IN computeTotals: AE function chalane se IN par asar nahi", () => {
    const before = JSON.stringify(Q.computeTotals(IN_PRICING, IN_UNIT));
    Q.computeAeSheet(IN_PRICING, IN_UNIT, {}, {});
    const after = JSON.stringify(Q.computeTotals(IN_PRICING, IN_UNIT));
    assert.strictEqual(after, before);
    assert.strictEqual(IN_PRICING.gstPct, 5); // input object badla nahi
  });

  const inQuote = () => {
    const totals = Q.computeTotals(IN_PRICING, IN_UNIT);
    return {
      number: "Q-2026-0001",
      project: "Test Heights",
      customer: { name: "Test Customer" },
      unit: { ...IN_UNIT, tower: "A", unitNo: "1203" },
      pricing: IN_PRICING,
      totals,
      paymentPlan: Q.planWithAmounts(IN_PLAN, totals),
      createdAt: "2026-01-15T10:00:00.000Z",
      validTill: "2026-02-15T10:00:00.000Z",
      notes: "Test note",
    };
  };
  const company = { name: "Test Realty", city: "Pune", phone: "+910000000000" };

  await test("IN quote PDF text snapshot same", async () => {
    const text = await renderToText((s) => Q.renderPdf(inQuote(), company, s));
    const goldenFile = path.join(__dirname, "fixtures", "in-quote-golden.json");
    if (process.env.UPDATE_GOLDEN === "1" || !fs.existsSync(goldenFile)) {
      fs.writeFileSync(
        goldenFile,
        JSON.stringify({ text }, null, 2) + "\n",
        "utf8",
      );
      console.log("    (snapshot likha: test/fixtures/in-quote-golden.json)");
      return;
    }
    const golden = JSON.parse(fs.readFileSync(goldenFile, "utf8"));
    assert.strictEqual(text, golden.text, "IN quote PDF ka text badal gaya");
    assert.ok(text.includes("Rs. 69,39,000"), "grand total missing");
    assert.ok(/GST/.test(text) && /Stamp duty/.test(text));
  });

  // ---------------- 2) AE cost sheet numbers ----------------
  console.log("\nAE cost sheet (computeAeSheet)");

  const ENV = {
    DLD_FEE_PCT: "4",
    DLD_ADMIN_FEE: "540",
    OQOOD_FEE: "5000",
    TRUSTEE_FEE: "4000",
    AGENT_COMMISSION_PCT: "2",
    COMMISSION_VAT_PCT: "5",
  };
  const AE_PRICING = {
    ratePerSqft: 1500,
    gstPct: 5,
    stampDutyPct: 6,
    registrationPct: 1,
  };
  const AE_UNIT = { areaSqft: 1000 }; // price = 1,500,000
  const line = (r, key) => r.ae.calc.lines.find((l) => l.key === key);

  await test("off-plan: price + buyer fees + grand total", () => {
    const r = Q.computeAeSheet(
      AE_PRICING,
      AE_UNIT,
      { saleType: "offplan" },
      ENV,
    );
    assert.strictEqual(r.ae.calc.price, 1500000);
    assert.strictEqual(line(r, "dld").amount, 60000); // 4%
    assert.strictEqual(line(r, "dldAdmin").amount, 540);
    assert.strictEqual(line(r, "oqood").amount, 5000);
    assert.strictEqual(line(r, "trustee"), undefined); // off-plan me trustee nahi
    assert.strictEqual(line(r, "commission").amount, 30000); // 2%
    assert.strictEqual(line(r, "commissionVat").amount, 1500); // 5% of 30,000
    assert.strictEqual(r.ae.calc.buyerFeesTotal, 97040);
    assert.strictEqual(r.ae.calc.developerPaidTotal, 0);
    assert.strictEqual(r.ae.calc.grandTotal, 1597040);
    assert.strictEqual(r.totals.grandTotal, 1597040);
  });

  await test("IN ke tax AE sheet me zero (GST / stamp duty / registration)", () => {
    const r = Q.computeAeSheet(AE_PRICING, AE_UNIT, {}, ENV);
    assert.strictEqual(r.totals.gst, 0);
    assert.strictEqual(r.totals.stampDuty, 0);
    assert.strictEqual(r.totals.registration, 0);
    assert.strictEqual(r.ae.currency, "AED");
    assert.strictEqual(r.ae.indicative, true);
    assert.strictEqual(AE_PRICING.gstPct, 5); // input object badla nahi
  });

  await test("resale: Oqood nahi, trustee fee", () => {
    const r = Q.computeAeSheet(
      AE_PRICING,
      AE_UNIT,
      { saleType: "resale" },
      ENV,
    );
    assert.strictEqual(line(r, "oqood"), undefined);
    assert.strictEqual(line(r, "trustee").amount, 4000);
    assert.strictEqual(r.ae.calc.buyerFeesTotal, 96040);
    assert.strictEqual(r.ae.calc.grandTotal, 1596040);
  });

  await test("developerPaysDld: DLD buyer total se bahar", () => {
    const r = Q.computeAeSheet(
      AE_PRICING,
      AE_UNIT,
      { developerPaysDld: true },
      ENV,
    );
    assert.strictEqual(line(r, "dld").paidBy, "developer");
    assert.strictEqual(r.ae.calc.developerPaidTotal, 60000);
    assert.strictEqual(r.ae.calc.buyerFeesTotal, 37040);
    assert.strictEqual(r.ae.calc.grandTotal, 1537040);
  });

  await test("developerPaysCommission: commission + VAT developer par", () => {
    const r = Q.computeAeSheet(
      AE_PRICING,
      AE_UNIT,
      { developerPaysCommission: true },
      ENV,
    );
    assert.strictEqual(line(r, "commission").paidBy, "developer");
    assert.strictEqual(line(r, "commissionVat").paidBy, "developer");
    assert.strictEqual(r.ae.calc.developerPaidTotal, 31500);
    assert.strictEqual(r.ae.calc.buyerFeesTotal, 65540);
    assert.strictEqual(r.ae.calc.grandTotal, 1565540);
  });

  await test("items + discount price me; fees naye price par", () => {
    const r = Q.computeAeSheet(
      {
        ...AE_PRICING,
        items: [{ label: "Parking", amount: 50000 }],
        discount: 100000,
      },
      AE_UNIT,
      {},
      ENV,
    );
    // 1,500,000 + 50,000 - 100,000 = 1,450,000
    assert.strictEqual(r.ae.calc.price, 1450000);
    assert.strictEqual(line(r, "dld").amount, 58000);
    assert.strictEqual(line(r, "commission").amount, 29000);
    assert.strictEqual(line(r, "commissionVat").amount, 1450);
  });

  await test("env khali: defaults (DLD 4%, commission 2%, VAT 5%), zero fixed fees dikhte nahi", () => {
    const r = Q.computeAeSheet(AE_PRICING, AE_UNIT, {}, {});
    assert.strictEqual(line(r, "dld").amount, 60000);
    assert.strictEqual(line(r, "commission").amount, 30000);
    assert.strictEqual(line(r, "commissionVat").amount, 1500);
    assert.strictEqual(line(r, "dldAdmin"), undefined);
    assert.strictEqual(line(r, "oqood"), undefined);
    assert.strictEqual(r.ae.calc.grandTotal, 1500000 + 60000 + 30000 + 1500);
  });

  await test("galat env value (abc / negative) -> default par fallback", () => {
    const cfg = Q.aeFeeConfig({
      DLD_FEE_PCT: "abc",
      AGENT_COMMISSION_PCT: "-3",
    });
    assert.strictEqual(cfg.dldFeePct, 4);
    assert.strictEqual(cfg.commissionPct, 2);
  });

  await test("escrow note: off-plan default ON, option false to None", () => {
    const on = Q.computeAeSheet(AE_PRICING, AE_UNIT, {}, ENV);
    assert.ok(on.ae.escrowNote && /escrow/i.test(on.ae.escrowNote));
    const off = Q.computeAeSheet(
      AE_PRICING,
      AE_UNIT,
      { escrowNote: false },
      ENV,
    );
    assert.strictEqual(off.ae.escrowNote, null);
  });

  // ---------------- 3) AE PDF ----------------
  console.log("\nAE quote PDF");

  await test("AE PDF: AED + DLD hai; GST / Stamp duty / 'Rs.' nahi", async () => {
    const r = Q.computeAeSheet(AE_PRICING, AE_UNIT, {}, ENV);
    const quote = {
      number: "Q-2026-0002",
      project: "Marina Test Tower",
      customer: { name: "Test Buyer" },
      unit: { ...AE_UNIT, unitNo: "2101" },
      pricing: r.pricing,
      totals: r.totals,
      ae: r.ae,
      paymentPlan: [],
      createdAt: "2026-01-15T10:00:00.000Z",
      validTill: "2026-02-15T10:00:00.000Z",
    };
    const text = await renderToText((s) =>
      Q.renderAePdf(quote, { name: "Test Realty LLC", city: "Dubai" }, s),
    );
    assert.ok(/AED/.test(text), "AED missing");
    assert.ok(/DLD/.test(text), "DLD missing");
    assert.ok(!/GST/.test(text), "GST nahi hona chahiye");
    assert.ok(!/Stamp duty/i.test(text), "Stamp duty nahi hona chahiye");
    assert.ok(!/Rs\./.test(text), "'Rs.' nahi hona chahiye");
  });

  console.log(
    `\n${passed} passed${process.exitCode ? ", FAILURES above" : ""}`,
  );
})();
