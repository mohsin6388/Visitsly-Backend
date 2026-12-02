const crypto = require("crypto");
const PDFDocument = require("pdfkit");
const Quote = require("../../models/Quote");

const round = (n) => Math.round(Number(n) || 0);

/** All money maths for a cost sheet. Stamp duty + registration on agreement value. */
function computeTotals(pricing = {}, unit = {}) {
  const base =
    pricing.ratePerSqft && unit.areaSqft
      ? round(pricing.ratePerSqft * unit.areaSqft)
      : round(pricing.baseAmount);
  const items = (pricing.items || []).filter(
    (i) => i && i.label && Number(i.amount),
  );
  const extras = round(items.reduce((a, i) => a + Number(i.amount), 0));
  const taxableExtras = round(
    items
      .filter((i) => i.taxable !== false)
      .reduce((a, i) => a + Number(i.amount), 0),
  );
  const discount = round(pricing.discount);
  const agreementValue = base + extras - discount;
  const gst = round(
    ((base + taxableExtras - discount) * (Number(pricing.gstPct) || 0)) / 100,
  );
  const stampDuty = round(
    (agreementValue * (Number(pricing.stampDutyPct) || 0)) / 100,
  );
  const registration = round(
    (agreementValue * (Number(pricing.registrationPct) || 0)) / 100,
  );
  return {
    base,
    extras,
    discount,
    agreementValue,
    gst,
    stampDuty,
    registration,
    grandTotal: agreementValue + gst + stampDuty + registration,
  };
}

function planWithAmounts(plan = [], totals) {
  return (plan || [])
    .filter((p) => p && p.milestone)
    .map((p) => ({
      milestone: p.milestone,
      pct: Number(p.pct) || 0,
      amount: round(
        ((Number(p.pct) || 0) * (totals.agreementValue + totals.gst)) / 100,
      ),
    }));
}

async function nextNumber(ownerId) {
  const year = new Date().getFullYear();
  const count = await Quote.countDocuments({
    ownerId,
    number: new RegExp(`^Q-${year}-`),
  });
  return `Q-${year}-${String(count + 1).padStart(4, "0")}`;
}

const newToken = () => crypto.randomBytes(16).toString("hex");

// PDFKit's built-in fonts have no ₹ glyph, so amounts print as "Rs.".
const money = (n) =>
  `${Number(n) < 0 ? "- " : ""}Rs. ${Math.abs(Math.round(Number(n) || 0)).toLocaleString("en-IN")}`;

