/* eslint-disable no-console */
/**
 * AE invoices smoke test (additive) — NO database (in-memory stand-in).
 *   node test/ae-invoices.smoke.js
 *
 * Covers: INR PDF text unchanged, AE tax modes (vat / reverse_charge / none, bad env -> vat,
 * reverse_charge without buyer TRN -> vat), AE vs IN numbering use separate counters,
 * AE invoice e-mail (AED + VAT). Legal logic: verify with local tax advisor.
 */
const path = require("path");
const assert = require("assert");

const ROOT = path.resolve(__dirname, "..");
process.chdir(ROOT);
process.env.SAAS_MODE = "true";
process.env.BREVO_API_KEY = "test-key";
process.env.BREVO_FROM_EMAIL = "noreply@example.com";
process.env.INVOICE_PREFIX = "VIS";
process.env.INVOICE_GSTIN = "27ABCDE1234F1Z5";
process.env.INVOICE_TRN = "100999999900003";
process.env.INVOICE_COMPANY_NAME = "Visitsly Test Co";
process.env.TAX_RATE_AED = "0.05";
delete process.env.AE_TAX_MODE;
const R = (p) => require(path.join(ROOT, p));
const mongoose = require("mongoose");
mongoose.set("bufferCommands", false);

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
  for (const m of raw.matchAll(/\[([^\]]*)\]\s*TJ/g)) out.push(hex(m[1])); // kerning pieces of one run -> one string
  for (const m of raw.matchAll(/(<[0-9a-fA-F]+>)\s*Tj/g)) out.push(hex(m[1]));
  return out.join("\n");
};

const axios = require("axios");
const posted = [];
const realCreate = axios.create.bind(axios);
axios.create = (...a) => {
  const inst = realCreate(...a);
  inst.post = async (url, body) => {
    posted.push(body);
    return { data: { messageId: `m${posted.length}` } };
  };
  return inst;
};

const { createFake } = R("test/helpers/fakeMongo");
const Invoice = R("src/models/Invoice");
const Counter = R("src/models/Counter");
const Organization = R("src/models/Organization");
const User = R("src/models/User");
const invoices = createFake({
  defaults: () => ({ status: "paid", emailAttempts: 0 }),
});
const counters = createFake();
const orgs = createFake();
const users = createFake();
invoices.install(Invoice);
counters.install(Counter);
orgs.install(Organization);
users.install(User);

const invoiceService = R("src/services/billing/invoiceService");
const { buildInvoicePdf } = R("src/services/billing/invoicePdf");

let pass = 0;
const t = async (name, fn) => {
  try {
    await fn();
    pass += 1;
    console.log("  ok  ", name);
  } catch (e) {
    console.log("  FAIL", name, "\n      ", e.stack || e.message);
    process.exitCode = 1;
  }
};
const settle = (ms = 250) => new Promise((r) => setTimeout(r, ms));
const reset = () => {
  [invoices, counters, orgs, users].forEach((f) => {
    f.docs.length = 0;
  });
  posted.length = 0;
};
const hexId = () => require("crypto").randomBytes(12).toString("hex");
const seedOrg = (over = {}) =>
  orgs.seed({
    _id: "orgIN",
    name: "ABC Realty",
    gstin: "27AAAAA0000A1Z5",
    billingEmail: "owner@abc.in",
    ownerUserId: "u1",
    city: "Pune",
    country: "IN",
    addonGrants: [],
    ...over,
  });
const seedAE = (over = {}) =>
  orgs.seed({
    _id: "orgAE",
    name: "Gulf Homes",
    taxId: "100123456700003",
    billingEmail: "owner@gulf.ae",
    ownerUserId: "u2",
    city: "Dubai",
    country: "AE",
    addonGrants: [],
    ...over,
  });
const seedInv = (over = {}) =>
  invoices.seed({
    _id: hexId(),
    orgId: "orgIN",
    kind: "addon",
    status: "paid",
    amount: 826,
    currency: "INR",
    addon: { key: "voiceMinute", quantity: 100 },
    description: "AI voice calling x 100",
    paidAt: new Date("2026-11-25T08:00:00Z"),
    createdAt: new Date("2026-11-25T08:00:00Z"),
    ...over,
  });
