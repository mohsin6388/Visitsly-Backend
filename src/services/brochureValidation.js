/**
 * Validation + normalisation of the JSON that Gemini extracts from a brochure
 * (and of the owner-edited copy sent back to /properties/brochure/confirm).
 *
 * Rules (never invent data — unknown stays null/empty):
 *  - projectName is required.
 *  - budgetMin / budgetMax / sizeSqft → finite number >= 0, else null.
 *  - budgetMin > budgetMax → swapped, with a warning.
 *  - implausible prices (INR: < ₹1 lakh or > ₹500 crore) → warning only.
 *  - lakh / crore text or tiny numbers that look like lakh/crore → warning, never guessed.
 *  - amenities → array of trimmed, unique strings.
 */
const { z } = require("zod");
const {
  builderSchemas,
  builderCrossCheck,
} = require("../validators/propertyValidators");

const LAKH = 100000;
const CRORE = 10000000;
const MIN_PLAUSIBLE_INR = 1 * LAKH;
const MAX_PLAUSIBLE_INR = 500 * CRORE;

const LIMITS = {
  projectName: 150,
  builderName: 150,
  propertyType: 60,
  bhk: 30,
  location: 150,
  city: 100,
  reraNumber: 60,
  nearbyMetro: 150,
  nearbySchool: 150,
  nearbyHospital: 150,
  mapsLink: 500,
  description: 4000,
  amenity: 60,
  amenities: 60,
};

const money = (n) => `₹${Number(n).toLocaleString("en-IN")}`;

function cleanString(value, max) {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") return "";
  const s = String(value).replace(/\s+/g, " ").trim();
  return s.length > max ? s.slice(0, max).trim() : s;
}

/** → { value:number|null, unitHint:boolean } — strips ₹/Rs/INR/AED/$ and thousands separators. */
function parseNumber(raw) {
  if (raw === null || raw === undefined || raw === "")
    return { value: null, unitHint: false };
  if (typeof raw === "number")
    return {
      value: Number.isFinite(raw) && raw >= 0 ? raw : null,
      unitHint: false,
    };
  const text = String(raw).trim();
  const unitHint = /\b(lakhs?|lacs?|crores?|cr|l)\b|\d\s*(cr|l)\b/i.test(text);
  const stripped = text
    .replace(/[₹$€£]|\b(rs\.?|inr|aed|usd)\b/gi, "")
    .replace(/,/g, "");
  const match = stripped.match(/-?\d+(\.\d+)?/);
  if (!match) return { value: null, unitHint };
  const n = Number(match[0]);
  return { value: Number.isFinite(n) && n >= 0 ? n : null, unitHint };
}

function cleanAmenities(value) {
  const list = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(/[,;\n]/)
      : [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const s = cleanString(item, LIMITS.amenity);
    const key = s.toLowerCase();
    if (!s || seen.has(key)) continue;
    seen.add(key);
    out.push(s);
    if (out.length >= LIMITS.amenities) break;
  }
  return out;
}

function toBool(v) {
  if (typeof v === "string") return /^(true|yes|y|1)$/i.test(v.trim());
  return Boolean(v);
}

