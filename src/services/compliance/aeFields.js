// AE (Dubai) property ke optional fields ka chhota helper.
// Yeh sirf data fields hain. Permit / escrow / BRN se jude legal rules:
// verify with local counsel. Koi asli number yahan hardcode nahi hai.

const AE_PROPERTY_FIELDS = [
  "permitNumber",
  "permitExpiry",
  "permitQrUrl",
  "developerName",
  "handoverDate",
  "escrowAccountNote",
  "isFreehold",
  "serviceChargePerSqft",
  "currency",
  "isDemo",
  "portalRefs",
];

// Sirf country === "AE" par true. Missing / IN / kuch bhi aur => false (purana behavior).
function isAeOrg(org) {
  return (
    String((org && org.country) || "")
      .trim()
      .toUpperCase() === "AE"
  );
}

// Non-AE org: body se AE fields hata do (IN me kuch save nahi hoga).
function stripAeFields(body, org) {
  if (isAeOrg(org) || !body || typeof body !== "object") return body;
  const out = { ...body };
  for (const k of AE_PROPERTY_FIELDS) delete out[k];
  return out;
}

// AE org: row me se sirf bhari hui AE fields nikalo. Non-AE => {}.
function pickAeFields(row, org) {
  if (!isAeOrg(org) || !row) return {};
  const out = {};
  for (const k of AE_PROPERTY_FIELDS) {
    const v = row[k];
    if (v === undefined || v === null || v === "") continue;
    if (Array.isArray(v) && v.length === 0) continue;
    out[k] = v;
  }
  return out;
}

module.exports = { AE_PROPERTY_FIELDS, isAeOrg, stripAeFields, pickAeFields };
