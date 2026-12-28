const asyncHandler = require("../utils/asyncHandler");
const WebhookRoute = require("../models/WebhookRoute");
const ownership = require("../services/whatsapp/webhookOwnership");
const forwarder = require("../services/whatsapp/bulkAutopilotForwarder");
const logger = require("../utils/logger");

/**
 * Server-to-server registry: BulkAutopilot tells Visitsly which Meta phone
 * numbers / WABAs are BulkAutopilot's, so the shared webhook can route them.
 * Authenticated by middlewares/verifyInternalSignature (HMAC), not by a user.
 *
 * Registering a WABA covers all of its numbers (also numbers added later).
 */
const META_ID = /^\d{6,32}$/;

function readIds(body) {
  const b = body || {};
  const items = [];
  const errors = [];
  for (const [field, kind] of [
    ["phoneNumberId", "phone_number_id"],
    ["wabaId", "waba_id"],
  ]) {
    if (b[field] === undefined || b[field] === null || b[field] === "")
      continue;
    const id = String(b[field]).trim();
    if (!META_ID.test(id)) errors.push(`${field} must be the numeric Meta id`);
    else items.push({ kind, externalId: id });
  }
  if (!items.length && !errors.length)
    errors.push("Provide phoneNumberId and/or wabaId");
  return { items, errors };
}

/** POST /api/internal/bulkautopilot/routes  { phoneNumberId?, wabaId?, label? } */
const register = asyncHandler(async (req, res) => {
  const { items, errors } = readIds(req.body);
  if (errors.length)
    return res.status(400).json({ success: false, message: errors.join("; ") });
  const label = req.body.label ? String(req.body.label).slice(0, 120) : null;

  // An asset that a Visitsly workspace already owns can never be registered.
  const conflicts = [];
  for (const it of items) {
    const owned =
      it.kind === "phone_number_id"
        ? await ownership.visitslyOwnsPhone(it.externalId)
        : await ownership.visitslyOwnsWaba(it.externalId);
    if (owned) conflicts.push(it);
  }
  // A WABA can be shared by both products. If only the WABA belongs to Visitsly,
  // the phone number can still be registered: phone_number_id routing is checked
  // before WABA ownership, so its messages reach BulkAutopilot.
  const phoneIsFree =
    items.some((i) => i.kind === "phone_number_id") &&
    !conflicts.some((c) => c.kind === "phone_number_id");
  if (conflicts.length && !phoneIsFree) {
    logger.warn(
      "[internal] BulkAutopilot tried to register an asset owned by Visitsly",
      {
        conflicts: conflicts.map((c) => `${c.kind}:${c.externalId}`),
      },
    );
    return res.status(409).json({
      success: false,
      message:
        "This WhatsApp asset is already connected to a Visitsly workspace.",
      conflicts,
    });
  }

  const allowed = items.filter((it) => !conflicts.includes(it));
  for (const it of allowed) {
    try {
      await WebhookRoute.updateOne(
        { kind: it.kind, externalId: it.externalId },
        { $set: { product: "bulkautopilot", status: "active", label } },
        { upsert: true },
      );
    } catch (err) {
      if (err.code !== 11000) throw err; // concurrent identical registration: already there
    }
  }
  ownership.invalidate();
  logger.info("[internal] BulkAutopilot routes registered", {
    routes: allowed.map((i) => `${i.kind}:${i.externalId}`),
  });
  return res.json({
    success: true,
    data: { registered: allowed, skipped: conflicts },
  });
});

/** POST /api/internal/bulkautopilot/routes/remove  { phoneNumberId?, wabaId? } */
const unregister = asyncHandler(async (req, res) => {
  const { items, errors } = readIds(req.body);
  if (errors.length)
    return res.status(400).json({ success: false, message: errors.join("; ") });
  let removed = 0;
  for (const it of items) {
    const r = await WebhookRoute.deleteOne({
      product: "bulkautopilot",
      kind: it.kind,
      externalId: it.externalId,
    });
    removed += r.deletedCount || 0;
  }
  ownership.invalidate();
  return res.json({ success: true, data: { removed } });
});

/** GET /api/internal/bulkautopilot/routes?phoneNumberId=..&wabaId=.. -> who owns it now */
const lookup = asyncHandler(async (req, res) => {
  const owner = await ownership.resolveOwner({
    phoneNumberId: req.query.phoneNumberId,
    wabaId: req.query.wabaId,
  });
  return res.json({ success: true, data: { owner } });
});

/** GET /api/internal/bulkautopilot/forward-stats -> outbox counts by status */
const forwardStats = asyncHandler(async (req, res) => {
  return res.json({
    success: true,
    data: {
      outbox: await forwarder.stats(),
      problem: forwarder.configProblem(),
    },
  });
});

module.exports = { register, unregister, lookup, forwardStats };
