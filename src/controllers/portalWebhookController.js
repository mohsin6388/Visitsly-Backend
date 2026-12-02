const asyncHandler = require("../utils/asyncHandler");
const ApiError = require("../utils/ApiError");
const ApiResponse = require("../utils/ApiResponse");
const logger = require("../utils/logger");
const AuditLog = require("../models/AuditLog");
const tenantContext = require("../context/tenantContext");
const {
  captureLead,
  orgByCaptureKey,
  ensureCaptureKey,
} = require("../services/leads/leadCapture");
const { isAeOrg } = require("../services/compliance/aeFields");
const secrets = require("../services/leads/portalWebhookSecret");
const {
  PORTALS,
  mapPortalPayload,
} = require("../services/leads/portalWebhookMapper");

/**
 * Dubai portal webhook (Property Finder / Bayut / Dubizzle). Sirf AE orgs.
 * POST /api/inbound/portal/:key/:portal   header: X-Visitsly-Secret
 */
const receive = asyncHandler(async (req, res) => {
  const portal = String(req.params.portal || "").toLowerCase();
  if (!PORTALS.includes(portal)) throw ApiError.notFound("Not found");
  const org = await orgByCaptureKey(req.params.key);
  if (!org || !isAeOrg(org)) throw ApiError.notFound("Not found"); // India orgs: endpoint exist hi nahi karta
  if (["suspended", "cancelled"].includes(org.status))
    throw ApiError.forbidden("Not active");
  const okSecret = await secrets.verifyForOrg(
    org._id,
    secrets.readFromRequest(req),
  );
  if (!okSecret) throw ApiError.unauthorized("Invalid webhook secret");

  const items = (Array.isArray(req.body) ? req.body : [req.body || {}]).slice(
    0,
    50,
  );
  const out = {
    received: items.length,
    created: 0,
    repeat: 0,
    duplicate: 0,
    skipped: 0,
    failed: 0,
  };

  await tenantContext.run(org, async () => {
    for (const item of items) {
      try {
        const m = mapPortalPayload(portal, item);
        const r = await captureLead({
          name: m.name,
          phone: m.phone,
          email: m.email,
          message: m.message,
          project: m.project,
          listingRef: m.listingRef,
          source: portal,
          sourceDetail:
            [`${m.leadType} lead`, m.agent ? `agent ${m.agent}` : null]
              .filter(Boolean)
              .join(" · ") || undefined,
          externalId: m.externalId,
        });
        if (!r.lead) {
          out.skipped++;
          logger.warn("[portal-webhook] no phone/email in payload", { portal });
        } else if (r.reason === "duplicate_event") out.duplicate++;
        else if (r.created) out.created++;
        else out.repeat++;
      } catch (err) {
        out.failed++;
        logger.error("[portal-webhook] lead failed", {
          portal,
          error: err.message,
        });
      }
    }
  });

  // Kuch fail hua to 500: portal retry karega, externalId se duplicate nahi banega.
  if (out.failed) return res.status(500).json({ success: false, ...out });
  return new ApiResponse(200, { ok: true, ...out }).send(res);
});

/* ---------------- Owner-only (route par roleGuard.org("owner")) ---------------- */

function apiBase(req) {
  return (process.env.PUBLIC_API_URL || `${req.protocol}://${req.get("host")}`)
    .replace(/\/+$/, "")
    .replace(/\/api$/, "");
}

async function view(req) {
  const key = await ensureCaptureKey(req.org._id);
  const st = await secrets.status(req.org._id);
  const base = apiBase(req);
  return {
    ...st,
    header: "X-Visitsly-Secret",
    urls: Object.fromEntries(
      PORTALS.map((p) => [p, `${base}/api/inbound/portal/${key}/${p}`]),
    ),
  };
}

const ownerStatus = asyncHandler(async (req, res) => {
  if (!isAeOrg(req.org)) throw ApiError.notFound("Not available");
  return new ApiResponse(200, await view(req)).send(res);
});

/** Pehli baar = generate, baad me = rotate (purana secret turant band). Secret sirf yahin ek baar. */
const ownerRotate = asyncHandler(async (req, res) => {
  if (!isAeOrg(req.org)) throw ApiError.notFound("Not available");
  const secret = await secrets.rotate(req.org._id);
  await AuditLog.create({
    userId: req.user.actorId,
    action: "org.portal_webhook.rotate",
    meta: {},
    ip: req.ip,
  });
  return new ApiResponse(
    200,
    { ...(await view(req)), secret },
    "Secret created. Copy it now: it will not be shown again.",
  ).send(res);
});

module.exports = { receive, ownerStatus, ownerRotate };