/** Streams a branded A4 cost sheet PDF. */
function renderPdf(quote, company, stream) {
  const doc = new PDFDocument({
    size: "A4",
    margin: 44,
    info: { Title: `${quote.number} - ${quote.project}` },
  });
  doc.pipe(stream);
  const green = "#064E3B";
  const grey = "#64748B";
  const W = doc.page.width - 88;

  doc.rect(0, 0, doc.page.width, 92).fill(green);
  doc
    .fillColor("#FFFFFF")
    .fontSize(20)
    .font("Helvetica-Bold")
    .text(company.name || "Cost sheet", 44, 28, { width: W * 0.65 });
  doc
    .fontSize(10)
    .font("Helvetica")
    .text([company.city, company.phone].filter(Boolean).join("  |  "), 44, 56, {
      width: W * 0.65,
    });
  doc
    .fontSize(12)
    .font("Helvetica-Bold")
    .text("COST SHEET", 44, 28, { width: W, align: "right" });
  doc
    .fontSize(9)
    .font("Helvetica")
    .text(
      `${quote.number}\n${new Date(quote.createdAt || Date.now()).toLocaleDateString("en-IN")}`,
      44,
      46,
      { width: W, align: "right" },
    );

  let y = 112;
  const kv = (label, value, x, width) => {
    doc
      .fontSize(8)
      .fillColor(grey)
      .font("Helvetica")
      .text(label.toUpperCase(), x, y, { width });
    doc
      .fontSize(11)
      .fillColor("#0F172A")
      .font("Helvetica-Bold")
      .text(value || "-", x, y + 11, { width });
  };
  const u = quote.unit || {};
  kv("Customer", quote.customer?.name, 44, W / 2);
  kv("Project", quote.project, 44 + W / 2, W / 2);
  y += 36;
  kv(
    "Unit",
    [
      u.tower && `Tower ${u.tower}`,
      u.unitNo && `Unit ${u.unitNo}`,
      u.floor && `Floor ${u.floor}`,
    ]
      .filter(Boolean)
      .join(", "),
    44,
    W / 2,
  );
  kv(
    "Configuration",
    [u.bhk && `${u.bhk} BHK`, u.areaSqft && `${u.areaSqft} sq.ft`, u.facing]
      .filter(Boolean)
      .join(" · "),
    44 + W / 2,
    W / 2,
  );
  y += 44;

  const p = quote.pricing || {};
  const rows = [];
  rows.push([
    p.ratePerSqft && u.areaSqft
      ? `Basic cost (${u.areaSqft} sq.ft x Rs. ${p.ratePerSqft})`
      : "Basic cost",
    quote.totals.base,
  ]);
  (p.items || []).forEach((i) => rows.push([i.label, i.amount]));
  if (quote.totals.discount) rows.push(["Discount", -quote.totals.discount]);
  rows.push(["Agreement value", quote.totals.agreementValue, true]);
  rows.push([`GST (${p.gstPct}%)`, quote.totals.gst]);
  rows.push([`Stamp duty (${p.stampDutyPct}%)`, quote.totals.stampDuty]);
  rows.push([
    `Registration (${p.registrationPct}%)`,
    quote.totals.registration,
  ]);

  const drawRow = (label, amount, bold, fill) => {
    if (y > doc.page.height - 140) {
      doc.addPage();
      y = 44;
    }
    if (fill) doc.rect(44, y - 4, W, 22).fill(fill);
    doc
      .fillColor("#0F172A")
      .font(bold ? "Helvetica-Bold" : "Helvetica")
      .fontSize(10)
      .text(label, 52, y, { width: W * 0.65 });
    doc.text(money(amount), 44, y, { width: W - 8, align: "right" });
    y += 22;
  };

  doc
    .font("Helvetica-Bold")
    .fontSize(11)
    .fillColor(green)
    .text("Price breakup", 44, y);
  y += 20;
  rows.forEach(([l, a, b], i) => drawRow(l, a, b, i % 2 ? "#F8FAFC" : null));
  doc.rect(44, y - 2, W, 28).fill(green);
  doc
    .fillColor("#FFFFFF")
    .font("Helvetica-Bold")
    .fontSize(12)
    .text("All-inclusive total", 52, y + 6);
  doc.text(money(quote.totals.grandTotal), 44, y + 6, {
    width: W - 8,
    align: "right",
  });
  y += 44;

  if ((quote.paymentPlan || []).length) {
    doc
      .fillColor(green)
      .font("Helvetica-Bold")
      .fontSize(11)
      .text("Payment plan", 44, y);
    y += 20;
    quote.paymentPlan.forEach((m, i) =>
      drawRow(
        `${m.milestone} (${m.pct}%)`,
        m.amount,
        false,
        i % 2 ? "#F8FAFC" : null,
      ),
    );
    y += 6;
  }

  const foot = [
    quote.validTill
      ? `Valid till ${new Date(quote.validTill).toLocaleDateString("en-IN")}.`
      : null,
    quote.notes || null,
    "Prices are indicative and subject to change at the developer's discretion. Stamp duty and registration as per prevailing government rates.",
  ]
    .filter(Boolean)
    .join("\n");
  doc
    .fillColor(grey)
    .font("Helvetica")
    .fontSize(8.5)
    .text(foot, 44, Math.max(y + 8, doc.page.height - 120), { width: W });
  doc.end();
}

