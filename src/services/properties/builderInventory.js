// Builder inventory helpers: strip for non-builders, derive totals on the server.

const TOWER_BUILDER_FIELDS = [
  "ratePerSqft",
  "unitMix",
  "totalUnits",
  "availableUnits",
  "inventoryUpdatedAt",
];

const isBuilderOrg = (org) => org?.businessType === "builder";
const hasMix = (t) => Array.isArray(t?.unitMix) && t.unitMix.length > 0;
const sum = (list, key) => list.reduce((n, x) => n + (x[key] || 0), 0);

// Non-builder org: builder-only fields are never saved.
function stripBuilderFields(body, org) {
  if (isBuilderOrg(org) || !body || typeof body !== "object") return body;
  const out = { ...body };
  delete out.inventory;
  if (Array.isArray(out.towers)) {
    out.towers = out.towers.map((t) => {
      const copy = { ...t };
      for (const k of TOWER_BUILDER_FIELDS) delete copy[k];
      return copy;
    });
  }
  return out;
}

// Run BEFORE deriveSummaryFromTowers: fills unitTypes, area ranges and tower totals.
function fillTowersFromUnitMix(body, now = new Date()) {
  if (!Array.isArray(body?.towers)) return body;
  const towers = body.towers.map((t) => {
    if (!hasMix(t)) return t;
    const out = {
      ...t,
      unitTypes: [...new Set(t.unitMix.map((u) => u.bhk))],
      totalUnits: sum(t.unitMix, "totalUnits"),
      availableUnits: sum(t.unitMix, "availableUnits"),
      inventoryUpdatedAt: now,
    };
    const range = (key, minKey, maxKey) => {
      const vals = t.unitMix.map((u) => u[key]).filter((v) => v > 0);
      if (!vals.length) return;
      out[minKey] = Math.min(...vals);
      out[maxKey] = Math.max(...vals);
    };
    range("superArea", "superBuiltUpMin", "superBuiltUpMax");
    range("carpetArea", "carpetMin", "carpetMax");
    return out;
  });
  return { ...body, towers };
}

// Run AFTER deriveSummaryFromTowers: property totals and (only if empty) budget.
function summariseInventory(body, { isCreate = false, now = new Date() } = {}) {
  const towers = body?.towers;
  if (!Array.isArray(towers) || !towers.some(hasMix)) return body;

  const out = {
    ...body,
    inventory: {
      totalTowers: towers.length,
      totalUnits: sum(towers.filter(hasMix), "totalUnits"),
      availableUnits: sum(towers.filter(hasMix), "availableUnits"),
      updatedAt: now,
    },
  };

  // On update, derive only when the client sent both budget fields empty.
  const sent = isCreate || ("budgetMin" in body && "budgetMax" in body);
  if (sent && body.budgetMin == null && body.budgetMax == null) {
    const prices = towers
      .flatMap((t) =>
        (t.unitMix || []).map(
          (u) => (u.ratePerSqft ?? t.ratePerSqft) * u.superArea,
        ),
      )
      .filter((v) => v > 0);
    if (prices.length) {
      out.budgetMin = Math.round(Math.min(...prices));
      out.budgetMax = Math.round(Math.max(...prices));
    }
  }
  return out;
}

module.exports = {
  isBuilderOrg,
  stripBuilderFields,
  fillTowersFromUnitMix,
  summariseInventory,
};
