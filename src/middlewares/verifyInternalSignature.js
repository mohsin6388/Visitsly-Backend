const crypto = require("crypto");
const env = require("../config/env");
const logger = require("../utils/logger");
const { safeEqual } = require("../utils/safeCompare");

/**
 * Authenticates server-to-server calls from BulkAutopilot (no user session).
 *
 *   X-BulkAutopilot-Timestamp : unix seconds (must be within 5 minutes)
 *   X-BulkAutopilot-Signature : "sha256=" + HMAC_SHA256(
 *       BULKAUTOPILOT_REGISTRY_SECRET,
 *       `${timestamp}.${METHOD}.${path-without-query}.${rawBody}` )
 *
 * Without BULKAUTOPILOT_REGISTRY_SECRET the endpoints do not exist (404).
 */
const MAX_SKEW_SEC = 5 * 60;

function expectedSignature(secret, timestamp, method, path, rawBody) {
  return (
    "sha256=" +
    crypto
      .createHmac("sha256", secret)
      .update(
        `${timestamp}.${String(method).toUpperCase()}.${path}.${rawBody || ""}`,
      )
      .digest("hex")
  );
}

function verifyInternalSignature(req, res, next) {
  const secret = env.bulkAutopilot && env.bulkAutopilot.registrySecret;
  if (!secret) return res.sendStatus(404);

  const timestamp = req.get("X-BulkAutopilot-Timestamp");
  const signature = req.get("X-BulkAutopilot-Signature");
  const ts = Number(timestamp);
  if (
    !signature ||
    !Number.isFinite(ts) ||
    Math.abs(Date.now() / 1000 - ts) > MAX_SKEW_SEC
  ) {
    logger.warn(
      "[internal] Rejected request: missing/expired signature headers",
    );
    return res.sendStatus(401);
  }

  const path = String(req.originalUrl || req.url || "").split("?")[0];
  const raw = req.rawBody ? req.rawBody.toString("utf8") : "";
  if (
    !safeEqual(
      signature,
      expectedSignature(secret, timestamp, req.method, path, raw),
    )
  ) {
    logger.warn("[internal] Rejected request: signature mismatch");
    return res.sendStatus(401);
  }
  return next();
}

module.exports = verifyInternalSignature;
module.exports.expectedSignature = expectedSignature;