/** AE (Dubai) extra fields. Sirf isAe par. Khaali keys data me aati hi nahi. Permit rules: verify with local counsel. */
function cleanAeExtras(src, warnings) {
  const out = {};
  const put = (k, v) => {
    if (v !== "" && v !== null && v !== undefined) out[k] = v;
  };
  put("permitNumber", cleanString(src.permitNumber, 60));
  put("developerName", cleanString(src.developerName, 150));
  put("escrowAccountNote", cleanString(src.escrowAccountNote, 500));
  for (const k of ["permitExpiry", "handoverDate"]) {
    const s = cleanString(src[k], 40);
    if (!s) continue;
    if (Number.isNaN(Date.parse(s)))
      warnings.push(
        `${k} could not be read as a date (use YYYY-MM-DD), so it was left empty.`,
      );
    else out[k] = s;
  }
  const tri = (v) => {
    if (typeof v === "boolean") return v;
    const t = typeof v === "string" ? v.trim() : "";
    if (/^(true|yes|y|freehold)$/i.test(t)) return true;
    if (/^(false|no|n|leasehold)$/i.test(t)) return false;
    return null;
  };
  const fh = tri(src.isFreehold);
  if (fh !== null) out.isFreehold = fh;
  const demo = tri(src.isDemo);
  if (demo !== null) out.isDemo = demo;
  const sc = parseNumber(src.serviceChargePerSqft);
  if (sc.value !== null) out.serviceChargePerSqft = sc.value;
  const cur = cleanString(src.currency, 3).toUpperCase();
  if (/^[A-Z]{3}$/.test(cur)) out.currency = cur;
  const qr = cleanString(src.permitQrUrl, 500);
  if (qr) {
    if (/^https?:\/\//i.test(qr)) out.permitQrUrl = qr;
    else
      warnings.push(
        "The permit QR link is not a valid URL, so it was removed.",
      );
  }
  if (Array.isArray(src.portalRefs)) {
    const refs = src.portalRefs
      .map((r) => ({
        portal: cleanString(r && r.portal, 40).toLowerCase(),
        ref: cleanString(r && r.ref, 100),
      }))
      .filter((r) => r.portal && r.ref)
      .slice(0, 20);
    if (refs.length) out.portalRefs = refs;
  }
  return out;
}

function priceWarnings(label, value, currency, warnings) {
  if (value === null || value === 0 || currency !== "INR") return;
  if (value < MIN_PLAUSIBLE_INR) {
    const lakhHint =
      value < 1000
        ? " It may be written in lakh or crore — please enter the full amount in rupees."
        : "";
    warnings.push(
      `${label} (${money(value)}) is below ₹1 lakh, which is unusual for a property.${lakhHint}`,
    );
  } else if (value > MAX_PLAUSIBLE_INR) {
    warnings.push(
      `${label} (${money(value)}) is above ₹500 crore, which looks too high. Please check it.`,
    );
  }
}

/* =====================================================================
 * BUILDER structured extraction (configurations, phases, towers ...).
 * Used only when normaliseExtracted(..., { isBuilder: true }).
 * Same cleaning rules as the manual form. Never invents data: anything
 * unreadable becomes null / is dropped, with a warning.
 * ===================================================================== */
const AREA_UNITS = ["sqft", "sqm", "sqyd", "acre", "hectare", "other"];
const OBJ = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
const ARR = (v) => (Array.isArray(v) ? v : []);
const nk = (s) =>
  String(s || "")
    .trim()
    .toLowerCase();

function makeWarner() {
  const strings = [];
  const structured = [];
  const seen = new Set();
  const warn = (field, message, pages) => {
    const key = `${field}|${message}`;
    if (seen.has(key)) return;
    seen.add(key);
    strings.push(message);
    const w = { field, message: String(message).slice(0, 300) };
    if (Array.isArray(pages) && pages.length) w.pages = pages;
    structured.push(w);
  };
  return { strings, structured, warn };
}

const bnum = (v) => parseNumber(v).value; // >= 0 or null
const bpos = (v) => {
  const n = bnum(v);
  return n !== null && n > 0 ? n : null;
};
function bcount(v, max = 500) {
  const n = bnum(v);
  return n !== null && Number.isInteger(n) && n <= max ? n : null;
}
function bbhk(v) {
  if (typeof v === "string" && /studio/i.test(v)) return 0;
  const n = bnum(v);
  return n !== null && n <= 20 && Number.isInteger(n * 2) ? n : null;
}
function bdate(v, field, warn) {
  const s = cleanString(v, 40);
  if (!s) return null;
  if (Number.isNaN(Date.parse(s))) {
    warn(
      field,
      `${field} could not be read as a date (use YYYY-MM-DD), so it was left empty.`,
    );
    return null;
  }
  return s;
}
const burl = (v) => {
  const s = cleanString(v, 1000);
  return /^https?:\/\//i.test(s) ? s : "";
};
const bunit = (v, fallback) => {
  const s = String(v || "")
    .toLowerCase()
    .replace(/[\s.\-_]/g, "");
  if (/^(sqft|sft|sqfeet|sqfoot|squarefeet)$/.test(s)) return "sqft";
  if (/^(sqm|sqmt|sqmtr|squaremeter|squaremetre|m2)$/.test(s)) return "sqm";
  if (/^(sqyd|sqyard|squareyard|sqyards)$/.test(s)) return "sqyd";
  if (/^acres?$/.test(s)) return "acre";
  if (/^hectares?$/.test(s)) return "hectare";
  if (AREA_UNITS.includes(s)) return s;
  return s ? "other" : fallback;
};
function bstrings(v, max, maxItems) {
  const list = Array.isArray(v)
    ? v
    : typeof v === "string"
      ? v.split(/[,;\n]/)
      : [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const s = cleanString(item, max);
    const k = s.toLowerCase();
    if (!s || seen.has(k)) continue;
    seen.add(k);
    out.push(s);
    if (out.length >= maxItems) break;
  }
  return out;
}
function bpages(v) {
  const pages = [
    ...new Set(
      ARR(v)
        .map(Number)
        .filter((n) => Number.isInteger(n) && n >= 1 && n <= 2000),
    ),
  ];
  return pages.slice(0, 50);
}
function bsource(v) {
  const s = OBJ(v);
  const out = {};
  const pages = bpages(s.pages);
  if (pages.length) out.pages = pages;
  const ev = cleanString(s.evidence, 600);
  if (ev) out.evidence = ev;
  const c = Number(s.confidence);
  if (
    s.confidence !== null &&
    s.confidence !== undefined &&
    s.confidence !== "" &&
    Number.isFinite(c)
  ) {
    out.confidence = Math.min(1, Math.max(0, c));
  }
  if (typeof s.needsReview === "boolean") out.needsReview = s.needsReview;
  return Object.keys(out).length ? out : undefined;
}
function setIf(obj, key, value) {
  if (
    value === null ||
    value === undefined ||
    value === "" ||
    (Array.isArray(value) && !value.length)
  )
    return;
  obj[key] = value;
}
/** Make names unique ("Type A", "Type A (2)") and warn; later records are the ones renamed. */
function uniqueNames(list, kind, warn) {
  const seen = new Set();
  for (const item of list) {
    let name = item.name;
    let k = nk(name);
    if (seen.has(k)) {
      let i = 2;
      while (seen.has(nk(`${item.name} (${i})`))) i += 1;
      name = `${item.name} (${i})`;
      k = nk(name);
      warn(
        kind,
        `${kind === "configurations" ? "Configuration" : "Phase"} "${item.name}" appears more than once. The later one was renamed "${name}". Please check the details.`,
        item.source?.pages,
      );
      item.name = name;
    }
    seen.add(k);
  }
}
/** Keep only links that point to a name that exists; warn about the rest. */
function keepKnown(names, known, label, warn) {
  const out = [];
  for (const n of bstrings(names, 100, 100)) {
    if (known.has(nk(n))) out.push(n);
    else
      warn(
        "links",
        `${label} "${n}" is not in this project, so the link was removed.`,
      );
  }
  return out;
}

function cleanRooms(v) {
  const merged = new Map();
  for (const r of ARR(v)) {
    const o = typeof r === "string" ? { type: r, count: 1 } : OBJ(r);
    const type = cleanString(o.type, 80);
    if (!type) continue;
    const c =
      o.count === undefined || o.count === null || o.count === ""
        ? 1
        : bcount(o.count, 50);
    if (c === null || c <= 0) continue;
    const k = type.toLowerCase();
    const prev = merged.get(k);
    if (prev) prev.count += c;
    else {
      const room = { type, count: c };
      const note = cleanString(o.note, 200);
      if (note) room.note = note;
      merged.set(k, room);
    }
  }
  return [...merged.values()].slice(0, 40);
}

function chargeLines(v) {
  const out = [];
  for (const l of ARR(v).slice(0, 30)) {
    const o = OBJ(l);
    const label = cleanString(o.label, 100);
    if (!label) continue;
    const line = { label };
    setIf(line, "amount", bnum(o.amount));
    line.basis = ["fixed", "perSqft", "percent"].includes(o.basis)
      ? o.basis
      : "fixed";
    setIf(line, "note", cleanString(o.note, 200));
    out.push(line);
  }
  return out;
}

function cleanPricing(v, label, currency, warn, pages) {
  const p = OBJ(v);
  const out = {};
  const lo = parseNumber(p.startingPrice);
  const hi = parseNumber(p.maxPrice);
  let a = lo.value;
  let b = hi.value;
  if (lo.unitHint || hi.unitHint) {
    warn(
      "pricing",
      `${label}: the price contained lakh/crore text. Please check the amounts are in full numbers.`,
      pages,
    );
  }
  if (a !== null && b !== null && a > b) {
    [a, b] = [b, a];
    warn(
      "pricing",
      `${label}: starting price was higher than maximum price, so they were swapped.`,
      pages,
    );
  }
  for (const [what, val] of [
    ["starting price", a],
    ["maximum price", b],
  ]) {
    const tmp = [];
    priceWarnings(`${label} ${what}`, val, currency, tmp);
    tmp.forEach((m) => warn("pricing", m, pages));
  }
  setIf(out, "startingPrice", a);
  setIf(out, "maxPrice", b);
  setIf(out, "baseRatePerSqft", bnum(p.baseRatePerSqft));
  setIf(out, "plc", bnum(p.plc));
  setIf(out, "floorRise", bnum(p.floorRise));
  setIf(out, "otherCharges", chargeLines(p.otherCharges));
  setIf(out, "notes", cleanString(p.notes, 1000));
  return Object.keys(out).length ? out : undefined;
}

function cleanAreas(v) {
  const a = OBJ(v);
  const out = {};
  for (const k of [
    "superBuiltUpArea",
    "builtUpArea",
    "carpetArea",
    "balconyArea",
  ])
    setIf(out, k, bpos(a[k]));
  const other = ARR(a.otherAreas)
    .map((o) => ({
      label: cleanString(OBJ(o).label, 80),
      value: bpos(OBJ(o).value),
    }))
    .filter((o) => o.label && o.value !== null)
    .slice(0, 20);
  setIf(out, "otherAreas", other);
  if (!Object.keys(out).length) return undefined;
  out.unit = bunit(a.unit, "sqft");
  return out;
}

function cleanSpecs(v, max) {
  const out = [];
  for (const s of ARR(v).slice(0, max)) {
    const o = OBJ(s);
    const label = cleanString(o.label, 120);
    const value = cleanString(o.value, 500);
    if (!label && !value) continue;
    const spec = { category: cleanString(o.category, 80) || "Other" };
    setIf(spec, "label", label);
    setIf(spec, "value", value);
    setIf(spec, "source", bsource(o.source));
    out.push(spec);
  }
  return out;
}

function cleanCharges(v, currency, warn) {
  const c = OBJ(v);
  const out = {};
  for (const k of [
    "basePrice",
    "ratePerSqft",
    "plc",
    "clubCharges",
    "parkingCharges",
    "maintenanceCharges",
    "registrationCharges",
  ]) {
    setIf(out, k, bnum(c[k]));
  }
  let lo = bnum(c.priceMin);
  let hi = bnum(c.priceMax);
  if (lo !== null && hi !== null && lo > hi) {
    [lo, hi] = [hi, lo];
    warn(
      "charges",
      "Project minimum price was higher than maximum price, so they were swapped.",
    );
  }
  setIf(out, "priceMin", lo);
  setIf(out, "priceMax", hi);
  if (["fixed", "perSqft", "perMonth", "perYear"].includes(c.maintenanceBasis))
    out.maintenanceBasis = c.maintenanceBasis;
  const gst = bnum(c.gstPercent);
  if (gst !== null && gst <= 100) out.gstPercent = gst;
  setIf(out, "otherCharges", chargeLines(c.otherCharges));
  const plans = [];
  for (const p of ARR(c.paymentPlans).slice(0, 10)) {
    const o = OBJ(p);
    const milestones = ARR(o.milestones)
      .map((m) => {
        const mo = OBJ(m);
        const pct = bnum(mo.percent);
        const ms = {};
        setIf(ms, "label", cleanString(mo.label, 120));
        if (pct !== null && pct <= 100) ms.percent = pct;
        setIf(ms, "note", cleanString(mo.note, 200));
        return ms;
      })
      .filter((m) => m.label || m.percent !== undefined)
      .slice(0, 30);
    const plan = {};
    setIf(plan, "name", cleanString(o.name, 100));
    setIf(plan, "milestones", milestones);
    setIf(plan, "notes", cleanString(o.notes, 1000));
    if (Object.keys(plan).length) plans.push(plan);
  }
  setIf(out, "paymentPlans", plans);
  setIf(out, "notes", cleanString(c.notes, 1500));
  return Object.keys(out).length ? out : undefined;
}

function normaliseCountry(v) {
  const s = cleanString(v, 60).toUpperCase();
  if (!s) return "";
  if (/^(IN|INDIA|BHARAT)$/.test(s)) return "IN";
  if (/^(AE|UAE|UNITED ARAB EMIRATES|DUBAI|ABU DHABI)$/.test(s)) return "AE";
  return /^[A-Z]{2}$/.test(s) ? s : "";
}

function normaliseBuilderData(src, { currency }) {
  const { strings, structured, warn } = makeWarner();
  const out = {};

  // ---- project level ----
  setIf(out, "projectType", cleanString(src.projectType, 60));
  setIf(out, "state", cleanString(src.state, 100));
  setIf(out, "country", normaliseCountry(src.country));
  setIf(out, "pinCode", cleanString(src.pinCode, 12));
  setIf(out, "projectStatus", cleanString(src.projectStatus, 60));
  const site = cleanString(src.website, 1000);
  if (site) {
    if (burl(site)) out.website = site;
    else warn("website", "The website is not a valid URL, so it was removed.");
  }
  setIf(out, "masterPlanUrl", burl(src.masterPlanUrl));
  setIf(out, "launchDate", bdate(src.launchDate, "launchDate", warn));
  setIf(
    out,
    "possessionDate",
    bdate(src.possessionDate, "possessionDate", warn),
  );
  setIf(out, "reraAuthority", cleanString(src.reraAuthority, 150));
  setIf(out, "reraWebsite", burl(src.reraWebsite));
  const land = OBJ(src.totalLandArea);
  if (bpos(land.value) !== null)
    out.totalLandArea = {
      value: bpos(land.value),
      unit: bunit(land.unit, "acre"),
    };
  setIf(out, "totalTowers", bcount(src.totalTowers));
  setIf(out, "totalFloors", bcount(src.totalFloors));
  const tu = bnum(src.totalUnits);
  if (tu !== null && Number.isInteger(tu) && tu <= 1000000) out.totalUnits = tu;

  const nearby = {};
  for (const k of [
    "metro",
    "schools",
    "hospitals",
    "shopping",
    "roads",
    "airports",
  ]) {
    setIf(nearby, k, bstrings(OBJ(src.nearby)[k], 150, 30));
  }
  setIf(out, "nearby", Object.keys(nearby).length ? nearby : undefined);

  // ---- phases ----
  const phases = ARR(src.phases)
    .slice(0, 30)
    .map((p, i) => {
      const o = OBJ(p);
      const rera = cleanString(o.reraNumber, 100); // exactly as printed
      let name = cleanString(o.name, 100);
      const hasData =
        rera ||
        o.reraAuthority ||
        o.registrationDate ||
        o.proposedCompletionDate ||
        o.status;
      if (!name && !hasData) return null;
      if (!name) name = `Phase ${i + 1}`;
      const ph = { name };
      setIf(ph, "reraNumber", rera);
      setIf(ph, "reraAuthority", cleanString(o.reraAuthority, 150));
      setIf(ph, "reraWebsite", burl(o.reraWebsite));
      setIf(
        ph,
        "registrationDate",
        bdate(o.registrationDate, `${name} registrationDate`, warn),
      );
      setIf(
        ph,
        "proposedCompletionDate",
        bdate(o.proposedCompletionDate, `${name} proposedCompletionDate`, warn),
      );
      setIf(ph, "status", cleanString(o.status, 60));
      ph.towerNames = bstrings(o.towerNames, 100, 100);
      setIf(ph, "notes", cleanString(o.notes, 1000));
      setIf(ph, "source", bsource(o.source));
      return ph;
    })
    .filter(Boolean);
  uniqueNames(phases, "phases", warn);

  // ---- towers ----
  const towers = ARR(src.towers)
    .slice(0, 100)
    .map((t) => {
      const o = OBJ(t);
      const number = cleanString(o.number, 40);
      const name =
        cleanString(o.name, 100) || (number ? `Tower ${number}` : "");
      if (!name) return null;
      const tw = { name };
      setIf(tw, "number", number);
      const fl = bcount(o.totalFloors);
      if (fl !== null) tw.totalFloors = fl;
      setIf(tw, "status", cleanString(o.status, 60));
      setIf(tw, "phaseName", cleanString(o.phaseName, 100));
      tw.configurationNames = bstrings(o.configurationNames, 100, 100);
      setIf(tw, "amenities", bstrings(o.amenities, 80, 60));
      setIf(tw, "specifications", cleanSpecs(o.specifications, 100));
      setIf(tw, "source", bsource(o.source));
      return tw;
    })
    .filter(Boolean);
  const tSeen = new Set();
  for (const t of towers) {
    let name = t.name;
    let i = 2;
    while (tSeen.has(nk(name))) {
      name = `${t.name} (${i})`;
      i += 1;
    }
    if (name !== t.name) {
      warn(
        "towers",
        `Tower "${t.name}" appears more than once. The later one was renamed "${name}".`,
        t.source?.pages,
      );
      t.name = name;
    }
    tSeen.add(nk(name));
  }

  // ---- configurations (one record each, never merged) ----
  const configs = ARR(src.configurations)
    .slice(0, 100)
    .map((c, i) => {
      const o = OBJ(c);
      const name = cleanString(o.name, 100) || cleanString(o.label, 100);
      if (!name) {
        warn(
          "configurations",
          `Configuration #${i + 1} has no name in the brochure, so it was skipped. Please add it manually if needed.`,
          bpages(OBJ(o.source).pages),
        );
        return null;
      }
      const cf = { name };
      setIf(cf, "label", cleanString(o.label, 200));
      setIf(cf, "apartmentType", cleanString(o.apartmentType, 60));
      const bhk = bbhk(o.bhk);
      if (bhk !== null) cf.bhk = bhk;
      for (const k of [
        "bedroomCount",
        "toiletCount",
        "attachedToilets",
        "commonToilets",
        "balconyCount",
      ]) {
        const n = bcount(o[k]);
        if (n !== null) cf[k] = n;
        else if (o[k] !== null && o[k] !== undefined && o[k] !== "")
          warn(
            "configurations",
            `${name}: ${k} must be a whole number, so it was left empty.`,
            bpages(OBJ(o.source).pages),
          );
      }
      setIf(cf, "rooms", cleanRooms(o.rooms));
      setIf(cf, "areas", cleanAreas(o.areas));
      const src2 = bsource(o.source);
      setIf(
        cf,
        "pricing",
        cleanPricing(o.pricing, name, currency, warn, src2?.pages),
      );
      const fps = ARR(o.floorPlanUrls).map(burl).filter(Boolean).slice(0, 10);
      setIf(cf, "floorPlanUrls", fps);
      cf.towerNames = bstrings(o.towerNames, 100, 100);
      cf.phaseNames = bstrings(o.phaseNames, 100, 30);
      setIf(cf, "notes", cleanString(o.notes, 1000));
      setIf(cf, "source", src2);
      return cf;
    })
    .filter(Boolean);
  uniqueNames(configs, "configurations", warn);

  // ---- links by name must point to something that exists ----
  const tNames = new Set(towers.map((t) => nk(t.name)));
  const pNames = new Set(phases.map((p) => nk(p.name)));
  const cNames = new Set(configs.map((c) => nk(c.name)));
  for (const c of configs) {
    c.towerNames = keepKnown(c.towerNames, tNames, `${c.name}: tower`, warn);
    c.phaseNames = keepKnown(c.phaseNames, pNames, `${c.name}: phase`, warn);
    if (!c.towerNames.length) delete c.towerNames;
    if (!c.phaseNames.length) delete c.phaseNames;
  }
  for (const p of phases) {
    p.towerNames = keepKnown(p.towerNames, tNames, `${p.name}: tower`, warn);
    if (!p.towerNames.length) delete p.towerNames;
  }
  for (const t of towers) {
    t.configurationNames = keepKnown(
      t.configurationNames,
      cNames,
      `${t.name}: configuration`,
      warn,
    );
    if (!t.configurationNames.length) delete t.configurationNames;
    if (t.phaseName && !pNames.has(nk(t.phaseName))) {
      warn(
        "links",
        `${t.name}: phase "${t.phaseName}" is not in this project, so the link was removed.`,
      );
      delete t.phaseName;
    }
  }
  setIf(out, "phases", phases);
  setIf(out, "towers", towers);
  setIf(out, "configurations", configs);

  // ---- specifications / charges / legal docs ----
  setIf(out, "specifications", cleanSpecs(src.specifications, 300));
  setIf(out, "charges", cleanCharges(src.charges, currency, warn));
  const docs = ARR(src.legalDocuments)
    .slice(0, 100)
    .map((d) => {
      const o = OBJ(d);
      const name = cleanString(o.name, 150);
      if (!name) return null;
      const doc = {
        name,
        category: ["legal", "approval", "permit", "other"].includes(o.category)
          ? o.category
          : "other",
      };
      setIf(doc, "number", cleanString(o.number, 100));
      setIf(doc, "issuedBy", cleanString(o.issuedBy, 150));
      setIf(doc, "issuedDate", bdate(o.issuedDate, `${name} issuedDate`, warn));
      setIf(doc, "expiryDate", bdate(o.expiryDate, `${name} expiryDate`, warn));
      const ph = cleanString(o.phaseName, 100);
      if (ph && pNames.has(nk(ph))) doc.phaseName = ph;
      setIf(doc, "url", burl(o.url));
      return doc;
    })
    .filter(Boolean);
  setIf(out, "legalDocuments", docs);

  // ---- individual units (only if the brochure / owner really lists them) ----
  const units = [];
  const uSeen = new Set();
  for (const u of ARR(src.units).slice(0, 3000)) {
    const o = OBJ(u);
    const unitNumber = cleanString(o.unitNumber, 40);
    if (!unitNumber) continue;
    const tower = cleanString(o.towerName, 100);
    const key = `${nk(tower)}|${nk(unitNumber)}`;
    if (uSeen.has(key)) {
      warn(
        "units",
        `Unit ${unitNumber}${tower ? ` (${tower})` : ""} appears more than once, so the duplicate was removed.`,
      );
      continue;
    }
    uSeen.add(key);
    const unit = { unitNumber };
    if (tower && tNames.has(nk(tower))) unit.towerName = tower;
    const cfg = cleanString(o.configurationName, 100);
    if (cfg && cNames.has(nk(cfg))) unit.configurationName = cfg;
    const fl = bnum(o.floorNumber);
    if (fl !== null && Number.isInteger(fl)) unit.floorNumber = fl;
    for (const k of ["area", "carpetArea", "balconyArea"])
      setIf(unit, k, bpos(o[k]));
    setIf(unit, "facing", cleanString(o.facing, 60));
    unit.status = ["available", "booked", "sold"].includes(o.status)
      ? o.status
      : "available";
    setIf(unit, "price", bnum(o.price));
    setIf(unit, "parking", cleanString(o.parking, 100));
    setIf(unit, "notes", cleanString(o.notes, 500));
    units.push(unit);
  }
  setIf(out, "units", units);

  // ---- warnings from the AI itself ----
  for (const w of ARR(src.warnings).slice(0, 100)) {
    const o = typeof w === "string" ? { message: w } : OBJ(w);
    const message = cleanString(o.message, 300);
    if (message)
      warn(cleanString(o.field, 80) || "brochure", message, bpages(o.pages));
  }
  for (const w of ARR(OBJ(src.brochureExtraction).warnings).slice(0, 100)) {
    const o = OBJ(w);
    const message = cleanString(o.message, 300);
    if (message)
      warn(cleanString(o.field, 80) || "brochure", message, bpages(o.pages));
  }

  const meta = {};
  const pc = bcount(
    src.pageCount ?? OBJ(src.brochureExtraction).pageCount,
    5000,
  );
  if (pc !== null) meta.pageCount = pc;
  setIf(
    meta,
    "model",
    cleanString(src.model ?? OBJ(src.brochureExtraction).model, 80),
  );
  if (structured.length) meta.warnings = structured.slice(0, 100);
  if (Object.keys(meta).length) out.brochureExtraction = meta;

  return { data: out, warnings: strings };
}

/**
 * @param {object} raw     Extracted (or edited) fields
 * @param {{currency?:string}} [opts]
 * @returns {{ data: object, warnings: string[] }}
 * @throws {Error} with .code = "PROJECT_NAME_REQUIRED" when no project name
 */
function normaliseExtracted(
  raw,
  { currency = "INR", isAe = false, isBuilder = false } = {},
) {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const warnings = [];

  const projectName = cleanString(src.projectName, LIMITS.projectName);
  if (!projectName) {
    const err = new Error(
      "Could not detect the project name. Please enter it, or upload a brochure with clear project details.",
    );
    err.code = "PROJECT_NAME_REQUIRED";
    throw err;
  }

  const min = parseNumber(src.budgetMin);
  const max = parseNumber(src.budgetMax);
  const size = parseNumber(src.sizeSqft);
  let budgetMin = min.value;
  let budgetMax = max.value;
  if (min.unitHint || max.unitHint) {
    warnings.push(
      "The price contained lakh/crore text. Values were not converted — please check the amounts are in full rupees.",
    );
  }
  if (budgetMin !== null && budgetMax !== null && budgetMin > budgetMax) {
    [budgetMin, budgetMax] = [budgetMax, budgetMin];
    warnings.push(
      "Minimum price was higher than maximum price, so they were swapped.",
    );
  }
  priceWarnings("Minimum price", budgetMin, currency, warnings);
  priceWarnings("Maximum price", budgetMax, currency, warnings);
  if (
    src.sizeSqft !== null &&
    src.sizeSqft !== undefined &&
    src.sizeSqft !== "" &&
    size.value === null
  ) {
    warnings.push("Size could not be read as a number, so it was left empty.");
  }
  for (const [label, parsed, rawVal] of [
    ["Minimum price", min, src.budgetMin],
    ["Maximum price", max, src.budgetMax],
  ]) {
    if (
      parsed.value === null &&
      rawVal !== null &&
      rawVal !== undefined &&
      rawVal !== ""
    ) {
      warnings.push(
        `${label} could not be read as a number, so it was left empty.`,
      );
    }
  }

  const mapsLink = cleanString(src.mapsLink, LIMITS.mapsLink);
  let safeMapsLink = "";
  if (mapsLink) {
    if (/^https?:\/\//i.test(mapsLink)) safeMapsLink = mapsLink;
    else warnings.push("The maps link is not a valid URL, so it was removed.");
  }

  const data = {
    projectName,
    builderName: cleanString(src.builderName, LIMITS.builderName),
    propertyType: cleanString(src.propertyType, LIMITS.propertyType),
    bhk: cleanString(src.bhk, LIMITS.bhk),
    location: cleanString(src.location, LIMITS.location),
    city: cleanString(src.city, LIMITS.city),
    budgetMin,
    budgetMax,
    sizeSqft: size.value,
    amenities: cleanAmenities(src.amenities),
    parking: toBool(src.parking),
    reraNumber: cleanString(src.reraNumber, LIMITS.reraNumber),
    nearbyMetro: cleanString(src.nearbyMetro, LIMITS.nearbyMetro),
    nearbySchool: cleanString(src.nearbySchool, LIMITS.nearbySchool),
    nearbyHospital: cleanString(src.nearbyHospital, LIMITS.nearbyHospital),
    mapsLink: safeMapsLink,
    description: cleanString(src.description, LIMITS.description),
  };
  if (isAe) Object.assign(data, cleanAeExtras(src, warnings)); // sirf AE
  if (isBuilder) {
    // Structured Builder data (same shape the manual form saves).
    const built = normaliseBuilderData(src, { currency });
    Object.assign(data, built.data);
    for (const w of built.warnings) if (!warnings.includes(w)) warnings.push(w);
  }
  return { data, warnings };
}

/* ---------------- confirm body (owner-edited) ---------------- */
const nullableNumber = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  z.number().finite().nonnegative().nullable(),
);
const str = (max) =>
  z.preprocess(
    (v) => (v === null || v === undefined ? "" : v),
    z.string().max(max),
  );

const B = builderSchemas;
const bOptText = (max) => z.string().trim().max(max).optional();
const bOptUrl = z
  .string()
  .trim()
  .max(1000)
  .optional()
  .or(z.literal(""))
  .nullable();
const bCount = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  z.number().int().nonnegative().max(1000000).nullable().optional(),
);

