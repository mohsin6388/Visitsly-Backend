/**
 * Data protection basics (IN + AE dono market, additive).
 *  - exportOrgData(org, res)   : owner ka poora data JSON (leads, conversations, properties) stream hota hai
 *  - requestDeletion(org, ...) : soft delete (status cancelled) + audit log + purge date (DELETE_GRACE_DAYS, default 30)
 *  - purgeDue()                : grace khatam hone par company ka personal data hata deta hai
 *  - startPurgeScheduler()     : purgeDue ko har ghante chalata hai
 *
 * Invoice, AuditLog, Organization aur User records legal record ke liye rakhe jaate hain.
 * Retention / deletion rules: verify with local counsel.
 */
const Organization = require("../../models/Organization");
const Lead = require("../../models/Lead");
const Conversation = require("../../models/Conversation");
const Property = require("../../models/Property");
const AuditLog = require("../../models/AuditLog");
const logger = require("../../utils/logger");
const { withLock } = require("../../utils/distributedLock");

const DAY = 24 * 3600 * 1000;
const PURGE_EVERY_MS = 60 * 60 * 1000;
const PURGE_LOCK_TTL_MS = 30 * 60 * 1000;

function graceDays() {
  const n = parseInt(process.env.DELETE_GRACE_DAYS || "30", 10);
  return Number.isFinite(n) && n >= 0 ? n : 30;
}

