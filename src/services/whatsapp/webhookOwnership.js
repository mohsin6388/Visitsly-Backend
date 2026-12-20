const Organization = require("../../models/Organization");
const WebhookRoute = require("../../models/WebhookRoute");
const orgService = require("../saas/orgService");
const env = require("../../config/env");
const logger = require("../../utils/logger");

/**
 * Decides which product owns a Meta webhook `change`.
 *
 * Priority (Visitsly always wins, so existing tenants can never be hijacked):
 *   1. phone_number_id owned by a Visitsly workspace      -> visitsly
 *   2. phone_number_id registered for BulkAutopilot       -> bulkautopilot
 *   3. WABA id owned by a Visitsly workspace              -> visitsly
 *   4. WABA id registered for BulkAutopilot               -> bulkautopilot
 *   5. nobody claims it                                   -> unmatched
 *
 * Events without a phone_number_id (account_update, message_template_*,
 * phone_number_*, account_review_update ...) are matched by WABA id
 * (`entry.id`, or `value.waba_info.waba_id`).
 *
 * Results are cached briefly so a busy BulkAutopilot campaign does not turn
 * every delivery receipt into a Visitsly Organization lookup.
 */
const OWNER = Object.freeze({
  VISITSLY: "visitsly",
  BULKAUTOPILOT: "bulkautopilot",
  UNMATCHED: "unmatched",
});

const TTL_MS = 60 * 1000;
const TTL_UNMATCHED_MS = 10 * 1000;
const MAX_CACHE = 5000;
const cache = new Map();

function fromCache(key) {
  const hit = cache.get(key);
  if (!hit) return null;
  if (hit.exp > Date.now()) return hit.owner;
  cache.delete(key);
  return null;
}

function remember(key, owner) {
  if (cache.size >= MAX_CACHE) cache.clear();
  const ttl = owner === OWNER.UNMATCHED ? TTL_UNMATCHED_MS : TTL_MS;
  cache.set(key, { owner, exp: Date.now() + ttl });
  return owner;
}

/** Call after the route registry changes so the new mapping applies at once. */
function invalidate() {
  cache.clear();
}

const idOf = (v) => {
  const s = String(v ?? "").trim();
  return s || null;
};

async function visitslyOwnsPhone(phoneNumberId) {
  const platform = env.platformMeta || {};
  if (
    platform.phoneNumberId &&
    String(platform.phoneNumberId) === phoneNumberId
  )
    return true;
  return Boolean(await orgService.getSnapshotForPhoneNumberId(phoneNumberId));
}

async function visitslyOwnsWaba(wabaId) {
  const platform = env.platformMeta || {};
  if (
    platform.businessAccountId &&
    String(platform.businessAccountId) === wabaId
  )
    return true;
  return Boolean(
    await Organization.exists({
      $or: [
        { "whatsapp.businessAccountId": wabaId },
        { "extraNumbers.businessAccountId": wabaId },
      ],
    }),
  );
}

async function botRegistered(kind, externalId) {
  return Boolean(
    await WebhookRoute.exists({
      product: "bulkautopilot",
      kind,
      externalId,
      status: "active",
    }),
  );
}

async function resolveOwner({ phoneNumberId, wabaId } = {}) {
  const pn = idOf(phoneNumberId);
  const waba = idOf(wabaId);
  const key = `${pn || ""}|${waba || ""}`;
  const hit = fromCache(key);
  if (hit) return hit;

  let owner = OWNER.UNMATCHED;
  if (pn && (await visitslyOwnsPhone(pn))) owner = OWNER.VISITSLY;
  else if (pn && (await botRegistered("phone_number_id", pn)))
    owner = OWNER.BULKAUTOPILOT;
  else if (waba && (await visitslyOwnsWaba(waba))) owner = OWNER.VISITSLY;
  else if (waba && (await botRegistered("waba_id", waba)))
    owner = OWNER.BULKAUTOPILOT;

  if (owner === OWNER.VISITSLY) {
    // Visitsly wins, but flag it if BulkAutopilot also registered the same asset.
    const dup =
      (pn && (await botRegistered("phone_number_id", pn))) ||
      (waba && (await botRegistered("waba_id", waba)));
    if (dup) {
      logger.warn(
        "[webhook-router] Ownership conflict: asset belongs to a Visitsly workspace AND is registered for BulkAutopilot. Routing to Visitsly.",
        { phoneNumberId: pn, wabaId: waba },
      );
    }
  }
  return remember(key, owner);
}

/** Pulls the routing ids out of one Meta `change` (and its parent entry). */
function idsFromChange(entry, change) {
  const value = change?.value || {};
  return {
    phoneNumberId: value.metadata?.phone_number_id,
    wabaId: value.waba_info?.waba_id || entry?.id,
  };
}

module.exports = {
  OWNER,
  resolveOwner,
  idsFromChange,
  invalidate,
  visitslyOwnsPhone,
  visitslyOwnsWaba,
};
