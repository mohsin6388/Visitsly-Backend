const crypto = require("crypto");
const env = require("../config/env");
const logger = require("../utils/logger");
const ownership = require("../services/whatsapp/webhookOwnership");
const forwarder = require("../services/whatsapp/bulkAutopilotForwarder");

/**
 * Central Meta webhook dispatcher. Mounted on POST /api/whatsapp/webhook AFTER
 * verifyMetaSignature, so it only ever sees payloads Meta really sent.
 *
 *  - Splits the verified payload per `change` by owning product.
 *  - BulkAutopilot's changes go to the durable outbox (one job per change,
 *    verbatim, wrapped in the original envelope: object / entry.id / entry.time).
 *  - Whatever is left replaces req.body and falls through to the EXISTING
 *    Visitsly receiveWebhook -> handleWebhook, unchanged. A change is therefore
 *    processed by exactly one product.
 *  - If nothing belongs to Visitsly, the request is acknowledged here.
 *
 * Disabled (BULKAUTOPILOT_ENABLED unset) or misconfigured -> straight
 * pass-through, i.e. exactly the legacy behaviour. Visitsly events are never
 * dropped because of BulkAutopilot configuration problems.
 */

let warnedMisconfigured = false;

function parsePayload(req) {
  // Prefer the pristine raw bytes Meta signed; req.body has been through
  // express-mongo-sanitize.
  if (req.rawBody && req.rawBody.length) {
    try {
      return JSON.parse(req.rawBody.toString("utf8"));
    } catch (_) {
      /* fall back to the parsed body */
    }
  }
  return req.body;
}

/**
 * Pure splitting logic (no I/O besides `resolveOwner`), exported for tests.
 * Returns { visitsly: payload|null, forwards: [{eventKey, body, meta}] }.
 */
async function splitPayload(
  payload,
  resolveOwner,
  { forwardUnmatched = false } = {},
) {
  const { OWNER, idsFromChange } = ownership;
  const { entry: entries, ...envelope } = payload;
  const visitslyEntries = [];
  const forwards = [];

  for (const entry of entries) {
    const changes =
      entry && Array.isArray(entry.changes) ? entry.changes : null;
    if (!changes) {
      visitslyEntries.push(entry); // unknown shape -> legacy path decides
      continue;
    }
    const { changes: _omit, ...entryMeta } = entry;
    const keep = [];
    for (const change of changes) {
      const ids = idsFromChange(entry, change);
      let owner = await resolveOwner(ids);
      if (owner === OWNER.UNMATCHED) {
        owner = forwardUnmatched ? OWNER.BULKAUTOPILOT : OWNER.VISITSLY;
      }
      if (owner === OWNER.BULKAUTOPILOT) {
        const body = JSON.stringify({
          ...envelope,
          entry: [{ ...entryMeta, changes: [change] }],
        });
        forwards.push({
          eventKey:
            "ba:" +
            crypto
              .createHash("sha256")
              .update(`${entry.id}|${JSON.stringify(change)}`)
              .digest("hex"),
          body,
          meta: {
            phoneNumberId: ids.phoneNumberId ? String(ids.phoneNumberId) : null,
            wabaId: ids.wabaId ? String(ids.wabaId) : null,
            field: change?.field || null,
          },
        });
      } else {
        keep.push(change);
      }
    }
    if (keep.length) visitslyEntries.push({ ...entryMeta, changes: keep });
  }

  // Nothing carved out -> hand over the ORIGINAL object untouched.
  if (!forwards.length) return { visitsly: payload, forwards };
  return {
    visitsly: visitslyEntries.length
      ? { ...envelope, entry: visitslyEntries }
      : null,
    forwards,
  };
}

async function dispatchWhatsappWebhook(req, res, next) {
  const c = env.bulkAutopilot;
  if (!c || !c.enabled) return next();

  const problem = forwarder.configProblem();
  if (problem) {
    if (!warnedMisconfigured) {
      warnedMisconfigured = true;
      logger.error(
        `[webhook-router] BulkAutopilot routing skipped, handling everything as Visitsly: ${problem}`,
      );
    }
    return next();
  }

  try {
    const payload = parsePayload(req);
    if (
      !payload ||
      payload.object !== "whatsapp_business_account" ||
      !Array.isArray(payload.entry)
    ) {
      return next();
    }

    const { visitsly, forwards } = await splitPayload(
      payload,
      ownership.resolveOwner,
      {
        forwardUnmatched: c.forwardUnmatched,
      },
    );

    if (forwards.length) {
      // Durable BEFORE we acknowledge Meta. If this throws we answer 503 and
      // Meta retries the whole POST (Visitsly's part has not run yet).
      const { created, duplicates } = await forwarder.enqueue(forwards);
      logger.info("[webhook-router] Routed webhook", {
        bulkautopilotNew: created.length,
        bulkautopilotDuplicate: duplicates,
        visitslyKept: visitsly ? "yes" : "no",
      });
      setImmediate(() => forwarder.deliverSoon(created));
    }

    if (!visitsly) return res.status(200).json({ ok: true });
    req.body = visitsly;
    return next();
  } catch (err) {
    logger.error("[webhook-router] Dispatch failed; asking Meta to retry", {
      error: err.message,
    });
    return res.sendStatus(503);
  }
}

module.exports = dispatchWhatsappWebhook;
module.exports.splitPayload = splitPayload;