/** res par JSON file stream karta hai (memory me sab load nahi hota). */
async function exportOrgData(org, res) {
  const ownerId = org.ownerUserId;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="data-export-${new Date().toISOString().slice(0, 10)}.json"`,
  );
  res.write(
    `{"exportedAt":${JSON.stringify(new Date().toISOString())},"organizationId":${JSON.stringify(String(org._id))}`,
  );
  const parts = [
    ["leads", Lead],
    ["conversations", Conversation],
    ["properties", Property],
  ];
  for (const [key, Model] of parts) {
    res.write(`,"${key}":[`);
    let first = true;
    const cursor = Model.find({ ownerId }).lean().cursor();
    for await (const doc of cursor) {
      res.write((first ? "" : ",") + JSON.stringify(doc));
      first = false;
    }
    res.write("]");
  }
  res.write("}");
  res.end();
}

/** Cancel failed during deletion: audit trail + notify platform admins. No automatic retry. */
async function reportManualCancelNeeded(orgId, { subscriptionId, error }) {
  const subId = subscriptionId || "unknown";
  try {
    await AuditLog.create({
      userId: null,
      orgId,
      action: "org.delete_cancel_failed",
      entityType: "Organization",
      entityId: orgId,
      meta: { subscriptionId: subId, error: error || null },
    });
    const admins = await require("../../models/User")
      .find({ role: "admin" })
      .select("_id")
      .lean();
    if (!admins.length)
      logger.error(
        "[deletion] manual Razorpay cancel needed but no admin user to notify",
        {
          orgId: String(orgId),
          subscriptionId: subId,
        },
      );
    const Notification = require("../../models/Notification");
    for (const a of admins) {
      await Notification.create({
        userId: a._id,
        type: "manual_cancel_needed",
        title: `Manual cancel needed in Razorpay: ${subId}`,
        body: `Account deletion requested for org ${orgId}; automatic cancel failed${error ? `: ${error}` : ""}.`,
      });
    }
  } catch (err) {
    logger.error("[deletion] could not record manual-cancel alert", {
      orgId: String(orgId),
      subscriptionId: subId,
      error: err.message,
    });
  }
}

/** Soft delete: company band + purge date. Dobara request par purani date hi rehti hai. */
async function requestDeletion(org, { userId, ip } = {}) {
  const fresh = await Organization.findById(org._id)
    .select("status deletion razorpay.subscriptionId")
    .lean();
  if (fresh?.deletion?.requestedAt && !fresh.deletion.purgedAt) {
    return { alreadyRequested: true, purgeAt: fresh.deletion.purgeAt };
  }
  const now = new Date();
  const purgeAt = new Date(now.getTime() + graceDays() * DAY);
  await Organization.updateOne(
    { _id: org._id },
    {
      $set: {
        status: "cancelled", // sending / forms band (existing status logic)
        "deletion.requestedAt": now,
        "deletion.requestedBy": userId || null,
        "deletion.purgeAt": purgeAt,
        "deletion.previousStatus": fresh?.status || org.status || null,
        "deletion.purgedAt": null,
      },
    },
  );
  // Billing: Razorpay subscription cancel (best effort; deletion is never blocked by this).
  const billingCancel = {
    result: "no_subscription",
    subscriptionId: null,
    error: null,
  };
  try {
    const subId = fresh?.razorpay?.subscriptionId || null;
    if (subId) {
      const billing = require("../saas/billingService");
      billingCancel.subscriptionId = subId;
      if (!billing.configured()) {
        billingCancel.result = "not_configured";
      } else {
        await billing.cancel(org._id); // cancel_at_cycle_end: no further charge
        billingCancel.result = "cancelled_at_cycle_end";
      }
    }
  } catch (err) {
    billingCancel.result = "failed";
    billingCancel.error = String(err.message || err).slice(0, 300);
    logger.error("[deletion] Razorpay subscription cancel failed", {
      orgId: String(org._id),
      subscriptionId: billingCancel.subscriptionId,
      error: billingCancel.error,
    });
  }
  // Unpaid pending checkout subscription ("created" only; authenticated / active are never cancelled here).
  let pendingCancel = { result: "skipped", subscriptionId: null, error: null };
  try {
    pendingCancel =
      await require("../saas/billingService").cancelPendingSubscriptionForDeletion(
        org._id,
      );
  } catch (err) {
    pendingCancel = {
      result: "failed",
      subscriptionId: null,
      error: String(err.message || err).slice(0, 300),
    };
  }
  for (const c of [billingCancel, pendingCancel]) {
    if (c.result === "failed") await reportManualCancelNeeded(org._id, c);
  }
  await AuditLog.create({
    userId: userId || null,
    orgId: org._id,
    action: "org.delete_request",
    entityType: "Organization",
    entityId: org._id,
    meta: {
      purgeAt,
      previousStatus: fresh?.status || org.status || null,
      billingCancel,
      pendingCancel,
    },
    ip: ip || null,
  });
  return { alreadyRequested: false, purgeAt };
}

/** Cloudinary file URLs inside a doc (whole-string URLs only; text/body/message fields are skipped). */
function cloudinaryUrlsIn(value, out) {
  if (typeof value === "string") {
    if (/^https?:\/\/res\.cloudinary\.com\/\S+$/.test(value)) out.add(value);
  } else if (Array.isArray(value)) {
    for (const v of value) cloudinaryUrlsIn(v, out);
  } else if (
    value &&
    typeof value === "object" &&
    !(value instanceof Date) &&
    !Buffer.isBuffer(value) &&
    !value._bsontype
  ) {
    for (const [k, v] of Object.entries(value)) {
      if (/^(text|body|content|message|caption)$/i.test(k)) continue;
      cloudinaryUrlsIn(v, out);
    }
  }
}

async function collectCloudinaryUrls(Model, filter, out) {
  for await (const doc of Model.find(filter).lean().cursor())
    cloudinaryUrlsIn(doc, out);
}

/** Best effort: a failed file delete never stops the purge. Only files of our own cloud. */
async function deleteCloudinaryFiles(urls, orgId) {
  const res = { found: urls.size, deleted: 0, failed: 0, skipped: 0 };
  try {
    const cloudinary = require("../../config/cloudinary");
    if (!urls.size || !cloudinary.isConfigured()) {
      res.skipped = urls.size;
      return res;
    }
    const cloudName = cloudinary.config().cloud_name;
    for (const url of urls) {
      const m =
        /^https?:\/\/res\.cloudinary\.com\/([^/]+)\/(image|video|raw)\/upload\/(?:[^/]+\/)*?v\d+\/([^?#]+)/.exec(
          url,
        );
      if (!m || m[1] !== cloudName) {
        res.skipped += 1;
        continue;
      }
      let publicId = decodeURIComponent(m[3]);
      if (m[2] !== "raw") publicId = publicId.replace(/\.[A-Za-z0-9]+$/, "");
      try {
        const r = await cloudinary.uploader.destroy(publicId, {
          resource_type: m[2],
          invalidate: true,
        });
        if (r?.result === "ok") res.deleted += 1;
        else res.skipped += 1;
      } catch (err) {
        res.failed += 1;
        logger.warn("[purge] cloudinary delete failed", {
          orgId: String(orgId),
          error: err.message,
        });
      }
    }
  } catch (err) {
    logger.warn("[purge] cloudinary cleanup skipped", {
      orgId: String(orgId),
      error: err.message,
    });
  }
  return res;
}

async function purgeOrg(org) {
  // Re-check on fresh data: purge only an org that is still in the deletion state.
  const cur = await Organization.findOne({
    _id: org._id,
    status: "cancelled",
    "deletion.requestedAt": { $ne: null },
    "deletion.purgedAt": null,
    "deletion.purgeAt": { $lte: new Date() },
  })
    .select("_id ownerUserId")
    .lean();
  if (!cur || !cur.ownerUserId) {
    logger.warn("[purge] skipped: org is not in deletion state", {
      orgId: String(org._id),
    });
    return false;
  }
  // ownerId is shared by every org of the same owner user: never purge while another live org uses it.
  const sharedLive = await Organization.countDocuments({
    _id: { $ne: org._id },
    ownerUserId: cur.ownerUserId,
    "deletion.requestedAt": null,
  });
  if (sharedLive > 0) {
    logger.error("[purge] skipped: owner has another active company", {
      orgId: String(org._id),
    });
    return false;
  }
  const ownerId = cur.ownerUserId;
  const M = (n) => require(`../../models/${n}`);

  // Cloudinary files: collect the URLs BEFORE the documents are deleted.
  const fileUrls = new Set();
  try {
    for (const name of [
      "Property",
      "PropertySite",
      "Conversation",
      "EmailMessage",
      "Quote",
      "Campaign",
      "EmailTemplate",
      "WhatsAppTemplateAsset",
    ])
      await collectCloudinaryUrls(M(name), { ownerId }, fileUrls);
    for (const name of ["Settings", "SupportTicket"])
      await collectCloudinaryUrls(M(name), { orgId: org._id }, fileUrls);
  } catch (err) {
    logger.warn("[purge] could not list cloudinary files", {
      orgId: String(org._id),
      error: err.message,
    });
  }

  // Messages ke paas ownerId nahi hota: lead ids se hatao (batch me).
  const ids = await Lead.find({ ownerId }).select("_id").lean();
  for (let i = 0; i < ids.length; i += 1000) {
    const leadIds = ids.slice(i, i + 1000).map((l) => l._id);
    await collectCloudinaryUrls(
      M("Message"),
      { leadId: { $in: leadIds } },
      fileUrls,
    ).catch(() => {});
    await M("Message").deleteMany({ leadId: { $in: leadIds } });
    await M("LeadScore").deleteMany({ leadId: { $in: leadIds } });
  }
  for (const name of [
    "Lead",
    "Conversation",
    "Property",
    "PropertySite",
    "CallLog",
    "EmailMessage",
    "Meeting",
    "FollowUp",
    "Quote",
    "Audience",
    "Campaign",
    "OutboundJob",
    "Analytics",
    "EmailTemplate",
    "WhatsAppTemplateAsset",
  ]) {
    await M(name).deleteMany({ ownerId });
  }
  for (const name of [
    "ChannelPartner",
    "Settings",
    "EmailSender",
    "SupportTicket",
    "EmailWalletTx",
  ]) {
    await M(name).deleteMany({ orgId: org._id });
  }
  // Team members: delete their notifications, anonymize PII (platform admins are never touched).
  const users = await M("User")
    .find({ orgId: org._id, role: { $ne: "admin" } })
    .select("_id")
    .lean();
  const userIds = users.map((u) => u._id);
  if (userIds.length) {
    await M("Notification").deleteMany({ userId: { $in: userIds } });
    await M("User").updateMany({ _id: { $in: userIds } }, [
      {
        $set: {
          name: "Deleted user",
          email: {
            $concat: ["deleted-", { $toString: "$_id" }, "@deleted.invalid"],
          },
          phone: "",
        },
      },
    ]);
  }
  const files = await deleteCloudinaryFiles(fileUrls, org._id);
  await Organization.updateOne(
    { _id: org._id },
    { $set: { "deletion.purgedAt": new Date() } },
  );
  await AuditLog.create({
    orgId: org._id,
    action: "org.purge",
    entityType: "Organization",
    entityId: org._id,
    meta: { leads: ids.length, users: userIds.length, files },
  });
  return true;
}

async function purgeDue() {
  if (
    String(process.env.DATA_PURGE_ENABLED || "true").toLowerCase() === "false"
  )
    return 0;
  const due = await Organization.find({
    status: "cancelled",
    "deletion.requestedAt": { $ne: null },
    "deletion.purgeAt": { $lte: new Date() },
    "deletion.purgedAt": null,
  }).lean();
  let done = 0;
  for (const org of due) {
    try {
      if (await purgeOrg(org)) {
        done += 1;
        logger.info("[purge] company data removed", { orgId: String(org._id) });
      }
    } catch (err) {
      logger.error("[purge] failed", {
        orgId: String(org._id),
        error: err.message,
      });
    }
  }
  return done;
}

let timer = null;
function startPurgeScheduler() {
  if (timer) return;
  // Lock: with 2+ API instances only one runs the purge.
  const runLocked = () =>
    withLock("data-purge", PURGE_LOCK_TTL_MS, purgeDue).catch(() => {});
  timer = setInterval(runLocked, PURGE_EVERY_MS);
  if (timer.unref) timer.unref();
  setTimeout(runLocked, 60 * 1000).unref?.();
}

module.exports = {
  exportOrgData,
  requestDeletion,
  purgeDue,
  startPurgeScheduler,
  graceDays,
};
