const { explainSendError } = require("../../utils/metaErrors");
const { randomUUID } = require("crypto");
const EmailMessage = require("../../models/EmailMessage");
const logger = require("../../utils/logger");
const mongoose = require("mongoose");
const OutboundJob = require("../../models/OutboundJob");
const Campaign = require("../../models/Campaign");
const EmailSender = require("../../models/EmailSender");
const orgTime = require("../../utils/time");

const STATUSES = [
  "pending",
  "processing",
  "sent",
  "failed",
  "cancelled",
  "paused",
];
const CHANNELS = ["whatsapp", "email"];
const IST_OFFSET = "+05:30"; // India mein DST nahi hota, isliye fixed offset safe hai
const INSERT_CHUNK = 1000;

const oid = (id) => new mongoose.Types.ObjectId(String(id));

/* ------------------------------------------------------------------ */
/* Time helpers (Asia/Kolkata)                                         */
/* ------------------------------------------------------------------ */

/** Aaj ki date IST mein, 'YYYY-MM-DD' */
function todayIST(tz) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: tz || "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/** startDate + dayIndex din ka `sendTime` (IST) ek UTC Date ke roop mein */
function runAtForDay(startDate, sendTime, dayIndex, tz) {
  const [y, m, d] = startDate.split("-").map(Number);
  const day = new Date(Date.UTC(y, m - 1, d + dayIndex))
    .toISOString()
    .slice(0, 10);
  const offset = tz
    ? orgTime.offsetString(tz, Date.parse(`${day}T${sendTime}:00Z`))
    : IST_OFFSET;
  return new Date(`${day}T${sendTime}:00${offset}`);
}

/* ------------------------------------------------------------------ */
/* Stats helpers                                                       */
/* ------------------------------------------------------------------ */

function emptyStats() {
  // scheduled = pending jobs jinka time abhi aaya nahi (future din / backoff)
  const stats = { total: 0, scheduled: 0 };
  for (const s of STATUSES) stats[s] = 0;
  return stats;
}

function emptyByChannel() {
  return { whatsapp: emptyStats(), email: emptyStats() };
}

function addRow(target, channel, status, future, count) {
  const s = target[channel];
  if (!s || !(status in s)) return;
  s[status] += count;
  s.total += count;
  if (status === "pending" && future) s.scheduled += count;
}

/** { whatsapp: {...stats}, email: {...stats} } for any $match */
async function aggregateByChannel(match) {
  const now = new Date();
  const rows = await OutboundJob.aggregate([
    { $match: match },
    {
      $group: {
        _id: {
          channel: { $ifNull: ["$channel", "whatsapp"] },
          status: "$status",
          future: { $gt: ["$nextRunAt", now] },
        },
        count: { $sum: 1 },
      },
    },
  ]);

  const out = emptyByChannel();
  for (const r of rows) {
    addRow(out, r._id.channel, r._id.status, r._id.future, r.count);
  }
  return out;
}

/** Ek campaign ka live progress, channel ke hisab se */
function getCampaignStats(campaignId) {
  return aggregateByChannel({ campaignId: oid(campaignId) });
}

/** Purane (campaign-less) batch ka progress, saare channels mila kar */
async function getBatchStats(batchId) {
  const byChannel = await aggregateByChannel({ batchId });
  const merged = emptyStats();
  for (const ch of CHANNELS) {
    for (const key of Object.keys(merged)) merged[key] += byChannel[ch][key];
  }
  return merged;
}

/** Sidebar / header ke liye: owner ke saare jobs ka channel-wise summary */
async function getOutreachSummary(ownerId) {
  const match = { ownerId: oid(ownerId) };
  const [byChannel, activeCampaigns, nextWa, nextEmail] = await Promise.all([
    aggregateByChannel(match),
    Campaign.countDocuments({ ownerId, status: { $in: ["active", "paused"] } }),
    OutboundJob.findOne({ ...match, channel: "whatsapp", status: "pending" })
      .sort({ nextRunAt: 1 })
      .select("nextRunAt")
      .lean(),
    OutboundJob.findOne({ ...match, channel: "email", status: "pending" })
      .sort({ nextRunAt: 1 })
      .select("nextRunAt")
      .lean(),
  ]);

  return {
    whatsapp: { ...byChannel.whatsapp, nextRunAt: nextWa?.nextRunAt || null },
    email: { ...byChannel.email, nextRunAt: nextEmail?.nextRunAt || null },
    activeCampaigns,
  };
}

