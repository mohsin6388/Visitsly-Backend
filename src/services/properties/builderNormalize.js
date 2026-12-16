/**
 * Builder structured data (Project -> Phases -> Towers -> Configurations -> Units).
 *
 * ONE place that cleans the structure and derives the old summary fields, so
 * manual entry (POST/PATCH /properties) and AI brochure confirm save exactly
 * the same shape.
 *
 *  - stripBuilderStructure : Broker / Agency orgs never save builder-only keys.
 *  - applyBuilderStructure : trims / dedupes / drops empty rooms, then derives
 *                            the legacy summary fields (bhk, sizeSqft, budget,
 *                            reraNumber ...) so listing filters and the AI
 *                            property matcher keep working unchanged.
 *
 * Both are NO-OPS (same object returned) when the body has no builder keys,
 * so every existing Broker / Agency / old-Builder request behaves as before.
 *
 * Never invents data: values that are missing stay missing.
 */
const { BUILDER_ONLY_KEYS } = require("../../validators/propertyValidators");

const TOWER_STRUCTURE_KEYS = [
  "number",
  "status",
  "phaseName",
  "configurationNames",
  "amenities",
  "specifications",
  "source",
];

// Keys whose presence means "this request carries builder structure".
const STRUCTURE_KEYS = [
  "configurations",
  "phases",
  "units",
  "legalDocuments",
  "specifications",
  "charges",
  "nearby",
  "totalLandArea",
  "builderDataVersion",
];

const ARRAY_KEYS = [
  "configurations",
  "phases",
  "units",
  "legalDocuments",
  "specifications",
];
const DATE_KEYS = ["launchDate", "possessionDate"];

const isBuilderOrg = (org) => org?.businessType === "builder";
const isEmpty = (v) =>
  v === undefined ||
  v === null ||
  v === "" ||
  (Array.isArray(v) && v.length === 0);
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const isPositive = (v) => isNum(v) && v > 0;
const hasStructure = (body) =>
  !!body &&
  typeof body === "object" &&
  STRUCTURE_KEYS.some((k) => body[k] !== undefined);

const SQFT_PER = { sqft: 1, sqm: 10.7639, sqyd: 9 };
function toSqft(value, unit) {
  if (!isPositive(value)) return null;
  const f = SQFT_PER[unit || "sqft"];
  return f ? Math.round(value * f * 100) / 100 : null; // acre / hectare / other: not converted
}

/** Trim, drop empty, remove case-insensitive duplicates (keeps first spelling). */
function uniqueStrings(list) {
  if (!Array.isArray(list)) return list;
  const seen = new Set();
  const out = [];
  for (const raw of list) {
    const s = String(raw ?? "").trim();
    const k = s.toLowerCase();
    if (!s || seen.has(k)) continue;
    seen.add(k);
    out.push(s);
  }
  return out;
}

const blankDate = (v) => (v === "" ? null : v);

function dropEmptyArrays(obj, keys) {
  const out = { ...obj };
  for (const k of keys)
    if (Array.isArray(out[k]) && out[k].length === 0) delete out[k];
  return out;
}

// ---------------------------------------------------------------- strip
function stripBuilderStructure(body, org) {
  if (isBuilderOrg(org) || !body || typeof body !== "object") return body;
  const out = { ...body };
  for (const k of BUILDER_ONLY_KEYS) delete out[k];
  if (Array.isArray(out.towers)) {
    out.towers = out.towers.map((t) => {
      const copy = { ...t };
      for (const k of TOWER_STRUCTURE_KEYS) delete copy[k];
      return copy;
    });
  }
  return out;
}

// ---------------------------------------------------------------- clean
function cleanConfiguration(c) {
  const out = { ...c, name: String(c.name || "").trim() };
  if (Array.isArray(c.rooms)) {
    // Only rooms that really exist: no blank names, no zero counts.
    out.rooms = c.rooms
      .map((r) => ({
        ...r,
        type: String(r?.type || "").trim(),
        count: isNum(r?.count) ? r.count : 1,
      }))
      .filter((r) => r.type && r.count > 0);
  }
  if (Array.isArray(c.towerNames)) out.towerNames = uniqueStrings(c.towerNames);
  if (Array.isArray(c.phaseNames)) out.phaseNames = uniqueStrings(c.phaseNames);
  if (Array.isArray(c.floorPlanUrls))
    out.floorPlanUrls = uniqueStrings(c.floorPlanUrls);
  return dropEmptyArrays(out, ["rooms", "towerNames", "phaseNames"]);
}

function cleanPhase(p) {
  const out = {
    ...p,
    name: String(p.name || "").trim(),
    registrationDate: blankDate(p.registrationDate),
    proposedCompletionDate: blankDate(p.proposedCompletionDate),
  };
  if (typeof out.reraNumber === "string")
    out.reraNumber = out.reraNumber.trim(); // exactly as printed otherwise
  if (Array.isArray(p.towerNames)) out.towerNames = uniqueStrings(p.towerNames);
  return dropEmptyArrays(out, ["towerNames"]);
}

function cleanLegalDoc(d) {
  return {
    ...d,
    issuedDate: blankDate(d.issuedDate),
    expiryDate: blankDate(d.expiryDate),
  };
}

function cleanTowerStructure(t) {
  const out = { ...t };
  if (Array.isArray(t.configurationNames))
    out.configurationNames = uniqueStrings(t.configurationNames);
  if (Array.isArray(t.amenities)) out.amenities = uniqueStrings(t.amenities);
  return dropEmptyArrays(out, [
    "configurationNames",
    "amenities",
    "specifications",
  ]);
}

