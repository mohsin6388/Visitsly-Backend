/**
 * UAE portal lead (Property Finder / Bayut / Dubizzle) ki listing reference se hamari Property dhundo.
 * Property.portalRefs = [{ portal, ref }] me match karta hai.
 *
 * Sirf AE org + AE portal + listingRef ho tab chalta hai. Baaki sab me null (India me koi asar nahi,
 * koi DB query nahi). Koi bhi error => null (lead capture purane tareeke se chalta rahe).
 */
const Property = require("../../models/Property");
const { isAeOrg } = require("../compliance/aeFields");
const logger = require("../../utils/logger");

const AE_PORTALS = ["propertyfinder", "bayut", "dubizzle"];

function escapeRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** findByListingRef({ org, source, listingRef }) -> { _id, projectName } ya null */
async function findByListingRef({ org, source, listingRef } = {}) {
  try {
    if (!isAeOrg(org)) return null;
    const portal = String(source || "")
      .trim()
      .toLowerCase();
    if (!AE_PORTALS.includes(portal)) return null;
    const ref = String(listingRef || "").trim();
    if (!ref || ref.length > 60) return null;
    const property = await Property.findOne({
      ownerId: org.ownerUserId,
      isActive: { $ne: false },
      portalRefs: {
        $elemMatch: { portal, ref: new RegExp(`^${escapeRe(ref)}$`, "i") },
      },
    })
      .select("projectName")
      .lean();
    return property || null;
  } catch (err) {
    logger.warn("[capture] portal listing match failed", {
      error: err.message,
    });
    return null;
  }
}

module.exports = { findByListingRef };