/* ------------------------------------------------------------------ */
/* Enqueue                                                             */
/* ------------------------------------------------------------------ */

/**
 * Legacy / single-lead enqueue (manual "Start", naya lead, catch-up sweep).
 * Turant return karta hai. Jis lead ka WhatsApp job already
 * pending/processing/paused hai, use dobara nahi daalta.
 */
async function enqueueLeads({ ownerId, leadIds, batchId, runAt }) {
  if (!Array.isArray(leadIds) || !leadIds.length) {
    return { batchId: null, queued: 0, skipped: 0 };
  }

  const id = batchId || randomUUID();

  const activeLeadIds = await OutboundJob.find({
    leadId: { $in: leadIds },
    channel: { $in: ["whatsapp", null] },
    status: { $in: ["pending", "processing", "paused"] },
  }).distinct("leadId");
  const activeSet = new Set(activeLeadIds.map(String));

  const now = new Date();
  const Lead = require("../../models/Lead");
  const snapshot = new Map(
    (
      await Lead.find({ _id: { $in: leadIds } })
        .select("name phone email")
        .lean()
    ).map((l) => [String(l._id), l]),
  );
  const docs = leadIds
    .filter((leadId) => !activeSet.has(String(leadId)))
    .map((leadId, i) => ({
      contactName: snapshot.get(String(leadId))?.name || "",
      contactPhone: snapshot.get(String(leadId))?.phone || "",
      contactEmail: snapshot.get(String(leadId))?.email || "",
      batchId: id,
      ownerId,
      leadId,
      channel: "whatsapp",
      priority: 0,
      seq: i,
      status: "pending",
      scheduledFor: now,
      nextRunAt: runAt instanceof Date && runAt > now ? runAt : now,
    }));

  if (docs.length) {
    await OutboundJob.insertMany(docs, { ordered: false });
  }

  return {
    batchId: id,
    queued: docs.length,
    skipped: leadIds.length - docs.length,
  };
}

/**
 * Campaign ke saare jobs ek baar mein schedule karta hai.
 *
 * leads: [{ _id, hasEmail }] — upload ke order mein.
 * Lead #i ka din = floor(i / dailyLimit). Us din ke `sendTime` par uske jobs
 * "due" ho jate hain; worker ek-ek karke bhejta hai (WhatsApp pehle, phir Email).
 */