const aedInv = (over = {}) =>
  seedInv({ orgId: "orgAE", amount: 524.95, currency: "AED", ...over });
const setMode = (m) => {
  if (m === undefined) delete process.env.AE_TAX_MODE;
  else process.env.AE_TAX_MODE = m;
};

(async () => {
  console.log("INR PDF (India same)");
  await t(
    "INR PDF text: Tax Invoice, GSTIN, GST (18%), Rs. - and no AE words",
    async () => {
      const inv = {
        status: "paid",
        invoiceNumber: "VIS-2026-27-000001",
        amount: 826,
        currency: "INR",
        taxRate: 0.18,
        subtotal: 700,
        taxAmount: 126,
        kind: "addon",
        addon: { key: "voiceMinute", quantity: 100 },
        description: "AI voice calling x 100",
        paidAt: new Date("2026-11-25T08:00:00Z"),
        billedTo: {
          name: "ABC Realty",
          gstin: "27AAAAA0000A1Z5",
          email: "a@b.in",
        },
      };
      const txt = pdfText(await buildInvoicePdf(inv, invoiceService.issuer()));
      for (const want of [
        "TAX INVOICE",
        "GSTIN: 27ABCDE1234F1Z5",
        "GSTIN: 27AAAAA0000A1Z5",
        "GST (18%)",
        "Rs. 700",
        "Rs. 826",
        "VIS-2026-27-000001",
      ])
        assert.ok(
          txt.toUpperCase().includes(want.toUpperCase()),
          `missing: ${want}\n${txt}`,
        );
      for (const bad of ["TRN", "VAT", "AED"])
        assert.ok(!txt.includes(bad), `unexpected ${bad}`);
    },
  );

  console.log("AE tax modes");
  await t("default / missing / wrong AE_TAX_MODE -> vat", async () => {
    for (const m of [undefined, "", "junk", "VAT"]) {
      setMode(m);
      assert.strictEqual(invoiceService.aeTaxMode(), "vat");
    }
  });
  await t(
    "vat: 524.95 AED = 499.95 + 25 (5%), taxMode vat, PDF shows TRN + VAT (5%)",
    async () => {
      setMode("vat");
      reset();
      seedAE();
      const inv = aedInv();
      const doc = await invoiceService.finalizePaid(inv._id);
      assert.deepStrictEqual(
        [doc.taxRate, doc.subtotal, doc.taxAmount, doc.taxMode],
        [0.05, 499.95, 25, "vat"],
      );
      assert.strictEqual(doc.billedTo.taxIdLabel, "TRN");
      const txt = pdfText(await buildInvoicePdf(doc, invoiceService.issuer()));
      assert.ok(
        txt.includes("TRN: 100999999900003") &&
          txt.includes("TRN: 100123456700003") &&
          txt.includes("VAT (5%)"),
        txt,
      );
    },
  );
  await t(
    "reverse_charge + buyer TRN: tax 0, taxMode reverse_charge",
    async () => {
      setMode("reverse_charge");
      reset();
      seedAE();
      const inv = aedInv();
      const doc = await invoiceService.finalizePaid(inv._id);
      assert.deepStrictEqual(
        [doc.taxRate, doc.subtotal, doc.taxAmount, doc.taxMode],
        [0, 524.95, 0, "reverse_charge"],
      );
    },
  );
  await t(
    "reverse_charge but buyer has NO TRN: falls back to vat",
    async () => {
      setMode("reverse_charge");
      reset();
      seedAE({ taxId: "" });
      const inv = aedInv();
      const doc = await invoiceService.finalizePaid(inv._id);
      assert.deepStrictEqual(
        [doc.taxRate, doc.subtotal, doc.taxAmount, doc.taxMode],
        [0.05, 499.95, 25, "vat"],
      );
    },
  );
  await t("none: tax 0, taxMode none", async () => {
    setMode("none");
    reset();
    seedAE();
    const inv = aedInv();
    const doc = await invoiceService.finalizePaid(inv._id);
    assert.deepStrictEqual(
      [doc.taxRate, doc.subtotal, doc.taxAmount, doc.taxMode],
      [0, 524.95, 0, "none"],
    );
  });
  await t(
    "India invoices ignore AE_TAX_MODE (GST 18%, no taxMode field)",
    async () => {
      setMode("none");
      reset();
      seedOrg();
      const inv = seedInv();
      const doc = await invoiceService.finalizePaid(inv._id);
      assert.deepStrictEqual(
        [doc.taxRate, doc.subtotal, doc.taxAmount],
        [0.18, 700, 126],
      );
      assert.strictEqual(doc.taxMode, undefined);
      assert.deepStrictEqual(invoiceService.taxBreakup(9439, "INR"), {
        taxRate: 0.18,
        subtotal: 7999,
        taxAmount: 1440,
      });
    },
  );

  console.log("Numbering: AE vs IN");
  await t(
    "AE = PREFIX-YYYY-NNNNNN (own counter), IN = PREFIX-YYYY-YY-NNNNNN (own counter)",
    async () => {
      setMode("vat");
      reset();
      seedOrg();
      seedAE();
      const a1 = aedInv();
      const i1 = seedInv();
      const a2 = aedInv();
      const i2 = seedInv();
      assert.strictEqual(
        await invoiceService.ensureInvoiceNumber(a1._id),
        "VIS-2026-000001",
      );
      assert.strictEqual(
        await invoiceService.ensureInvoiceNumber(i1._id),
        "VIS-2026-27-000001",
      );
      assert.strictEqual(
        await invoiceService.ensureInvoiceNumber(a2._id),
        "VIS-2026-000002",
      );
      assert.strictEqual(
        await invoiceService.ensureInvoiceNumber(i2._id),
        "VIS-2026-27-000002",
      );
      assert.deepStrictEqual(counters.docs.map((c) => c._id).sort(), [
        "invoice:AE:VIS:2026",
        "invoice:VIS:2026-27",
      ]);
    },
  );
  await t(
    "AE year follows Dubai calendar year; India FY unchanged (31 Mar / 1 Apr)",
    async () => {
      setMode("vat");
      reset();
      seedOrg();
      seedAE();
      const ny = aedInv({ paidAt: new Date("2026-12-31T21:00:00Z") }); // 01:00 on 1 Jan 2027 in Dubai
      assert.strictEqual(
        await invoiceService.ensureInvoiceNumber(ny._id),
        "VIS-2027-000001",
      );
      const mar = seedInv({ paidAt: new Date("2026-03-31T10:00:00Z") });
      const apr = seedInv({ paidAt: new Date("2026-04-01T10:00:00Z") });
      assert.strictEqual(
        await invoiceService.ensureInvoiceNumber(mar._id),
        "VIS-2025-26-000001",
      );
      assert.strictEqual(
        await invoiceService.ensureInvoiceNumber(apr._id),
        "VIS-2026-27-000001",
      );
    },
  );
  await t("INVOICE_PREFIX_AE changes only the AE prefix", async () => {
    process.env.INVOICE_PREFIX_AE = "VAE";
    reset();
    seedOrg();
    seedAE();
    const a = aedInv();
    const i = seedInv();
    assert.strictEqual(
      await invoiceService.ensureInvoiceNumber(a._id),
      "VAE-2026-000001",
    );
    assert.strictEqual(
      await invoiceService.ensureInvoiceNumber(i._id),
      "VIS-2026-27-000001",
    );
    delete process.env.INVOICE_PREFIX_AE;
  });

  console.log("AE e-mail");
  await t(
    "AE invoice e-mail: AED, VAT rows; India e-mail still Rs.",
    async () => {
      setMode("vat");
      reset();
      seedOrg();
      seedAE();
      const a = aedInv();
      await invoiceService.onInvoicePaid(a._id);
      await settle();
      assert.strictEqual(posted.length, 1);
      const m = posted[0];
      assert.match(m.subject, /^Payment received: tax invoice VIS-2026-\d{6}$/);
      for (const want of [
        "AED 524.95",
        "VAT (5%): AED 25.00",
        "Subtotal (excl. VAT): AED 499.95",
      ])
        assert.ok(m.textContent.includes(want), want + "\n" + m.textContent);
      const i = seedInv();
      await invoiceService.onInvoicePaid(i._id);
      await settle();
      assert.strictEqual(posted.length, 2);
      assert.ok(
        posted[1].textContent.includes("Rs. 826") &&
          !posted[1].textContent.includes("VAT"),
      );
      assert.match(
        posted[1].subject,
        /^Payment received: invoice VIS-2026-27-\d{6}$/,
      );
    },
  );

  console.log("AE seller block (env)");
  await t(
    'issuer("AE") uses INVOICE_AE_*, falls back to INVOICE_*, no India PAN/GSTIN; India issuer() unchanged',
    async () => {
      process.env.INVOICE_PAN = "ABCDE1234F";
      process.env.INVOICE_SAC = "998314";
      process.env.INVOICE_ADDRESS = "Mumbai, India";
      const inIssuer = invoiceService.issuer();
      assert.deepStrictEqual(
        [
          inIssuer.name,
          inIssuer.gstin,
          inIssuer.pan,
          inIssuer.sac,
          inIssuer.address,
        ],
        [
          "Visitsly Test Co",
          "27ABCDE1234F1Z5",
          "ABCDE1234F",
          "998314",
          "Mumbai, India",
        ],
      );
      const fb = invoiceService.issuer("AE"); // INVOICE_AE_* set nahi -> purane INVOICE_*
      assert.deepStrictEqual(
        [fb.name, fb.taxId, fb.gstin, fb.pan, fb.sac],
        ["Visitsly Test Co", "100999999900003", "", "", ""],
      );
      process.env.INVOICE_AE_COMPANY_NAME = "Visitsly FZ-LLC";
      process.env.INVOICE_AE_TRN = "100777777700003";
      process.env.INVOICE_AE_ADDRESS = "Dubai Silicon Oasis";
      process.env.INVOICE_AE_EMAIL = "billing@visitsly.ae";
      process.env.INVOICE_AE_PHONE = "+97140000000";
      const ae = invoiceService.issuer("AE");
      assert.deepStrictEqual(
        [ae.name, ae.taxId, ae.address, ae.email, ae.phone],
        [
          "Visitsly FZ-LLC",
          "100777777700003",
          "Dubai Silicon Oasis",
          "billing@visitsly.ae",
          "+97140000000",
        ],
      );
      assert.strictEqual(
        invoiceService.issuer().name,
        "Visitsly Test Co",
        "India issuer not affected by AE env",
      );
    },
  );
  await t(
    "AE invoice PDF + e-mail use the AE seller; India invoice keeps the India seller",
    async () => {
      setMode("vat");
      reset();
      seedOrg();
      seedAE();
      const a = aedInv();
      const i = seedInv();
      const apdf = pdfText(
        (await invoiceService.pdfFor({ _id: a._id, orgId: "orgAE" })).buffer,
      );
      assert.ok(
        apdf.includes("Visitsly FZ-LLC") &&
          apdf.includes("TRN: 100777777700003") &&
          apdf.includes("Dubai Silicon Oasis"),
        apdf,
      );
      assert.ok(
        !apdf.includes("ABCDE1234F") &&
          !apdf.includes("GSTIN") &&
          !apdf.includes("Mumbai"),
        "no India seller details on AE invoice",
      );
      const ipdf = pdfText(
        (await invoiceService.pdfFor({ _id: i._id, orgId: "orgIN" })).buffer,
      );
      assert.ok(
        ipdf.includes("Visitsly Test Co") &&
          ipdf.includes("GSTIN: 27ABCDE1234F1Z5") &&
          ipdf.includes("PAN: ABCDE1234F") &&
          ipdf.includes("Mumbai") &&
          !ipdf.includes("FZ-LLC"),
        ipdf,
      );
      await invoiceService.onInvoicePaid(a._id);
      await settle();
      assert.strictEqual(posted[0].sender.name, "Visitsly FZ-LLC");
    },
  );

  console.log(
    `\n${pass} checks passed${process.exitCode ? " — WITH FAILURES" : ""}`,
  );
  process.exit(process.exitCode || 0);
})();
