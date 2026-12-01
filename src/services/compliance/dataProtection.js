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

const DAY = 24 * 3600 * 1000;
const PURGE_EVERY_MS = 60 * 60 * 1000;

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

/** Soft delete: company band + purge date. Dobara request par purani date hi rehti hai. */
async function requestDeletion(org, { userId, ip } = {}) {
  const fresh = await Organization.findById(org._id)
    .select("status deletion")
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
  await AuditLog.create({
    userId: userId || null,
    orgId: org._id,
    action: "org.delete_request",
    entityType: "Organization",
    entityId: org._id,
    meta: { purgeAt, previousStatus: fresh?.status || org.status || null },
    ip: ip || null,
  });
  return { alreadyRequested: false, purgeAt };
}

async function purgeOrg(org) {
  const ownerId = org.ownerUserId;
  const M = (n) => require(`../../models/${n}`);

  // Messages ke paas ownerId nahi hota: lead ids se hatao (batch me).
  const ids = await Lead.find({ ownerId }).select("_id").lean();
  for (let i = 0; i < ids.length; i += 1000) {
    await M("Message").deleteMany({
      leadId: { $in: ids.slice(i, i + 1000).map((l) => l._id) },
    });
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
  ]) {
    await M(name).deleteMany({ ownerId });
  }
  await M("ChannelPartner").deleteMany({ orgId: org._id });
  await Organization.updateOne(
    { _id: org._id },
    { $set: { "deletion.purgedAt": new Date() } },
  );
  await AuditLog.create({
    orgId: org._id,
    action: "org.purge",
    entityType: "Organization",
    entityId: org._id,
    meta: { leads: ids.length },
  });
}

async function purgeDue() {
  if (
    String(process.env.DATA_PURGE_ENABLED || "true").toLowerCase() === "false"
  )
    return 0;
  const due = await Organization.find({
    "deletion.purgeAt": { $lte: new Date() },
    "deletion.purgedAt": null,
  }).lean();
  let done = 0;
  for (const org of due) {
    try {
      await purgeOrg(org);
      done += 1;
      logger.info("[purge] company data removed", { orgId: String(org._id) });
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
  timer = setInterval(() => purgeDue().catch(() => {}), PURGE_EVERY_MS);
  if (timer.unref) timer.unref();
  setTimeout(() => purgeDue().catch(() => {}), 60 * 1000).unref?.();
}

module.exports = {
  exportOrgData,
  requestDeletion,
  purgeDue,
  startPurgeScheduler,
  graceDays,
};
