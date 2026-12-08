const crypto = require("crypto");
const Lead = require("../../models/Lead");
const Conversation = require("../../models/Conversation");
const Notification = require("../../models/Notification");
const Organization = require("../../models/Organization");
const tenantContext = require("../../context/tenantContext");
const orgService = require("../saas/orgService");
const {
  autoAssign,
  assignFromProperty,
  findPropertyForEnquiry,
} = require("./routing");
const { emitToUser } = require("../../sockets");
const logger = require("../../utils/logger");
const orgTime = require("../../utils/time");
const phoneUtil = require("../../utils/phone");

/**
 * Single entry point for every lead that ARRIVES on its own: website form,
 * hosted form link, Google Ads lead form, Meta lead ads, portal emails
 * (99acres / MagicBricks / Housing), channel partners.
 *
 * - Dedupes on phone / email inside the company (repeat enquiries bump
 *   captureCount and add a note instead of creating a duplicate).
 * - Round-robin assigns (if routing is on).
 * - Starts the WhatsApp opening template right away (if autoWhatsapp).
 * Inbound leads are paid-for leads, so they are always saved even when the
 * company is at its contacts limit (the owner gets a notification).
 */
function newKey() {
  return crypto.randomBytes(12).toString("hex");
}

async function ensureCaptureKey(orgId) {
  const org = await Organization.findById(orgId)
    .select("leadCapture.key")
    .lean();
  if (org?.leadCapture?.key) return org.leadCapture.key;
  const key = newKey();
  await Organization.updateOne(
    { _id: orgId, "leadCapture.key": { $in: [null, undefined] } },
    { $set: { "leadCapture.key": key } },
  );
  orgService.invalidate(orgId);
  const fresh = await Organization.findById(orgId)
    .select("leadCapture.key")
    .lean();
  return fresh.leadCapture.key;
}

async function orgByCaptureKey(key) {
  if (!key || !/^[a-f0-9]{24}$/.test(String(key))) return null;
  const org = await Organization.findOne({ "leadCapture.key": key })
    .select("_id")
    .lean();
  return org ? orgService.getSnapshot(org._id) : null;
}

function normalizePhone(raw, org) {
  if (!raw) return null;
  let digits = String(raw).replace(/[^\d]/g, "");
  // UAE org: sirf wahi shapes jo purana code galat handle karta tha
  if (
    String((org && org.country) || "")
      .trim()
      .toUpperCase() === "AE"
  ) {
    const aeShape =
      digits.startsWith("00971") ||
      (digits.length === 13 && digits.startsWith("9710")) ||
      (digits.length === 10 && digits.startsWith("05")) ||
      (digits.length === 9 && digits.startsWith("5"));
    if (aeShape) {
      const r = phoneUtil.normalizePhone(String(raw), { defaultCountry: "AE" });
      return r.ok ? r.phone : null;
    }
  }

  if (digits.startsWith("0") && digits.length === 11) digits = digits.slice(1);
  if (digits.length === 10) digits = `91${digits}`;
  if (digits.length < 10 || digits.length > 15) return null;
  return digits;
}

const clean = (v, n = 200) =>
  v === undefined || v === null
    ? undefined
    : String(v).trim().slice(0, n) || undefined;

/**
 * Must run inside the company's tenant context.
 * input: { name, phone, email, source, sourceDetail, project, city, location,
 *          budgetMin, budgetMax, message, externalId, channelPartnerId, cpProtectedUntil }
 */