async function scheduleCampaignJobs({ campaign, leads, tz }) {
  const now = new Date();
  const perDay = campaign.dailyLimit > 0 ? campaign.dailyLimit : 0;
  const wantWa = campaign.channels.whatsapp;
  const wantEmail = campaign.channels.email;

  const docs = [];
  let waCount = 0;
  let emailCount = 0;
  let maxDay = 0;
  let firstRunAt = null;
  let lastRunAt = null;

  let eligibleIndex = 0;
  leads.forEach((lead) => {
    const hasSelectedChannel =
      (wantWa && lead.hasPhone) || (wantEmail && lead.hasEmail);
    if (!hasSelectedChannel) return; // still imported into CRM; never schedule an empty channel job

    const dayIndex = perDay ? Math.floor(eligibleIndex / perDay) : 0;
    const runAt = perDay
      ? (() => {
          const scheduled = runAtForDay(
            campaign.startDate,
            campaign.sendTime,
            dayIndex,
            tz,
          );
          return scheduled < now ? now : scheduled;
        })()
      : now;
    maxDay = Math.max(maxDay, dayIndex);
    if (!firstRunAt || runAt < firstRunAt) firstRunAt = runAt;
    if (!lastRunAt || runAt > lastRunAt) lastRunAt = runAt;

    const common = {
      batchId: String(campaign._id),
      ownerId: campaign.ownerId,
      leadId: lead._id,
      campaignId: campaign._id,
      seq: eligibleIndex,
      dayNumber: dayIndex + 1,
      status: "pending",
      scheduledFor: runAt,
      nextRunAt: runAt,
      contactName: lead.name || "",
      contactPhone: lead.phone || "",
      contactEmail: lead.email || "",
    };

    if (wantWa && lead.hasPhone) {
      docs.push({ ...common, channel: "whatsapp", priority: 0 });
      waCount += 1;
    }
    if (wantEmail && lead.hasEmail) {
      docs.push({ ...common, channel: "email", priority: 1 });
      emailCount += 1;
    }
    eligibleIndex += 1;
  });

  // Insert jobs first, then create one durable tracker row per email job. The
  // worker can create a row lazily as a recovery path if a process exits in
  // between these two writes; outboundJobId is unique/idempotent.
  const insertedJobs = [];
  for (let i = 0; i < docs.length; i += INSERT_CHUNK) {
    const insertedChunk = await OutboundJob.insertMany(
      docs.slice(i, i + INSERT_CHUNK),
      { ordered: false },
    );
    insertedJobs.push(...insertedChunk);
  }

  if (wantEmail && insertedJobs.length) {
    const emailAccount = await EmailSender.findOne({
      ownerId: campaign.ownerId || insertedJobs[0].ownerId,
    }).lean();
    const leadsById = new Map(leads.map((lead) => [String(lead._id), lead]));
    const trackerDocs = insertedJobs
      .filter((job) => job.channel === "email")
      .map((job) => {
        const lead = leadsById.get(String(job.leadId));
        const message = new EmailMessage({
          ownerId: job.ownerId,
          leadId: job.leadId,
          campaignId: job.campaignId,
          outboundJobId: job._id,
          direction: "outbound",
          kind: "campaign",
          trackingId: randomUUID().replace(/-/g, ""),
          from: emailAccount?.email || "",
          to: lead?.email || "",
          subject: campaign.email?.subject || "",
          text: campaign.email?.body || "",
          status: "queued",
          replyStatus: "waiting",
        });
        message.threadId = message._id;
        return message;
      });
    if (trackerDocs.length) {
      try {
        await EmailMessage.insertMany(trackerDocs, { ordered: false });
      } catch (err) {
        // A worker may have won the race and inserted the same outboundJobId.
        // Ignore only duplicate-key collisions; other write errors must surface.
        if (
          !err.writeErrors ||
          err.writeErrors.some((item) => item.code !== 11000)
        ) {
          logger.error(
            "[email-tracker] Could not create scheduled email tracker rows; worker will attempt lazy recovery",
            { error: err.message, campaignId: String(campaign._id) },
          );
        }
      }
    }
  }

  return {
    whatsapp: waCount,
    email: emailCount,
    totalDays: eligibleIndex ? maxDay + 1 : 0,
    firstRunAt,
    lastRunAt,
  };
}

/* ------------------------------------------------------------------ */
/* Listing                                                             */
/* ------------------------------------------------------------------ */