const confirmBrochureSchema = z.object({
  body: z
    .object({
      projectName: z
        .string()
        .trim()
        .min(1, "Project name is required")
        .max(LIMITS.projectName),
      builderName: str(LIMITS.builderName).optional(),
      propertyType: str(LIMITS.propertyType).optional(),
      bhk: str(LIMITS.bhk).optional(),
      location: str(LIMITS.location).optional(),
      city: str(LIMITS.city).optional(),
      budgetMin: nullableNumber.optional(),
      budgetMax: nullableNumber.optional(),
      sizeSqft: nullableNumber.optional(),
      amenities: z
        .array(z.string().max(LIMITS.amenity))
        .max(LIMITS.amenities)
        .optional(),
      parking: z.boolean().optional(),
      reraNumber: str(LIMITS.reraNumber).optional(),
      nearbyMetro: str(LIMITS.nearbyMetro).optional(),
      nearbySchool: str(LIMITS.nearbySchool).optional(),
      nearbyHospital: str(LIMITS.nearbyHospital).optional(),
      mapsLink: z
        .preprocess(
          (v) => (v === null || v === undefined ? "" : v),
          z
            .string()
            .max(LIMITS.mapsLink)
            .refine(
              (v) => v === "" || /^https?:\/\//i.test(v),
              "Must be a valid URL",
            ),
        )
        .optional(),
      description: str(LIMITS.description).optional(),
      // AE (Dubai) optional fields. IN me normaliseExtracted inhe ignore karta hai.
      permitNumber: str(60).optional(),
      permitExpiry: str(40).optional(),
      permitQrUrl: str(500).optional(),
      developerName: str(150).optional(),
      handoverDate: str(40).optional(),
      escrowAccountNote: str(500).optional(),
      isFreehold: z.boolean().nullable().optional(),
      serviceChargePerSqft: nullableNumber.optional(),
      currency: str(3).optional(),
      isDemo: z.boolean().nullable().optional(),
      portalRefs: z
        .array(
          z.object({ portal: z.string().max(40), ref: z.string().max(100) }),
        )
        .max(20)
        .optional(),
      // ---- Builder structured data (all optional; reuses the manual-form schemas) ----
      projectType: bOptText(60),
      state: bOptText(100),
      country: z.string().trim().toUpperCase().max(8).optional(),
      pinCode: bOptText(12),
      website: bOptUrl,
      projectStatus: bOptText(60),
      launchDate: z.string().max(40).nullable().optional(),
      possessionDate: z.string().max(40).nullable().optional(),
      totalLandArea: B.landAreaSchema.optional(),
      totalTowers: bCount,
      totalFloors: bCount,
      totalUnits: bCount,
      nearby: B.nearbyListSchema.optional(),
      masterPlanUrl: bOptUrl,
      reraAuthority: bOptText(150),
      reraWebsite: bOptUrl,
      phases: z.array(B.phaseSchema).max(30).optional(),
      towers: z.array(B.towerSchema).max(100).optional(),
      configurations: z.array(B.configurationSchema).max(100).optional(),
      specifications: z.array(B.specificationSchema).max(300).optional(),
      charges: B.projectChargesSchema.optional(),
      legalDocuments: z.array(B.legalDocumentSchema).max(100).optional(),
      units: z.array(B.unitSchema).max(3000).optional(),
      brochureExtraction: z
        .object({
          pageCount: z.number().int().min(0).max(5000).nullable().optional(),
          model: z.string().max(80).optional(),
          warnings: z
            .array(
              z.object({
                field: z.string().max(80).optional(),
                message: z.string().max(300),
                pages: z
                  .array(z.number().int().min(1).max(2000))
                  .max(50)
                  .optional(),
              }),
            )
            .max(100)
            .optional(),
        })
        .optional(),
      brochure: z.object({
        url: z.string().url("Brochure URL is invalid"),
        publicId: z.string().max(300).optional().nullable(),
        originalName: z.string().max(300).optional().nullable(),
      }),
      images: z
        .array(z.string().url("Each image must be a valid URL"))
        .max(10)
        .optional(),
    })
    .superRefine(builderCrossCheck),
});

module.exports = {
  normaliseExtracted,
  parseNumber,
  cleanAmenities,
  confirmBrochureSchema,
  MIN_PLAUSIBLE_INR,
  MAX_PLAUSIBLE_INR,
};