function cleanNearby(n) {
  const out = {};
  for (const [k, v] of Object.entries(n || {})) {
    const list = uniqueStrings(v);
    if (Array.isArray(list) && list.length) out[k] = list;
  }
  return out;
}

// ---------------------------------------------------------------- derive
function derivedBhk(configs) {
  const nums = configs.map((c) => c.bhk).filter(isPositive);
  if (nums.length) {
    const lo = Math.min(...nums);
    const hi = Math.max(...nums);
    return lo === hi ? String(lo) : `${lo}-${hi}`;
  }
  return configs.some((c) => c.bhk === 0) ? "Studio" : null;
}

function derivedSize(configs) {
  const pick = (key) => {
    const v = configs
      .map((c) => toSqft(c.areas?.[key], c.areas?.unit))
      .filter(isPositive);
    return v.length ? Math.min(...v) : null;
  };
  // same preference the tower summary uses: super built-up first, then carpet
  return pick("superBuiltUpArea") ?? pick("builtUpArea") ?? pick("carpetArea");
}

function derivedBudget(body) {
  const configs = body.configurations || [];
  const lows = [];
  const highs = [];
  for (const c of configs) {
    const lo = c.pricing?.startingPrice;
    const hi = c.pricing?.maxPrice;
    if (isPositive(lo)) lows.push(lo);
    if (isPositive(hi)) highs.push(hi);
    else if (isPositive(lo)) highs.push(lo);
  }
  if (!lows.length) {
    const ch = body.charges || {};
    const lo = [ch.priceMin, ch.basePrice].find(isPositive);
    const hi = [ch.priceMax, ch.priceMin, ch.basePrice].find(isPositive);
    if (lo) lows.push(lo);
    if (hi) highs.push(hi);
  }
  if (!lows.length || !highs.length) return null;
  return { min: Math.min(...lows), max: Math.max(...highs) };
}

/** Fill a legacy field only when the client is asking for it to be derived. */
const wantsDerived = (body, key, isCreate) =>
  isCreate ? isEmpty(body[key]) : key in body && isEmpty(body[key]);

function applyBuilderStructure(body, org, { isCreate = false } = {}) {
  if (!isBuilderOrg(org) || !hasStructure(body)) return body;
  let out = { ...body };

  // ---- clean ----
  for (const k of DATE_KEYS) if (k in out) out[k] = blankDate(out[k]);
  if (Array.isArray(out.configurations))
    out.configurations = out.configurations.map(cleanConfiguration);
  if (Array.isArray(out.phases)) out.phases = out.phases.map(cleanPhase);
  if (Array.isArray(out.legalDocuments))
    out.legalDocuments = out.legalDocuments.map(cleanLegalDoc);
  if (Array.isArray(out.towers))
    out.towers = out.towers.map(cleanTowerStructure);
  if (Array.isArray(out.amenities))
    out.amenities = uniqueStrings(out.amenities);
  if (out.nearby) {
    out.nearby = cleanNearby(out.nearby);
    if (!Object.keys(out.nearby).length) delete out.nearby;
  }
  if (isCreate) out = dropEmptyArrays(out, ARRAY_KEYS);

  // ---- derive legacy summary fields (the matcher / filters / AI prompt read these) ----
  const configs = Array.isArray(out.configurations) ? out.configurations : [];
  if (configs.length) {
    const bhk = derivedBhk(configs);
    if (bhk) out.bhk = bhk;
    const size = derivedSize(configs);
    if (size !== null) out.sizeSqft = size;

    const sent = isCreate || ("budgetMin" in out && "budgetMax" in out);
    if (sent && out.budgetMin == null && out.budgetMax == null) {
      const b = derivedBudget(out);
      if (b) {
        out.budgetMin = b.min;
        out.budgetMax = b.max;
      }
    }
    if (wantsDerived(out, "floorPlanUrl", isCreate)) {
      const first = configs.flatMap((c) => c.floorPlanUrls || [])[0];
      if (first) out.floorPlanUrl = first;
    }
  } else if (out.charges) {
    const sent = isCreate || ("budgetMin" in out && "budgetMax" in out);
    if (sent && out.budgetMin == null && out.budgetMax == null) {
      const b = derivedBudget(out);
      if (b) {
        out.budgetMin = b.min;
        out.budgetMax = b.max;
      }
    }
  }

  // Each phase has its own RERA number; keep the old single field readable too.
  if (Array.isArray(out.phases) && wantsDerived(out, "reraNumber", isCreate)) {
    const nums = uniqueStrings(out.phases.map((p) => p.reraNumber));
    if (nums.length) out.reraNumber = nums.join(", ");
  }

  // Old single-string "nearby" fields stay filled so existing screens / AI prompt keep working.
  if (out.nearby) {
    const legacy = {
      nearbyMetro: "metro",
      nearbySchool: "schools",
      nearbyHospital: "hospitals",
    };
    for (const [oldKey, listKey] of Object.entries(legacy)) {
      const list = out.nearby[listKey];
      if (list?.length && wantsDerived(out, oldKey, isCreate))
        out[oldKey] = list.join(", ");
    }
  }

  if (
    isEmpty(out.totalTowers) &&
    !("totalTowers" in body) &&
    Array.isArray(out.towers) &&
    out.towers.length
  ) {
    out.totalTowers = out.towers.length;
  }

  out.builderDataVersion = 2;
  return out;
}

module.exports = {
  stripBuilderStructure,
  applyBuilderStructure,
  hasStructure,
  uniqueStrings,
  toSqft,
  TOWER_STRUCTURE_KEYS,
};