// ---------------------------------------------------------------------------
// AE (Dubai) cost sheet. ALAG function: IN ka computeTotals bilkul untouched.
// Sab rates/fees env se (har call par padhe jaate hain). Fee logic: indicative; verify with DLD / local counsel.
// ---------------------------------------------------------------------------
function aeNum(v, fallback) {
  if (v === undefined || v === null || String(v).trim() === "") return fallback;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function aeFeeConfig(env = process.env) {
  return {
    dldFeePct: aeNum(env.DLD_FEE_PCT, 4),
    dldAdminFee: aeNum(env.DLD_ADMIN_FEE, 0),
    oqoodFee: aeNum(env.OQOOD_FEE, 0),
    trusteeFee: aeNum(env.TRUSTEE_FEE, 0),
    commissionPct: aeNum(env.AGENT_COMMISSION_PCT, 2),
    commissionVatPct: aeNum(env.COMMISSION_VAT_PCT, 5),
    escrowNote:
      String(env.AE_ESCROW_NOTE || "").trim() ||
      "Off-plan payments are made only into the project escrow account, as per the sale agreement. Indicative; verify with DLD / local counsel.",
  };
}

/**
 * options: { saleType: 'offplan' | 'resale', developerPaysDld, developerPaysCommission, escrowNote }
 * Returns { totals (purane Quote.totals shape), pricing (GST/stamp/registration = 0), ae (saved on Quote.ae) }.
 * Fees saved quote me snapshot ho jaati hain, isliye baad me env badalne se purana quote nahi badlega.
 */
function computeAeSheet(
  pricing = {},
  unit = {},
  options = {},
  env = process.env,
) {
  const cfg = aeFeeConfig(env);
  const o = options || {};
  const opt = {
    saleType: o.saleType === "resale" ? "resale" : "offplan",
    developerPaysDld: Boolean(o.developerPaysDld),
    developerPaysCommission: Boolean(o.developerPaysCommission),
    escrowNote: o.escrowNote === undefined ? true : Boolean(o.escrowNote),
  };
  // Price maths IN jaisa (rate x area, items, discount) par GST / stamp duty / registration zero.
  const p = {
    ...(pricing || {}),
    gstPct: 0,
    stampDutyPct: 0,
    registrationPct: 0,
  };
  const t = computeTotals(p, unit);
  const price = t.agreementValue;

  const commission = round((price * cfg.commissionPct) / 100);
  const commissionPayer = opt.developerPaysCommission ? "developer" : "buyer";
  const lines = [
    {
      key: "dld",
      label: `DLD transfer fee (${cfg.dldFeePct}%)`,
      amount: round((price * cfg.dldFeePct) / 100),
      paidBy: opt.developerPaysDld ? "developer" : "buyer",
    },
    {
      key: "dldAdmin",
      label: "DLD admin fee",
      amount: round(cfg.dldAdminFee),
      paidBy: "buyer",
    },
    opt.saleType === "offplan"
      ? {
          key: "oqood",
          label: "Oqood registration fee",
          amount: round(cfg.oqoodFee),
          paidBy: "buyer",
        }
      : {
          key: "trustee",
          label: "Trustee office fee",
          amount: round(cfg.trusteeFee),
          paidBy: "buyer",
        },
    {
      key: "commission",
      label: `Agent commission (${cfg.commissionPct}%)`,
      amount: commission,
      paidBy: commissionPayer,
    },
    {
      key: "commissionVat",
      label: `VAT on commission (${cfg.commissionVatPct}%)`,
      amount: round((commission * cfg.commissionVatPct) / 100),
      paidBy: commissionPayer,
    },
  ].filter((l) => l.amount > 0);

  const sum = (who) =>
    lines.filter((l) => l.paidBy === who).reduce((a, l) => a + l.amount, 0);
  const buyerFeesTotal = sum("buyer");
  const grandTotal = price + buyerFeesTotal;

  return {
    totals: {
      base: t.base,
      extras: t.extras,
      discount: t.discount,
      agreementValue: price,
      gst: 0,
      stampDuty: 0,
      registration: 0,
      grandTotal,
    },
    pricing: p,
    ae: {
      currency: "AED",
      indicative: true,
      options: opt,
      config: {
        dldFeePct: cfg.dldFeePct,
        dldAdminFee: cfg.dldAdminFee,
        oqoodFee: cfg.oqoodFee,
        trusteeFee: cfg.trusteeFee,
        commissionPct: cfg.commissionPct,
        commissionVatPct: cfg.commissionVatPct,
      },
      calc: {
        price,
        lines,
        buyerFeesTotal,
        developerPaidTotal: sum("developer"),
        grandTotal,
      },
      escrowNote: opt.escrowNote ? cfg.escrowNote : null,
    },
  };
}

// ---------------------------------------------------------------------------
// AE (Dubai) quote PDF. ALAG function: IN ka renderPdf untouched. Controller sirf quote.ae wale quotes par ise chalata hai.
// Amounts AED. Permit / BRN / ORN sirf wahi jo DB me bhare hain (kuch banaya nahi jaata; na ho to "-").
// Fee/disclaimer text: indicative; verify with DLD / local counsel.
// ---------------------------------------------------------------------------
const aedMoney = (n, cur = "AED") =>
  `${Number(n) < 0 ? "- " : ""}${cur} ${Math.abs(Math.round(Number(n) || 0)).toLocaleString("en-US")}`;

/** extra: { brokerOrn, agentName, agentBrn, permitNumber, permitExpiry, escrowNote, developerName, timeZone } */
function renderAePdf(quote, company, stream, extra = {}) {
  const ae = quote.ae || {};
  const cur = ae.currency || "AED";
  const fmt = (n) => aedMoney(n, cur);
  const dateStr = (d) =>
    new Date(d).toLocaleDateString("en-GB", {
      timeZone: extra.timeZone || undefined,
      day: "2-digit",
      month: "short",
      year: "numeric",
    });

  const doc = new PDFDocument({
    size: "A4",
    margin: 44,
    info: { Title: `${quote.number} - ${quote.project}` },
  });
  doc.pipe(stream);
  const green = "#064E3B";
  const grey = "#64748B";
  const W = doc.page.width - 88;

  doc.rect(0, 0, doc.page.width, 92).fill(green);
  doc
    .fillColor("#FFFFFF")
    .fontSize(20)
    .font("Helvetica-Bold")
    .text(company.name || "Cost sheet", 44, 28, { width: W * 0.65 });
  doc
    .fontSize(10)
    .font("Helvetica")
    .text([company.city, company.phone].filter(Boolean).join("  |  "), 44, 56, {
      width: W * 0.65,
    });
  doc
    .fontSize(12)
    .font("Helvetica-Bold")
    .text("COST SHEET", 44, 28, { width: W, align: "right" });
  doc
    .fontSize(9)
    .font("Helvetica")
    .text(
      `${quote.number}\n${dateStr(quote.createdAt || Date.now())}\nAll amounts in ${cur}`,
      44,
      46,
      { width: W, align: "right" },
    );

  let y = 112;
  const kv = (label, value, x, width) => {
    doc
      .fontSize(8)
      .fillColor(grey)
      .font("Helvetica")
      .text(label.toUpperCase(), x, y, { width });
    doc
      .fontSize(11)
      .fillColor("#0F172A")
      .font("Helvetica-Bold")
      .text(value || "-", x, y + 11, { width });
  };
  const u = quote.unit || {};
  const bed = u.bhk
    ? /^\d+(\.\d+)?$/.test(String(u.bhk).trim())
      ? `${u.bhk} BR`
      : String(u.bhk)
    : "";
  kv("Customer", quote.customer?.name, 44, W / 2);
  kv("Project", quote.project, 44 + W / 2, W / 2);
  y += 36;
  kv(
    "Unit",
    [
      u.tower && `Tower ${u.tower}`,
      u.unitNo && `Unit ${u.unitNo}`,
      u.floor && `Floor ${u.floor}`,
    ]
      .filter(Boolean)
      .join(", "),
    44,
    W / 2,
  );
  kv(
    "Configuration",
    [bed, u.areaSqft && `${u.areaSqft} sq.ft`, u.facing]
      .filter(Boolean)
      .join(" · "),
    44 + W / 2,
    W / 2,
  );
  y += 36;
  kv(
    "Permit no. / valid till",
    extra.permitNumber
      ? `${extra.permitNumber}${extra.permitExpiry ? ` / ${dateStr(extra.permitExpiry)}` : ""}`
      : "",
    44,
    W / 2,
  );
  kv("Developer", extra.developerName, 44 + W / 2, W / 2);
  y += 36;
  kv("Broker ORN", extra.brokerOrn, 44, W / 2);
  kv(
    "Agent / BRN",
    [extra.agentName, extra.agentBrn && `BRN ${extra.agentBrn}`]
      .filter(Boolean)
      .join(" · "),
    44 + W / 2,
    W / 2,
  );
  y += 44;

  const drawRow = (label, amountText, bold, fill) => {
    if (y > doc.page.height - 140) {
      doc.addPage();
      y = 44;
    }
    if (fill) doc.rect(44, y - 4, W, 22).fill(fill);
    doc
      .fillColor("#0F172A")
      .font(bold ? "Helvetica-Bold" : "Helvetica")
      .fontSize(10)
      .text(label, 52, y, { width: W * 0.65 });
    doc.text(amountText, 44, y, { width: W - 8, align: "right" });
    y += 22;
  };
  const heading = (t) => {
    if (y > doc.page.height - 160) {
      doc.addPage();
      y = 44;
    }
    doc.font("Helvetica-Bold").fontSize(11).fillColor(green).text(t, 44, y);
    y += 20;
  };

  const p = quote.pricing || {};
  const t = quote.totals || {};
  const calc = ae.calc || {};
  const rows = [
    [
      p.ratePerSqft && u.areaSqft
        ? `Basic price (${u.areaSqft} sq.ft x ${fmt(p.ratePerSqft)})`
        : "Basic price",
      fmt(t.base),
    ],
  ];
  (p.items || []).forEach((i) => rows.push([i.label, fmt(i.amount)]));
  if (t.discount) rows.push(["Discount", fmt(-t.discount)]);
  rows.push(["Property price", fmt(t.agreementValue), true]);

  heading("Price breakup");
  rows.forEach(([l, a, b], i) => drawRow(l, a, b, i % 2 ? "#F8FAFC" : null));

  const feeLines = calc.lines || [];
  if (feeLines.length) {
    y += 6;
    heading("Government fees, commission & VAT (estimates)");
    feeLines.forEach((l, i) =>
      drawRow(
        l.paidBy === "developer" ? `${l.label} (paid by developer)` : l.label,
        l.paidBy === "developer" ? "By developer" : fmt(l.amount),
        false,
        i % 2 ? "#F8FAFC" : null,
      ),
    );
  }

  if (y > doc.page.height - 120) {
    doc.addPage();
    y = 44;
  }
  doc.rect(44, y - 2, W, 28).fill(green);
  doc
    .fillColor("#FFFFFF")
    .font("Helvetica-Bold")
    .fontSize(12)
    .text("Total payable by buyer", 52, y + 6);
  doc.text(fmt(t.grandTotal), 44, y + 6, { width: W - 8, align: "right" });
  y += 44;

  if ((quote.paymentPlan || []).length) {
    heading("Payment plan");
    quote.paymentPlan.forEach((m, i) =>
      drawRow(
        `${m.milestone} (${m.pct}%)`,
        fmt(m.amount),
        false,
        i % 2 ? "#F8FAFC" : null,
      ),
    );
    doc
      .fillColor(grey)
      .font("Helvetica")
      .fontSize(8.5)
      .text(
        "Milestones are calculated on the property price. Fees listed above are payable separately.",
        44,
        y,
        { width: W },
      );
    y += 22;
  }

  // Escrow note: option off ho (ae.escrowNote null) to nahi dikhta. Property ka apna escrow note ho to wahi.
  const escrow = ae.escrowNote ? extra.escrowNote || ae.escrowNote : null;
  if (escrow) {
    const h = doc.heightOfString(escrow, { width: W });
    if (y + h + 24 > doc.page.height - 100) {
      doc.addPage();
      y = 44;
    }
    heading("Escrow");
    doc
      .fillColor("#0F172A")
      .font("Helvetica")
      .fontSize(9)
      .text(escrow, 44, y, { width: W });
    y += h + 10;
  }

  const foot = [
    quote.validTill ? `Valid till ${dateStr(quote.validTill)}.` : null,
    quote.notes || null,
    "Indicative; verify with DLD / local counsel. Government fees, commission and VAT are estimates based on the rates configured when this cost sheet was prepared and may change. Prices are subject to availability and the developer's confirmation. This document is not an offer, a contract, or legal or tax advice.",
  ]
    .filter(Boolean)
    .join("\n");
  const fh = doc.heightOfString(foot, { width: W });
  let fy = Math.max(y + 8, doc.page.height - 44 - fh);
  if (fy + fh > doc.page.height - 36) {
    doc.addPage();
    fy = 44;
  }
  doc
    .fillColor(grey)
    .font("Helvetica")
    .fontSize(8.5)
    .text(foot, 44, fy, { width: W });
  doc.end();
}

module.exports = {
  computeTotals,
  planWithAmounts,
  nextNumber,
  newToken,
  renderPdf,
  money,
  computeAeSheet,
  aeFeeConfig,
  renderAePdf,
};
