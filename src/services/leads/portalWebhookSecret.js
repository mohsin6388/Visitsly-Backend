/**
 * Per-org secret for the Dubai portal webhook.
 * DB me sirf sha256 hash + last4 rehta hai. Asli secret sirf rotate() ke waqt ek baar milta hai.
 */
const crypto = require("crypto");
const Organization = require("../../models/Organization");
const orgService = require("../saas/orgService");

const sha256 = (s) =>
  crypto.createHash("sha256").update(String(s)).digest("hex");

async function rotate(orgId) {
  const secret = `pwh_${crypto.randomBytes(24).toString("hex")}`; // 192-bit random
  await Organization.updateOne(
    { _id: orgId },
    {
      $set: {
        "leadCapture.portalSecretHash": sha256(secret),
        "leadCapture.portalSecretLast4": secret.slice(-4),
        "leadCapture.portalSecretRotatedAt": new Date(),
      },
    },
  );
  orgService.invalidate(orgId);
  return secret; // caller ko ek hi baar dikhana hai
}

async function status(orgId) {
  const org = await Organization.findById(orgId)
    .select(
      "leadCapture.portalSecretLast4 leadCapture.portalSecretRotatedAt +leadCapture.portalSecretHash",
    )
    .lean();
  const lc = (org && org.leadCapture) || {};
  return {
    hasSecret: Boolean(lc.portalSecretHash),
    last4: lc.portalSecretLast4 || null,
    rotatedAt: lc.portalSecretRotatedAt || null,
  };
}

/** Header "X-Visitsly-Secret: <secret>" ya "Authorization: Bearer <secret>". */
function readFromRequest(req) {
  const h = req.get("x-visitsly-secret");
  if (h) return String(h).trim();
  const a = req.get("authorization") || "";
  const m = a.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : "";
}

async function verifyForOrg(orgId, provided) {
  if (!provided) return false;
  const org = await Organization.findById(orgId)
    .select("+leadCapture.portalSecretHash")
    .lean();
  const stored = org && org.leadCapture && org.leadCapture.portalSecretHash;
  if (!stored) return false;
  const a = Buffer.from(sha256(provided), "hex");
  const b = Buffer.from(String(stored), "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

module.exports = { rotate, status, readFromRequest, verifyForOrg };
