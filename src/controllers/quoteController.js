const agentScope = require("../services/saas/agentScope");
const asyncHandler = require("../utils/asyncHandler");
const ApiError = require("../utils/ApiError");
const ApiResponse = require("../utils/ApiResponse");
const Quote = require("../models/Quote");
const Lead = require("../models/Lead");
const Organization = require("../models/Organization");
const tenantContext = require("../context/tenantContext");
const svc = require("../services/quotes/quoteService");
const metaWhatsappClient = require("../services/whatsapp/metaWhatsappClient");
const { recordOutboundMessage } = require("../services/whatsapp/messageStore");

const Conversation = require("../models/Conversation");
const Property = require("../models/Property");
const adGuard = require("../services/compliance/adGuard");
const { isAeOrg } = require("../services/compliance/aeFields");
const logger = require("../utils/logger");

/**
 * AE only (adGuard): quote ki property ka permit missing/expired ho to quote PDF / WhatsApp send nahi.
 * IN org, ya quote me propertyId na ho => null (koi asar nahi, koi extra query nahi).
 * ADGUARD_ENFORCE off ho to sirf log. Block hone par { property, guard } return hota hai.
 */
async function quoteGuard(quote, org, where) {
  if (!quote || !quote.propertyId) return null;
  const o =
    org || (await Organization.findOne({ ownerUserId: quote.ownerId }).lean());
  if (!isAeOrg(o)) return null;
  const property = await Property.findOne({
    _id: quote.propertyId,
    ownerId: quote.ownerId,
  }).lean();
  if (!property) return null;
  const guard = adGuard.checkProperty({ property, org: o });
  if (guard.wouldBlock) {
    logger.info(
      `[adguard] ${guard.allowed ? "would block" : "blocked"} quote ${where}`,
      {
        quoteId: String(quote._id),
        propertyId: String(property._id),
        reason: guard.code,
      },
    );
  }
  return guard.allowed ? null : { property, guard };
}

function publicPdfUrl(req, quote) {
  const base = (
    process.env.PUBLIC_API_URL || `${req.protocol}://${req.get("host")}`
  )
    .replace(/\/+$/, "")
    .replace(/\/api$/, "");
  return `${base}/api/quotes/public/${quote.token}.pdf`;
}

function view(req, q) {
  const o = q.toObject ? q.toObject() : q;
  return { ...o, pdfUrl: publicPdfUrl(req, o) };
}

const list = asyncHandler(async (req, res) => {
  const filter = {
    ownerId: req.user.id,
    ...(await agentScope.byLeadFilter(req)),
  };
  if (req.query.leadId)
    filter.leadId = agentScope.isAgent(req)
      ? {
          $in: (await agentScope.assignedLeadIds(req)).filter(
            (i) => String(i) === String(req.query.leadId),
          ),
        }
      : req.query.leadId;
  const items = await Quote.find(filter)
    .sort({ createdAt: -1 })
    .limit(200)
    .lean();
  return new ApiResponse(200, { items: items.map((q) => view(req, q)) }).send(
    res,
  );
});

const create = asyncHandler(async (req, res) => {
  const b = req.body;
  let customer = b.customer || {};
  if (b.leadId) {
    const lead = await Lead.findOne({
      _id: b.leadId,
      ...agentScope.leadScope(req),
    }).lean();
    if (!lead) throw ApiError.notFound("Lead not found");
    customer = {
      name: customer.name || lead.name,
      phone: customer.phone || lead.phone,
      email: customer.email || lead.email,
    };
  }
  const aeCalc = isAeOrg(req.org)
    ? svc.computeAeSheet(b.pricing, b.unit, b.ae)
    : null;
  const totals = aeCalc ? aeCalc.totals : svc.computeTotals(b.pricing, b.unit);
  const quote = await Quote.create({
    ownerId: req.user.id,
    number: await svc.nextNumber(req.user.id),
    token: svc.newToken(),
    leadId: b.leadId || null,
    propertyId: b.propertyId || null,
    customer,
    project: b.project,
    unit: b.unit || {},
    pricing: aeCalc ? aeCalc.pricing : b.pricing || {},
    totals,
    paymentPlan: svc.planWithAmounts(b.paymentPlan, totals),
    validTill: b.validTill || new Date(Date.now() + 15 * 24 * 60 * 60 * 1000),
    notes: b.notes || "",
    ...(aeCalc ? { ae: aeCalc.ae } : {}),
    createdBy: req.user.actorId,
  });
  return new ApiResponse(
    201,
    { quote: view(req, quote) },
    `Cost sheet ${quote.number} created`,
  ).send(res);
});

/** POST /api/quotes/preview — live totals while typing (nothing saved). */
const preview = asyncHandler(async (req, res) => {
  if (isAeOrg(req.org)) {
    const r = svc.computeAeSheet(req.body.pricing, req.body.unit, req.body.ae);
    return new ApiResponse(200, {
      totals: r.totals,
      paymentPlan: svc.planWithAmounts(req.body.paymentPlan, r.totals),
      ae: r.ae,
    }).send(res);
  }
  const totals = svc.computeTotals(req.body.pricing, req.body.unit);
  return new ApiResponse(200, {
    totals,
    paymentPlan: svc.planWithAmounts(req.body.paymentPlan, totals),
  }).send(res);
});

