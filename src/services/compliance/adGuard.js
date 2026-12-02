/**
 * Ad guard (sirf AE / Dubai orgs ke liye).
 *
 * Property-specific outbound message (AI reply jo property share kare, campaign,
 * brochure send, quote) tabhi jaaye jab property par advertising permit number ho
 * aur permit ki expiry guzri na ho.
 *
 *   ADGUARD_ENFORCE=true|false   (default false)
 *     false => sirf check + "wouldBlock" batata hai, message rukta NAHI (shuru me kuch na toote).
 *     true  => block hota hai.
 *
 * India (IN) ya missing country: hamesha { applies: false, allowed: true }. Koi asar nahi.
 *
 * Permit / advertising rules legal hain: verify with local counsel.
 * Yeh file koi asli permit number store ya generate nahi karti, sirf check karti hai.
 *
 * Sirf property share karne wale outbound par lagao. Customer ke normal reply, visit
 * confirmation jaise messages par nahi.
 */
const { getMarket } = require("../../config/markets");
const orgTime = require("../../utils/time");
const { isAeOrg } = require("./aeFields");

const CODES = {
  PERMIT_MISSING: "permit_missing",
  PERMIT_EXPIRED: "permit_expired",
};

function isEnforced() {
  return (
    String(process.env.ADGUARD_ENFORCE || "")
      .trim()
      .toLowerCase() === "true"
  );
}

/** permitExpiry (Date / ISO string) -> us din ka Gulf time 23:59:59 (ms) ya null. */
function expiryEndMs(permitExpiry) {
  if (!permitExpiry) return null;
  const d = new Date(permitExpiry);
  if (Number.isNaN(d.getTime())) return null;
  const ymd = d.toISOString().slice(0, 10);
  const tz = getMarket("AE").timezone;
  return orgTime.atLocal(tz, ymd, "23:59").getTime() + 59999;
}

function messageFor(code, property) {
  const name = (property && property.projectName) || "This property";
  if (code === CODES.PERMIT_MISSING) {
    return `${name} has no advertising permit number on file, so it can't be shared yet. Add the permit number in the property details.`;
  }
  if (code === CODES.PERMIT_EXPIRED) {
    return `The advertising permit for ${name} has expired, so it can't be shared. Update the permit details to share it again.`;
  }
  return "";
}

/**
 * checkProperty({ property, org, now? }) ->
 *   { applies, allowed, wouldBlock, enforced, code, reason }
 *   applies    : false => AE nahi, guard ka koi matlab nahi
 *   wouldBlock : permit me problem hai (enforce off ho tab bhi true aata hai, logging ke liye)
 *   allowed    : bhejna theek hai? (= !(enforced && wouldBlock))
 * permitExpiry khaali ho aur permitNumber ho => expiry "guzri nahi" maani jaati hai.
 */
function checkProperty({ property, org, now = Date.now() } = {}) {
  if (!isAeOrg(org)) {
    return {
      applies: false,
      allowed: true,
      wouldBlock: false,
      enforced: false,
      code: null,
      reason: null,
    };
  }
  const enforced = isEnforced();
  const permit = String((property && property.permitNumber) || "").trim();

  let code = null;
  if (!permit) {
    code = CODES.PERMIT_MISSING;
  } else {
    const end = expiryEndMs(property.permitExpiry);
    if (end !== null && now > end) code = CODES.PERMIT_EXPIRED;
  }

  const wouldBlock = !!code;
  return {
    applies: true,
    allowed: !(enforced && wouldBlock),
    wouldBlock,
    enforced,
    code,
    reason: code ? messageFor(code, property) : null,
  };
}

/**
 * filterProperties({ properties, org, now? }) -> { allowed: [...], blocked: [{ property, code, reason }], flagged: [...] }
 * AI ko property list dene se pehle use karo. Non-AE par sab allowed.
 * Enforce off ho to bhi sab allowed, par wouldBlock wali properties "flagged" me aati hain (logging).
 */
function filterProperties({ properties = [], org, now } = {}) {
  const allowed = [];
  const blocked = [];
  const flagged = [];
  for (const property of properties) {
    const r = checkProperty({ property, org, now });
    if (r.wouldBlock)
      flagged.push({ property, code: r.code, reason: r.reason });
    if (r.allowed) allowed.push(property);
    else blocked.push({ property, code: r.code, reason: r.reason });
  }
  return { allowed, blocked, flagged };
}

/** API / UI ke liye saaf error payload (Step 4 me ApiError ke details me jaayega). */
function blockedPayload(property, result) {
  return {
    code: "AD_GUARD_BLOCKED",
    reasonCode: result.code,
    message: result.reason,
    propertyId: property && property._id ? String(property._id) : null,
    projectName: (property && property.projectName) || null,
  };
}

/**
 * AI ke liye: block hui property par kya bolna hai (Step 4a me prompt me jaayega).
 * Customer ki language me jawab dena AI ka kaam hai; yahan sirf instruction hai.
 */
function aiHandoffInstruction(blocked = []) {
  if (!blocked.length) return "";
  const names = blocked
    .map((b) => b.property && b.property.projectName)
    .filter(Boolean);
  return [
    "COMPLIANCE NOTE: Do not share details, prices, brochures or links for these properties right now:",
    names.length
      ? names.map((n) => `- ${n}`).join("\n")
      : "- (unnamed property)",
    "If the customer asks about them, politely say that one of our agents will share the details shortly. Do not mention permits or internal checks.",
  ].join("\n");
}

/**
 * Block hone par customer ko jaane wala chhota text (WhatsApp). English / Arabic (AE market).
 * Permit ya internal check ka zikr nahi. Language unknown => English.
 */
function agentHandoffText(language) {
  const lang = String(language || "")
    .trim()
    .toLowerCase();
  if (
    lang === "arabic" ||
    lang === "ar" ||
    lang.startsWith("ar-") ||
    lang === "العربية"
  ) {
    return "سيقوم أحد وكلائنا بمشاركة التفاصيل معك قريبًا.";
  }
  return "One of our agents will share the details with you shortly.";
}

module.exports = {
  CODES,
  isEnforced,
  checkProperty,
  filterProperties,
  blockedPayload,
  aiHandoffInstruction,
  agentHandoffText,
};