async function captureLead(input) {
  const org = tenantContext.getOrg();
  if (!org) throw new Error("captureLead needs a tenant context");
  const ownerId = org.ownerUserId;
  // UAE portal lead: listing reference se Property mile to project + current property set. Na mile => purana behavior.
  const listingProperty =
    await require("./portalPropertyMatch").findByListingRef({
      org,
      source: input.source,
      listingRef: input.listingRef,
    });
  if (listingProperty) {
    input = {
      ...input,
      project: listingProperty.projectName || input.project,
      propertyId: listingProperty._id,
    };
  }
  const phone = normalizePhone(input.phone, org);
  const email = clean(input.email, 200)?.toLowerCase();
  if (!phone && !email)
    return { lead: null, created: false, reason: "no_contact" };

  if (input.externalId) {
    const seen = await Lead.findOne({ ownerId, externalId: input.externalId });
    if (seen) return { lead: seen, created: false, reason: "duplicate_event" };
  }

  const or = [];
  if (phone) or.push({ phone }, { phone: `+${phone}` });
  if (email) or.push({ email });
  let lead = await Lead.findOne({ ownerId, $or: or });
  const noteLine = [
    `[${new Date().toLocaleString(orgTime.localeOf(org), { timeZone: orgTime.tzOf(org) })}] Enquiry via ${input.source || "form"}`,
    input.sourceDetail ? `(${input.sourceDetail})` : "",
    input.project ? `— ${input.project}` : "",
    input.message ? `: ${clean(input.message, 1000)}` : "",
  ]
    .filter(Boolean)
    .join(" ");

  if (lead) {
    lead.captureCount = (lead.captureCount || 1) + 1;
    lead.lastCapturedAt = new Date();
    lead.notes = [lead.notes, noteLine].filter(Boolean).join("\n").slice(-5000);
    if (!lead.email && email) lead.email = email;
    if (!lead.phone && phone) lead.phone = phone;
    if (input.project && !lead.project) lead.project = clean(input.project);
    const tag = `repeat:${input.source || "form"}`;
    if (!lead.tags.includes(tag)) lead.tags.push(tag);
    await lead.save();
    await Notification.create({
      userId: ownerId,
      type: "repeat_enquiry",
      title: `${lead.name} enquired again`,
      body: noteLine.slice(0, 300),
      link: `/whatsapp/conversations?lead=${lead._id}`,
    }).catch(() => {});
    emitToUser(ownerId, "notification:new", {});
    return { lead, created: false, reason: "repeat" };
  }

  try {
    lead = await Lead.create({
      ownerId,
      name:
        clean(input.name, 150) ||
        (email ? email.split("@")[0] : `Lead ${String(phone).slice(-4)}`),
      phone,
      email,
      city: clean(input.city, 80),
      location: clean(input.location, 120),
      budgetMin: Number(input.budgetMin) || null,
      budgetMax: Number(input.budgetMax) || null,
      source: clean(input.source, 60) || "website_form",
      sourceDetail: clean(input.sourceDetail, 200) || null,
      project: clean(input.project, 150) || null,
      requirements: clean(input.message, 2000),
      notes: noteLine,
      captureCount: 1,
      lastCapturedAt: new Date(),
      externalId: input.externalId || null,
      channelPartnerId: input.channelPartnerId || null,
      cpProtectedUntil: input.cpProtectedUntil || null,
      tags: [input.source || "website_form"],
      // Consent record: portal / form / inbound enquiry = 'enquiry'. Verify with local counsel.
      consent: {
        status: (input.consent && input.consent.status) || "enquiry",
        source: clean(input.source, 60) || "website_form",
        text: clean(input.consent && input.consent.text, 1000) || null,
        at: new Date(),
      },
    });
  } catch (err) {
    if (err.code === 11000) return captureLead(input); // concurrent duplicate — merge path
    throw err;
  }

  if (phone) {
    await Conversation.updateOne(
      { ownerId, leadId: lead._id },
      {
        $setOnInsert: {
          ownerId,
          leadId: lead._id,
          ...(input.propertyId ? { currentPropertyId: input.propertyId } : {}),
        },
      },
      { upsert: true },
    ).catch(() => {});
  }

  // Enquiry for a property that has a team member → that member gets the lead.
  // Otherwise fall back to the company's normal routing (round robin).
  let assignee = null;
  try {
    const propId = await findPropertyForEnquiry(ownerId, input);
    if (propId) assignee = await assignFromProperty(org, lead, propId);
  } catch (err) {
    logger.warn("[capture] property assign failed", { error: err.message });
  }
  if (!assignee) {
    assignee = await autoAssign(org, lead).catch((err) => {
      logger.warn("[capture] auto-assign failed", { error: err.message });
      return null;
    });
  }

  await Notification.create({
    userId: ownerId,
    type: "new_lead",
    title: `New lead: ${lead.name}`,
    body: `${input.source || "Form"}${lead.project ? ` · ${lead.project}` : ""}${assignee ? ` · ${assignee.name} ko assign` : ""}`,
    link: `/whatsapp/conversations?lead=${lead._id}`,
  }).catch(() => {});
  emitToUser(ownerId, "notification:new", {});

  // Reply in under a minute: start WhatsApp straight away.
  if (phone && org.leadCapture?.autoWhatsapp !== false) {
    try {
      const { enqueueLeads } = require("../queue/outboundQueue");
      // AE lead send window ke bahar aaye to opening message agli window par defer (drop nahi).
      // IN lead: runAt undefined rehta hai, pehle jaisa turant. Verify with local counsel.
      let runAt;
      try {
        const win = require("../compliance/sendWindow").checkSend({
          lead,
          org,
        });
        if (!win.allowed) runAt = win.nextAt;

        // } catch (e) {
        //   logger.warn("[capture] send window check failed, sending as before", {
        //     error: e.message,
        //   });
        // }
      } catch (e) {
        // Check fail ho to AE lead ko turant nahi bhejte: agli 09:00 Gulf par reschedule. IN lead pehle jaisa turant.
        const d = String((lead && lead.phone) || "").replace(/\D/g, "");
        const inShape =
          d.length === 10 || (d.startsWith("91") && d.length === 12);
        const isAe =
          d.startsWith("971") ||
          (!inShape &&
            String((org && org.country) || "")
              .trim()
              .toUpperCase() === "AE");
        if (isAe) {
          const GULF = 4 * 3600 * 1000; // UAE me DST nahi hai
          const g = new Date(Date.now() + GULF);
          let next = new Date(
            Date.UTC(g.getUTCFullYear(), g.getUTCMonth(), g.getUTCDate(), 9) -
              GULF,
          );
          if (next.getTime() <= Date.now())
            next = new Date(next.getTime() + 24 * 3600 * 1000);
          runAt = next;
        }
        logger.warn("[capture] send window check failed", {
          error: e.message,
          rescheduled: !!isAe,
        });
      }

      await enqueueLeads({ ownerId, leadIds: [lead._id], runAt });
    } catch (err) {
      logger.warn("[capture] Could not queue opening WhatsApp", {
        error: err.message,
      });
    }
  }

  // Contacts limit: still saved (paid lead), but tell the owner.
  try {
    const { checkLimit } = require("../saas/subscription");
    const count = await Lead.countDocuments({ ownerId });
    const lim = checkLimit(org, "contacts", count - 1, 1);
    if (!lim.ok) {
      await Notification.create({
        userId: ownerId,
        type: "plan_limit",
        title: "Contacts limit exceeded",
        body: "New inbound leads are still saved, but uploads and manual adds are blocked. Upgrade your plan.",
        link: "/billing",
      });
    }
  } catch {
    /* best effort */
  }

  return { lead, created: true, assignee };
}

module.exports = {
  captureLead,
  ensureCaptureKey,
  orgByCaptureKey,
  normalizePhone,
  newKey,
};