const remove = asyncHandler(async (req, res) => {
  await Quote.deleteOne({
    _id: req.params.id,
    ownerId: req.user.id,
    ...(await agentScope.byLeadFilter(req)),
  });
  return new ApiResponse(200, null, "Deleted").send(res);
});

/**
 * AE quote PDF ke extra: property permit, broker ORN (org), agent BRN (quote banane wala user).
 * Koi value banayi nahi jaati; na ho to PDF me "-" aata hai.
 */
async function aePdfExtra(quote) {
  const [org, property, agent] = await Promise.all([
    Organization.findOne({ ownerUserId: quote.ownerId })
      .select("brokerOrn timezone country")
      .lean(),
    quote.propertyId
      ? Property.findOne({ _id: quote.propertyId, ownerId: quote.ownerId })
          .select("permitNumber permitExpiry escrowAccountNote developerName")
          .lean()
      : null,
    quote.createdBy
      ? require("../models/User")
          .findById(quote.createdBy)
          .select("name brnNumber")
          .lean()
      : null,
  ]);
  return {
    brokerOrn: org?.brokerOrn || "",
    agentName: agent?.name || "",
    agentBrn: agent?.brnNumber || "",
    permitNumber: property?.permitNumber || "",
    permitExpiry: property?.permitExpiry || null,
    escrowNote: property?.escrowAccountNote || "",
    developerName: property?.developerName || "",
    timeZone: require("../utils/time").tzOf(org),
  };
}

async function companyFor(ownerId) {
  const org =
    tenantContext.getOrg() ||
    (await Organization.findOne({ ownerUserId: ownerId }).lean());
  return {
    name: org?.branding?.productName || org?.name || "",
    city: org?.city || "",
    phone: org?.phone || "",
  };
}

/** GET /api/quotes/public/:token.pdf — public link (WhatsApp document / share). */
const publicPdf = async (req, res, next) => {
  try {
    const token = String(req.params.token || "").replace(/\.pdf$/, "");
    if (!/^[a-f0-9]{32}$/.test(token)) return res.sendStatus(404);
    const quote = await Quote.findOne({ token });
    if (!quote) return res.sendStatus(404);
    // AE only (adGuard): permit missing/expired => PDF nahi dikhegi. Customer ko permit ka zikr nahi.
    if (await quoteGuard(quote, null, "public pdf")) {
      return res
        .status(403)
        .type("text/plain")
        .send("This document is not available right now.");
    }
    if (!quote.viewedAt)
      Quote.updateOne(
        { _id: quote._id },
        { $set: { viewedAt: new Date() } },
      ).catch(() => {});
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${quote.number}.pdf"`,
    );
    const company = await companyFor(quote.ownerId);
    if (quote.ae) {
      // AE (Dubai) quote: alag PDF (AED, permit, BRN/ORN, disclaimer, escrow). IN quotes me quote.ae hota hi nahi.
      return svc.renderAePdf(quote, company, res, await aePdfExtra(quote));
    }
    svc.renderPdf(quote, company, res);
  } catch (err) {
    next(err);
  }
};

/** POST /api/quotes/:id/send-whatsapp — sends the PDF in the lead's chat. */
const sendWhatsapp = asyncHandler(async (req, res) => {
  const quote = await Quote.findOne({
    _id: req.params.id,
    ownerId: req.user.id,
    ...(await agentScope.byLeadFilter(req)),
  });
  if (!quote) throw ApiError.notFound("Quote not found");
  const phone = quote.customer?.phone;
  if (!phone) throw ApiError.badRequest("Customer has no phone number");
  const conversation = quote.leadId
    ? await Conversation.findOne({ leadId: quote.leadId })
    : null;
  if (
    conversation &&
    !metaWhatsappClient.isWithin24HourWindow(conversation.lastInboundAt)
  ) {
    throw ApiError.badRequest(
      "No reply from the customer in 24 hours — send a template first, or copy and share the PDF link.",
    );
  }
  // E5: the caption is written in the customer's saved chat language.
  const lang = require("../services/language");
  let caption = lang.t(
    "quote.caption",
    lang.normalize(conversation?.language) || "English",
    {
      project: quote.project,
      number: quote.number,
      total: Number(quote.totals.grandTotal).toLocaleString(
        quote.ae ? "en-US" : "en-IN",
      ),
    },
  );
  // AE quote: caption ke "Rs." ko AED se badlo (IN me koi change nahi).
  if (quote.ae)
    caption = caption.replace(/Rs\.\s*/, `${quote.ae.currency || "AED"} `);
  const sent = await tenantContext.runWithNumber(
    conversation?.phoneNumberId,
    () =>
      metaWhatsappClient.sendDocumentMessage({
        phone,
        documentUrl: publicPdfUrl(req, quote),
        filename: `${quote.number}.pdf`,
        caption,
      }),
  );
  quote.sentAt = new Date();
  await quote.save();
  if (conversation) {
    await recordOutboundMessage({
      conversationId: conversation._id,
      leadId: quote.leadId,
      text: `📄 ${caption}`,
      sender: "broker",
      whatsappMessageId: sent.messageId,
    }).catch(() => {});
  }
  return new ApiResponse(
    200,
    { quote: view(req, quote) },
    "Cost sheet sent on WhatsApp",
  ).send(res);
});

module.exports = { list, create, preview, remove, publicPdf, sendWhatsapp };