/** Owner ke recent campaigns + har ek ka channel-wise progress */
/** When the first batch of a campaign is due (startDate + sendTime, India time). */
function campaignStartsAt(c) {
  if (!c?.startDate) return null;
  const d = orgTime.atLocal(
    orgTime.tzOf(require("../../context/tenantContext").getOrg()),
    String(c.startDate),
    c.sendTime || "10:00",
  );
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Simple status the dashboard shows: scheduled / running / paused / completed / cancelled. */
function displayStatus(c, stats) {
  if (c.status !== "active") return c.status;
  const startsAt = campaignStartsAt(c);
  const anySent = ["whatsapp", "email"].some(
    (ch) => (stats?.[ch]?.sent || 0) + (stats?.[ch]?.failed || 0) > 0,
  );
  if (!anySent && startsAt && startsAt > new Date()) return "scheduled";
  return "running";
}

async function listCampaigns(
  ownerId,
  { limit = 20, channel, status, search, before } = {},
) {
  const filter = { ownerId };
  if (channel === "whatsapp") filter["channels.whatsapp"] = true;
  if (channel === "email") filter["channels.email"] = true;
  if (["paused", "completed", "cancelled"].includes(status))
    filter.status = status;
  if (["running", "scheduled"].includes(status)) filter.status = "active";
  if (search)
    filter.name = new RegExp(
      String(search)
        .trim()
        .slice(0, 80)
        .replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      "i",
    );
  if (before) {
    const d = new Date(before);
    if (!Number.isNaN(d.getTime())) filter.createdAt = { $lt: d };
  }
  const campaigns = await Campaign.find(filter)
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();
  if (!campaigns.length) return [];

  const now = new Date();
  const rows = await OutboundJob.aggregate([
    { $match: { campaignId: { $in: campaigns.map((c) => c._id) } } },
    {
      $group: {
        _id: {
          campaignId: "$campaignId",
          channel: { $ifNull: ["$channel", "whatsapp"] },
          status: "$status",
          future: { $gt: ["$nextRunAt", now] },
        },
        count: { $sum: 1 },
      },
    },
  ]);

  const statsById = new Map();
  for (const r of rows) {
    const key = String(r._id.campaignId);
    if (!statsById.has(key)) statsById.set(key, emptyByChannel());
    addRow(
      statsById.get(key),
      r._id.channel,
      r._id.status,
      r._id.future,
      r.count,
    );
  }

  const list = campaigns.map((c) => {
    const stats = statsById.get(String(c._id)) || emptyByChannel();
    return {
      ...c,
      stats,
      startsAt: campaignStartsAt(c),
      displayStatus: displayStatus(c, stats),
    };
  });
  if (status === "running" || status === "scheduled")
    return list.filter((c) => c.displayStatus === status);
  return list;
}

/**
 * Outreach page ki lead-wise list.
 * statusFilter: sent | failed | processing | paused | cancelled
 *               | pending (abhi due) | scheduled (future)
 */
/** Older jobs stored a few errors in Hinglish; show them in English. */
function legacyError(text) {
  if (!text) return text;
  if (/delete ho chuka|ya conversation delete/i.test(text))
    return "Contact or chat was deleted before this message was sent";
  return text;
}

async function listJobs(
  ownerId,
  { channel, campaignId, status, page = 1, limit = 50 } = {},
) {
  const filter = { ownerId: oid(ownerId) };
  if (channel) filter.channel = channel;
  if (campaignId) filter.campaignId = oid(campaignId);

  const now = new Date();
  if (status === "scheduled") {
    filter.status = "pending";
    filter.nextRunAt = { $gt: now };
  } else if (status === "pending") {
    filter.status = "pending";
    filter.nextRunAt = { $lte: now };
  } else if (status) {
    filter.status = status;
  }

  const [jobs, total] = await Promise.all([
    OutboundJob.find(filter)
      .sort({ scheduledFor: 1, seq: 1, priority: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate("leadId", "name phone email")
      .lean(),
    OutboundJob.countDocuments(filter),
  ]);

  return {
    jobs: jobs.map((j) => ({
      id: String(j._id),
      leadId: j.leadId?._id ? String(j.leadId._id) : null,
      // Deleted contacts keep showing with the name saved on the job.
      leadDeleted: !j.leadId?._id,
      name: j.leadId?.name || j.contactName || "Deleted contact",
      phone: j.leadId?.phone || j.contactPhone || "",
      email: j.leadId?.email || j.contactEmail || "",
      channel: j.channel || "whatsapp",
      campaignId: j.campaignId ? String(j.campaignId) : null,
      status: j.status,
      scheduled: j.status === "pending" && new Date(j.nextRunAt) > now,
      attempts: j.attempts,
      dayNumber: j.dayNumber,
      scheduledFor: j.scheduledFor,
      nextRunAt: j.nextRunAt,
      sentAt: j.sentAt,
      ...(() => {
        const e = explainSendError(legacyError(j.lastError));
        return {
          lastError: e.message,
          lastErrorRaw: j.lastError || null,
          errorFix: e.fix,
          errorCode: e.code || null,
        };
      })(),
    })),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

/* ------------------------------------------------------------------ */
/* Controls (campaign level)                                           */
/* ------------------------------------------------------------------ */

async function findCampaign(ownerId, campaignId) {
  return Campaign.findOne({ _id: campaignId, ownerId });
}

/** Pending jobs ko rok do (jo chal chuka hai woh nahi rukega) */
async function pauseCampaign(ownerId, campaignId) {
  const campaign = await findCampaign(ownerId, campaignId);
  if (!campaign) return null;
  const res = await OutboundJob.updateMany(
    { campaignId: campaign._id, status: "pending" },
    { $set: { status: "paused" } },
  );
  if (campaign.status === "active") {
    campaign.status = "paused";
    await campaign.save();
  }
  return { campaign, modified: res.modifiedCount };
}

/** Schedule waisa hi rehta hai — jo time nikal chuka woh turant chalega */
async function resumeCampaign(ownerId, campaignId) {
  const campaign = await findCampaign(ownerId, campaignId);
  if (!campaign) return null;
  const res = await OutboundJob.updateMany(
    { campaignId: campaign._id, status: "paused" },
    { $set: { status: "pending" } },
  );
  if (campaign.status === "paused") {
    campaign.status = "active";
    await campaign.save();
  }
  return { campaign, modified: res.modifiedCount };
}

async function cancelCampaign(ownerId, campaignId) {
  const campaign = await findCampaign(ownerId, campaignId);
  if (!campaign) return null;
  const res = await OutboundJob.updateMany(
    { campaignId: campaign._id, status: { $in: ["pending", "paused"] } },
    { $set: { status: "cancelled" } },
  );
  if (campaign.status !== "completed") {
    campaign.status = "cancelled";
    await campaign.save();
  }
  return { campaign, modified: res.modifiedCount };
}

/**
 * Deletes a finished or cancelled campaign and its send history. A campaign
 * that is still running or paused must be cancelled first, so nothing is
 * deleted while the worker may be sending. Contacts and chats are kept.
 */
async function deleteCampaign(ownerId, campaignId) {
  const campaign = await findCampaign(ownerId, campaignId);
  if (!campaign) return null;
  const open = await OutboundJob.exists({
    campaignId: campaign._id,
    status: { $in: ["pending", "processing", "paused"] },
  });
  if (["active", "paused"].includes(campaign.status) || open) {
    const ApiError = require("../../utils/ApiError");
    throw ApiError.badRequest(
      "Cancel this campaign first. Running or paused campaigns can't be deleted.",
    );
  }
  const res = await OutboundJob.deleteMany({
    ownerId,
    campaignId: campaign._id,
  });
  await Campaign.deleteOne({ _id: campaign._id, ownerId });
  return { campaign, modified: res.deletedCount };
}

/** Puts failed jobs back in the queue (optionally only one channel). */
async function retryFailed(ownerId, campaignId, channel) {
  const campaign = await findCampaign(ownerId, campaignId);
  if (!campaign) return null;

  const filter = { campaignId: campaign._id, status: "failed" };
  if (channel) filter.channel = channel;

  const res = await OutboundJob.updateMany(filter, {
    $set: {
      status: "pending",
      attempts: 0,
      nextRunAt: new Date(),
      lastError: null,
      lastErrorCode: null,
    },
  });

  if (
    res.modifiedCount &&
    ["completed", "cancelled"].includes(campaign.status)
  ) {
    campaign.status = "active";
    campaign.completedAt = null;
    await campaign.save();
  }
  return { campaign, modified: res.modifiedCount };
}

/**
 * Server crash/restart ke baad 'processing' mein atke jobs ko wapas pending karta hai.
 * Server start par aur worker loop mein periodically chalta hai.
 */
async function recoverStuckJobs(olderThanMs = 5 * 60 * 1000) {
  const cutoff = new Date(Date.now() - olderThanMs);
  const res = await OutboundJob.updateMany(
    { status: "processing", lockedAt: { $lt: cutoff } },
    { $set: { status: "pending", nextRunAt: new Date() } },
  );
  return res.modifiedCount;
}

module.exports = {
  CHANNELS,
  STATUSES,
  todayIST,
  runAtForDay,
  enqueueLeads,
  scheduleCampaignJobs,
  getBatchStats,
  getCampaignStats,
  getOutreachSummary,
  listCampaigns,
  listJobs,
  pauseCampaign,
  resumeCampaign,
  cancelCampaign,
  deleteCampaign,
  retryFailed,
  recoverStuckJobs,
};
