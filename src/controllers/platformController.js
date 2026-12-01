const asyncHandler = require("../utils/asyncHandler");
const ApiError = require("../utils/ApiError");
const ApiResponse = require("../utils/ApiResponse");
const Organization = require("../models/Organization");
const User = require("../models/User");
const Lead = require("../models/Lead");
const Invoice = require("../models/Invoice");
const AuditLog = require("../models/AuditLog");
const orgService = require("../services/saas/orgService");
const billing = require("../services/saas/billingService");
const { orgSummary } = require("../services/saas/orgSummary");
const { getPlan, PLANS } = require("../config/plans");
const { subscriptionState } = require("../services/saas/subscription");
const PlatformRequest = require("../models/PlatformRequest");
const env = require("../config/env");
const { signSupportToken } = require("../utils/tokens");

const DAY = 24 * 60 * 60 * 1000;

/** Monthly recurring revenue contribution of one org (INR, before GST). */
function mrrOf(org) {
  if (org.status !== "active" && org.status !== "past_due") return 0;
  // Approximate, in INR list prices (priceOverride is INR).
  const price = require("../config/pricing").planPrice(
    getPlan(org.plan).code,
    "INR",
  );
  const monthly =
    org.priceOverride ||
    (org.billingCycle === "annual"
      ? (price.annual || 0) / 12
      : price.monthly || 0);
  return Math.round(monthly);
}

/** GET /api/platform/stats */
const stats = asyncHandler(async (req, res) => {
  const orgs = await Organization.find({})
    .select(
      "plan status billingCycle priceOverride trialEndsAt createdAt usage whatsapp.status whatsapp.connectedVia",
    )
    .lean();
  const now = Date.now();
  const byStatus = {};
  const byPlan = {};
  let mrr = 0;
  let trialsEndingSoon = 0;
  for (const o of orgs) {
    byStatus[o.status] = (byStatus[o.status] || 0) + 1;
    byPlan[o.plan] = (byPlan[o.plan] || 0) + 1;
    mrr += mrrOf(o);
    if (
      o.status === "trialing" &&
      o.trialEndsAt &&
      new Date(o.trialEndsAt) - now < 3 * DAY &&
      new Date(o.trialEndsAt) > now
    )
      trialsEndingSoon += 1;
  }
  const since = new Date(now - 30 * DAY);
  const [
    signups30d,
    paid30d,
    totalUsers,
    activeUsers,
    totalLeads,
    failed30d,
    openRequests,
    newUsers30d,
    openTickets,
  ] = await Promise.all([
    Organization.countDocuments({ createdAt: { $gte: since } }),
    Invoice.aggregate([
      { $match: { status: "paid", paidAt: { $gte: since } } },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]),
    User.countDocuments({ isSuperAdmin: { $ne: true } }),
    User.countDocuments({
      isSuperAdmin: { $ne: true },
      isActive: true,
      lastLoginAt: { $gte: since },
    }),
    Lead.estimatedDocumentCount(),
    Invoice.countDocuments({ status: "failed", createdAt: { $gte: since } }),
    PlatformRequest.countDocuments({ status: "open" }),
    User.countDocuments({
      isSuperAdmin: { $ne: true },
      createdAt: { $gte: since },
    }),
    require("../models/SupportTicket").countDocuments({
      status: { $in: ["open", "in_progress"] },
      adminUnread: true,
    }),
  ]);
  const whatsappConnected = orgs.filter(
    (o) =>
      o.whatsapp?.status === "connected" || o.whatsapp?.connectedVia === "env",
  ).length;
  return new ApiResponse(200, {
    totalOrgs: orgs.length,
    byStatus,
    byPlan,
    mrr,
    arr: mrr * 12,
    signups30d,
    collected30d: paid30d[0]?.total || 0,
    trialsEndingSoon,
    totalUsers,
    activeUsers30d: activeUsers,
    newUsers30d,
    totalLeads,
    whatsappConnected,
    failedPayments30d: failed30d,
    openRequests,
    openTickets,
  }).send(res);
});

/** GET /api/platform/orgs?status=&plan=&search= */
const listOrgs = asyncHandler(async (req, res) => {
  const { status, plan, search } = req.query;
  const filter = {};
  if (status) filter.status = status;
  if (plan) filter.plan = plan;
  if (search) {
    const rx = new RegExp(
      String(search).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      "i",
    );
    filter.$or = [
      { name: rx },
      { city: rx },
      { billingEmail: rx },
      { phone: rx },
      { "whatsapp.displayPhoneNumber": rx },
    ];
  }
  const orgs = await Organization.find(filter)
    .sort({ createdAt: -1 })
    .limit(500)
    .lean();
  const ownerIds = orgs.map((o) => o.ownerUserId);
  const [owners, leadCounts, userCounts] = await Promise.all([
    User.find({ _id: { $in: ownerIds } })
      .select("name email phone lastLoginAt")
      .lean(),
    Lead.aggregate([
      { $match: { ownerId: { $in: ownerIds } } },
      { $group: { _id: "$ownerId", n: { $sum: 1 } } },
    ]),
    User.aggregate([
      { $match: { orgId: { $in: orgs.map((o) => o._id) }, isActive: true } },
      { $group: { _id: "$orgId", n: { $sum: 1 } } },
    ]),
  ]);
  const ownerMap = new Map(owners.map((u) => [String(u._id), u]));
  const leadMap = new Map(leadCounts.map((r) => [String(r._id), r.n]));
  const userMap = new Map(userCounts.map((r) => [String(r._id), r.n]));
  const items = orgs.map((o) => {
    const owner = ownerMap.get(String(o.ownerUserId));
    const usage = orgService.usageFor(o);
    return {
      id: String(o._id),
      name: o.name,
      city: o.city,
      businessType: o.businessType,
      plan: o.plan,
      planName: getPlan(o.plan).name,
      billingCycle: o.billingCycle,
      status: o.status,
      subscription: subscriptionState(o),
      trialEndsAt: o.trialEndsAt,
      currentPeriodEnd: o.currentPeriodEnd,
      mrr: mrrOf(o),
      owner: owner
        ? {
            name: owner.name,
            email: owner.email,
            phone: owner.phone,
            lastLoginAt: owner.lastLoginAt,
          }
        : null,
      contacts: leadMap.get(String(o.ownerUserId)) || 0,
      users: userMap.get(String(o._id)) || 0,
      aiConversations: usage.aiConversations,
      messagesSent: usage.messagesSent,
      whatsapp: {
        status:
          o.whatsapp?.connectedVia === "env" ? "connected" : o.whatsapp?.status,
        number: o.whatsapp?.displayPhoneNumber || null,
      },
      createdAt: o.createdAt,
    };
  });
  return new ApiResponse(200, { items }).send(res);
});

/** Additive: non-INR (AED/USD) org ke liye Razorpay International Payments ka reminder; INR org -> null. */
function gatewayWarning(currency) {
  const cur = String(currency || "INR").toUpperCase();
  if (cur === "INR") return null;
  if (
    String(process.env.RAZORPAY_INTL_ENABLED || "")
      .trim()
      .toLowerCase() === "true"
  )
    return null;
  return `${cur} payments need Razorpay International Payments enabled (Dashboard > Account & Settings). Set RAZORPAY_INTL_ENABLED=true once confirmed to hide this warning.`;
}

const getOrgDetail = asyncHandler(async (req, res) => {
  const snap = await orgService.getSnapshot(req.params.id, { fresh: true });
  if (!snap) throw ApiError.notFound("Company not found");
  const [team, invoices, org] = await Promise.all([
    User.find({ orgId: snap._id })
      .select("name email phone orgRole isActive lastLoginAt createdAt")
      .lean(),
    Invoice.find({ orgId: snap._id }).sort({ createdAt: -1 }).limit(50).lean(),
    Organization.findById(snap._id)
      .select(
        "notes limitOverrides priceOverride suspendedReason addons branding",
      )
      .lean(),
  ]);
  return new ApiResponse(200, {
    org: {
      ...(await orgSummary(snap)),
      notes: org.notes,
      limitOverrides: org.limitOverrides || {},
      suspendedReason: org.suspendedReason,
      addons: org.addons || {},
      branding: org.branding || {},
      paymentGatewayWarning: gatewayWarning(billing.currencyOf(snap)),
    },
    team,
    invoices,
  }).send(res);
});

/** PATCH /api/platform/orgs/:id — plan, status, trial, limits, notes, custom price. */
const updateOrg = asyncHandler(async (req, res) => {
  const org = await Organization.findById(req.params.id);
  if (!org) throw ApiError.notFound("Company not found");
  const b = req.body;
  if (b.plan) {
    if (!PLANS[b.plan]) throw ApiError.badRequest("Unknown plan");
    org.plan = b.plan;
  }
  if (b.billingCycle) org.billingCycle = b.billingCycle;
  if (b.status) {
    org.status = b.status;
    org.suspendedReason =
      b.status === "suspended"
        ? b.suspendedReason || "Suspended by PropAI"
        : null;
    if (
      b.status === "active" &&
      (!org.currentPeriodEnd || org.currentPeriodEnd < new Date())
    ) {
      org.currentPeriodEnd = new Date(
        Date.now() + (org.billingCycle === "annual" ? 365 : 30) * DAY,
      );
    }
  }
  if (b.extendTrialDays) {
    const from =
      org.trialEndsAt && org.trialEndsAt > new Date()
        ? org.trialEndsAt
        : new Date();
    org.trialEndsAt = new Date(
      from.getTime() + Number(b.extendTrialDays) * DAY,
    );
    if (org.status !== "active") org.status = "trialing";
  }
  if (b.currentPeriodEnd) org.currentPeriodEnd = new Date(b.currentPeriodEnd);
  if (b.limitOverrides !== undefined)
    org.limitOverrides = b.limitOverrides || {};
  if (b.featureOverrides !== undefined) {
    // null value = remove the override (back to the plan default).
    const next = {};
    for (const [k, v] of Object.entries(b.featureOverrides || {}))
      if (typeof v === "boolean") next[k] = v;
    org.featureOverrides = next;
    org.markModified("featureOverrides");
  }
  // Only the platform admin may change the billing country / currency after onboarding.
  if (b.country && b.country !== org.country) {
    // org.country = b.country;
    // org.currency = require('../config/pricing').currencyForCountry(b.country);
    const { getMarket } = require("../config/markets");
    if (!org.timezone || org.timezone === getMarket(org.country).timezone)
      org.timezone = getMarket(b.country).timezone;
    org.country = b.country;
    org.currency = require("../config/pricing").currencyForCountry(b.country);
  }
  // UAE AI calling approval: sirf platform admin (is route par). Audit log me meta: b ke saath jata hai.
  if (b.callingApproval !== undefined)
    org.callingApproval = b.callingApproval === true;
  if (b.priceOverride !== undefined)
    org.priceOverride = b.priceOverride || null;
  if (b.notes !== undefined) org.notes = b.notes;
  if (b.addons) {
    if (
      b.addons.extraUsers > 0 &&
      !require("../services/saas/permissions").teamAvailable(org)
    ) {
      throw ApiError.badRequest(
        "Extra users can only be granted on Growth and above (Starter and Trial have no team)",
      );
    }
    for (const k of ["extraUsers", "extraNumbers", "aiPacks"])
      if (b.addons[k] !== undefined) org.addons[k] = b.addons[k];
  }
  if (b.branding) {
    for (const k of ["productName", "logoUrl", "primaryColor", "customDomain"])
      if (b.branding[k] !== undefined) org.branding[k] = b.branding[k];
  }
  org.markModified("limitOverrides");
  await org.save();
  orgService.invalidate(org._id);
  if (b.branding)
    await require("../services/saas/corsOrigins").refreshCustomDomains();
  await AuditLog.create({
    userId: req.user.actorId,
    orgId: org._id,
    action: "platform.org.update",
    entityType: "Organization",
    entityId: org._id,
    meta: b,
    ip: req.ip,
  });
  return new ApiResponse(
    200,
    {
      org: await orgSummary(
        await orgService.getSnapshot(org._id, { fresh: true }),
      ),
    },
    "Company updated",
  ).send(res);
});

/** GET /api/platform/orgs/:id/email — sender state + wallet WITH our cost / margin split (admin only). */
const emailOverview = asyncHandler(async (req, res) => {
  const org = await Organization.findById(req.params.id)
    .select("name emailWallet")
    .lean();
  if (!org) throw ApiError.notFound("Company not found");
  const wallet = require("../services/email/emailWallet");
  const EmailSender = require("../models/EmailSender");
  const EmailWalletTx = require("../models/EmailWalletTx");
  const sender = await EmailSender.findOne({ orgId: org._id }).lean();
  const p = wallet.pricing();
  const rows = await EmailWalletTx.find({
    orgId: org._id,
    type: "debit",
    refundedAt: null,
  })
    .select("costMilli marginMilli")
    .lean();
  const sum = rows.reduce(
    (a, t) => ({
      cost: a.cost + (t.costMilli || 0),
      margin: a.margin + (t.marginMilli || 0),
    }),
    { cost: 0, margin: 0 },
  );
  return new ApiResponse(200, {
    sender: sender
      ? {
          email: sender.email,
          status: sender.status,
          domain: sender.domain,
          domainAuthStatus: sender.domainAuthStatus,
          paused: sender.paused,
          pausedReason: sender.pausedReason,
        }
      : null,
    wallet: {
      ...wallet.summary(org),
      costPerEmail: p.costMilli / 1000,
      marginPerEmail: p.marginMilli / 1000,
      totalCost: sum.cost / 1000,
      totalMargin: sum.margin / 1000,
      history: (
        await EmailWalletTx.find({ orgId: org._id, type: { $ne: "debit" } })
          .sort({ createdAt: -1 })
          .limit(30)
          .lean()
      ).map((t) => ({
        type: t.type,
        emails: t.emails,
        amount: t.amountMilli / 1000,
        note: t.note,
        at: t.createdAt,
      })),
    },
  }).send(res);
});

/** POST /api/platform/orgs/:id/email-credit { emails, note } — manual credit (negative = correction). Audited. */
const emailCredit = asyncHandler(async (req, res) => {
  const emails = Math.trunc(Number(req.body?.emails));
  if (!Number.isFinite(emails) || !emails || Math.abs(emails) > 1000000)
    throw ApiError.badRequest(
      "Enter a non-zero number of emails (max 1,000,000)",
    );
  const org = await Organization.findById(req.params.id).select("_id").lean();
  if (!org) throw ApiError.notFound("Company not found");
  const r = await require("../services/email/emailWallet").adminAdjust(
    org._id,
    { emails, actorId: req.user.actorId, note: req.body?.note },
  );
  if (!r.changed)
    throw ApiError.badRequest(
      r.reason === "insufficient"
        ? "Wallet balance is lower than this correction"
        : "Nothing changed",
    );
  await AuditLog.create({
    userId: req.user.actorId,
    orgId: org._id,
    action: "platform.email.credit",
    entityType: "Organization",
    entityId: org._id,
    meta: { emails, note: req.body?.note || "" },
    ip: req.ip,
  });
  return new ApiResponse(
    200,
    {
      wallet: require("../services/email/emailWallet").summary(
        await Organization.findById(org._id).select("emailWallet").lean(),
      ),
    },
    "Email wallet updated",
  ).send(res);
});

/** POST /api/platform/orgs/:id/email-unpause — after review, let a paused company send again. Audited. */
const emailUnpause = asyncHandler(async (req, res) => {
  const org = await Organization.findById(req.params.id).select("_id").lean();
  if (!org) throw ApiError.notFound("Company not found");
  await require("../models/EmailSender").updateOne(
    { orgId: org._id },
    { $set: { paused: false, pausedReason: null, pausedAt: null } },
  );
  await AuditLog.create({
    userId: req.user.actorId,
    orgId: org._id,
    action: "platform.email.unpause",
    entityType: "Organization",
    entityId: org._id,
    ip: req.ip,
  });
  return new ApiResponse(200, { ok: true }, "Email sending resumed").send(res);
});

/** POST /api/platform/orgs/:id/payments — record offline (UPI/bank) payment. */
const recordPayment = asyncHandler(async (req, res) => {
  await billing.recordOfflinePayment(req.params.id, req.body);
  await AuditLog.create({
    userId: req.user.actorId,
    orgId: req.params.id,
    action: "platform.org.payment",
    entityType: "Organization",
    meta: req.body,
    ip: req.ip,
  });
  return new ApiResponse(
    200,
    {
      org: await orgSummary(
        await orgService.getSnapshot(req.params.id, { fresh: true }),
      ),
    },
    "Payment recorded",
  ).send(res);
});

/** POST /api/platform/orgs/:id/support-session — open the company in the customer app (60 min). */
const supportSession = asyncHandler(async (req, res) => {
  const org = await Organization.findById(req.params.id).select("name").lean();
  if (!org) throw ApiError.notFound("Company not found");
  const admin = await User.findById(req.admin.id);
  const token = signSupportToken(admin, org._id);
  await AuditLog.create({
    userId: admin._id,
    orgId: org._id,
    action: "platform.support_session",
    entityType: "Organization",
    entityId: org._id,
    ip: req.ip,
  });
  // Token goes in the URL fragment so it never reaches server logs.
  const url = `${env.clientUrl.replace(/\/+$/, "")}/support#token=${encodeURIComponent(token)}&org=${encodeURIComponent(org.name)}`;
  return new ApiResponse(200, { url, expiresInMinutes: 60 }).send(res);
});

/** GET /api/platform/payments?status= — every invoice across companies. */
/** GET /api/platform/payments/:id/pdf — any company's invoice (platform admin). Same PDF service as the customer. */
const paymentPdf = asyncHandler(async (req, res) => {
  if (!/^[a-f\d]{24}$/i.test(String(req.params.id)))
    throw ApiError.notFound("Invoice not found");
  const { buffer, filename } =
    await require("../services/billing/invoiceService").pdfFor({
      _id: req.params.id,
    });
  res.set({
    "Content-Type": "application/pdf",
    "Content-Disposition": `attachment; filename="${filename}"`,
    "Content-Length": buffer.length,
    "Cache-Control": "private, no-store",
  });
  return res.status(200).send(buffer);
});

const listPayments = asyncHandler(async (req, res) => {
  const filter = {};
  if (["paid", "failed", "refunded", "pending"].includes(req.query.status))
    filter.status = req.query.status;
  const items = await Invoice.find(filter)
    .sort({ createdAt: -1 })
    .limit(500)
    .populate("orgId", "name city")
    .lean();
  const total = items
    .filter((i) => i.status === "paid")
    .reduce((a, i) => a + (i.amount || 0), 0);
  return new ApiResponse(200, {
    // Invoice document fields (invoiceNumber, subtotal, taxAmount, emailedAt, billedTo) are returned as stored.
    items: items.map((i) => ({
      ...i,
      invoiceNumber: i.invoiceNumber || null,
      subtotal: i.subtotal ?? null,
      taxAmount: i.taxAmount ?? null,
      emailedAt: i.emailedAt || null,
      billedTo: i.billedTo || null,
      org: i.orgId
        ? { id: String(i.orgId._id), name: i.orgId.name, city: i.orgId.city }
        : null,
      orgId: undefined,
    })),
    totalPaid: total,
  }).send(res);
});

/* ---- PropAI admin users ---- */
const adminView = (u) => ({
  id: String(u._id),
  name: u.name,
  email: u.email,
  isActive: u.isActive,
  lastLoginAt: u.lastLoginAt,
  createdAt: u.createdAt,
});

const listAdmins = asyncHandler(async (req, res) => {
  const or = [{ isSuperAdmin: true }];
  if (env.saas.superAdminEmails.length)
    or.push({ email: { $in: env.saas.superAdminEmails } });
  const admins = await User.find({ $or: or }).sort({ createdAt: 1 }).lean();
  return new ApiResponse(200, { items: admins.map(adminView) }).send(res);
});

const createAdmin = asyncHandler(async (req, res) => {
  const email = String(req.body.email).trim().toLowerCase();
  if (await User.exists({ email }))
    throw ApiError.conflict("A login already exists for this email");
  const user = new User({
    name: req.body.name,
    email,
    role: "admin",
    isSuperAdmin: true,
    orgId: null,
  });
  user.setPassword(req.body.password);
  await user.save();
  await AuditLog.create({
    userId: req.admin.id,
    action: "platform.admin.create",
    entityType: "User",
    entityId: user._id,
    meta: { email },
    ip: req.ip,
  });
  return new ApiResponse(201, { admin: adminView(user) }, "Admin added").send(
    res,
  );
});

const updateAdmin = asyncHandler(async (req, res) => {
  if (req.params.id === req.admin.id && req.body.isActive === false)
    throw ApiError.badRequest("You can’t deactivate yourself");
  const user = await User.findOne({ _id: req.params.id, isSuperAdmin: true });
  if (!user) throw ApiError.notFound("Admin not found");
  if (typeof req.body.isActive === "boolean") {
    user.isActive = req.body.isActive;
    if (!user.isActive) user.adminRefreshTokenHash = null;
  }
  if (req.body.name) user.name = req.body.name;
  await user.save();
  await AuditLog.create({
    userId: req.admin.id,
    action: "platform.admin.update",
    entityType: "User",
    entityId: user._id,
    meta: req.body,
    ip: req.ip,
  });
  return new ApiResponse(200, { admin: adminView(user) }).send(res);
});

/* ---- Customer requests (add-ons, Enterprise, white-label, voice) ---- */
const listRequests = asyncHandler(async (req, res) => {
  const filter = {};
  if (["open", "done", "rejected"].includes(req.query.status))
    filter.status = req.query.status;
  const items = await PlatformRequest.find(filter)
    .sort({ createdAt: -1 })
    .limit(300)
    .populate("orgId", "name city plan")
    .populate("userId", "name email phone")
    .lean();
  return new ApiResponse(200, { items }).send(res);
});

const updateRequest = asyncHandler(async (req, res) => {
  const r = await PlatformRequest.findById(req.params.id);
  if (!r) throw ApiError.notFound("Request not found");
  if (req.body.status) {
    r.status = req.body.status;
    r.resolvedAt = req.body.status === "open" ? null : new Date();
  }
  if (req.body.adminNote !== undefined) r.adminNote = req.body.adminNote;
  await r.save();
  return new ApiResponse(200, { request: r }).send(res);
});

/** GET /api/platform/activity — recent platform + signup + payment events. */
const activity = asyncHandler(async (req, res) => {
  const items = await AuditLog.find({
    action: { $regex: "^(platform\\.|auth\\.signup|billing\\.|admin\\.)" },
  })
    .sort({ createdAt: -1 })
    .limit(100)
    .populate("userId", "name email")
    .populate("orgId", "name")
    .lean();
  return new ApiResponse(200, { items }).send(res);
});

/** Revenue by month (last 12 months) for the admin dashboard chart. */
const revenue = asyncHandler(async (req, res) => {
  const since = new Date();
  since.setMonth(since.getMonth() - 11, 1);
  since.setHours(0, 0, 0, 0);
  // Grouped in JS (IST months) — simple and portable across MongoDB versions.
  const monthKey = (d) =>
    new Date(new Date(d).getTime() + 330 * 60000).toISOString().slice(0, 7);
  const [paid, orgs] = await Promise.all([
    Invoice.find({ status: "paid", paidAt: { $gte: since } })
      .select("amount paidAt")
      .lean(),
    Organization.find({ createdAt: { $gte: since } })
      .select("createdAt")
      .lean(),
  ]);
  const rows = new Map();
  paid.forEach((i) =>
    rows.set(
      monthKey(i.paidAt),
      (rows.get(monthKey(i.paidAt)) || 0) + (i.amount || 0),
    ),
  );
  const signups = new Map();
  orgs.forEach((o) =>
    signups.set(
      monthKey(o.createdAt),
      (signups.get(monthKey(o.createdAt)) || 0) + 1,
    ),
  );
  const months = [];
  for (let i = 0; i < 12; i += 1) {
    const d = new Date(since);
    d.setMonth(since.getMonth() + i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    months.push({
      month: key,
      revenue: rows.get(key) || 0,
      signups: signups.get(key) || 0,
    });
  }
  return new ApiResponse(200, { months }).send(res);
});

/* ------------------------------------------------------------------ */
/* Coupons + plan offers (admin panel)                                 */
/* ------------------------------------------------------------------ */
const Coupon = require("../models/Coupon");
const CouponRedemption = require("../models/CouponRedemption");
const PlanOffer = require("../models/PlanOffer");
const pricingConfig = require("../config/pricing");
const pricingService = require("../services/billing/pricingService");

const OBJECT_ID = /^[a-f\d]{24}$/i;
const dupMessage = (err, what) =>
  /E11000|duplicate/i.test(err.message)
    ? ApiError.conflict(`${what} already exists`)
    : err;

/** GET /api/platform/coupons */
const listCoupons = asyncHandler(async (req, res) => {
  const items = await Coupon.find({}).sort({ createdAt: -1 }).limit(500).lean();
  return new ApiResponse(200, { items }).send(res);
});

/** POST /api/platform/coupons */
const createCoupon = asyncHandler(async (req, res) => {
  const b = { ...req.body, code: pricingService.normaliseCode(req.body.code) };
  if (b.type === "percent") b.currency = null;
  let coupon;
  try {
    coupon = await Coupon.create({ ...b, createdBy: req.user.actorId });
  } catch (err) {
    throw dupMessage(err, "A coupon with this code");
  }
  await AuditLog.create({
    userId: req.user.actorId,
    action: "platform.coupon.create",
    entityType: "Coupon",
    entityId: coupon._id,
    meta: { code: coupon.code, type: coupon.type, value: coupon.value },
    ip: req.ip,
  });
  return new ApiResponse(201, { coupon }, "Coupon created").send(res);
});

/** PATCH /api/platform/coupons/:id — edit, or { active:false } to disable. */
const updateCoupon = asyncHandler(async (req, res) => {
  const existing = await Coupon.findById(req.params.id).lean();
  if (!existing) throw ApiError.notFound("Coupon not found");
  const merged = { ...existing, ...req.body };
  if (merged.type === "flat" && !merged.currency)
    throw ApiError.badRequest("A flat coupon needs a currency");
  if (merged.type === "percent" && merged.value > 100)
    throw ApiError.badRequest("A percent coupon can be at most 100");
  const update = { ...req.body };
  if (update.type === "percent") update.currency = null;
  const coupon = await Coupon.findByIdAndUpdate(
    req.params.id,
    { $set: update },
    { new: true },
  ).lean();
  await AuditLog.create({
    userId: req.user.actorId,
    action:
      req.body.active === false
        ? "platform.coupon.disable"
        : "platform.coupon.update",
    entityType: "Coupon",
    entityId: coupon._id,
    meta: { code: coupon.code, changes: req.body },
    ip: req.ip,
  });
  return new ApiResponse(200, { coupon }, "Coupon updated").send(res);
});

/** POST /api/platform/coupons/:id/disable */
const disableCoupon = asyncHandler(async (req, res) => {
  if (!OBJECT_ID.test(String(req.params.id)))
    throw ApiError.notFound("Coupon not found");
  const coupon = await Coupon.findByIdAndUpdate(
    req.params.id,
    { $set: { active: false } },
    { new: true },
  ).lean();
  if (!coupon) throw ApiError.notFound("Coupon not found");
  await AuditLog.create({
    userId: req.user.actorId,
    action: "platform.coupon.disable",
    entityType: "Coupon",
    entityId: coupon._id,
    meta: { code: coupon.code },
    ip: req.ip,
  });
  return new ApiResponse(200, { coupon }, "Coupon disabled").send(res);
});

/** GET /api/platform/coupons/:id/redemptions */
const couponRedemptions = asyncHandler(async (req, res) => {
  if (!OBJECT_ID.test(String(req.params.id)))
    throw ApiError.notFound("Coupon not found");
  const items = await CouponRedemption.find({ couponId: req.params.id })
    .sort({ createdAt: -1 })
    .limit(200)
    .populate("orgId", "name")
    .lean();
  return new ApiResponse(200, { items }).send(res);
});

/** GET /api/platform/plan-offers */
const listPlanOffers = asyncHandler(async (req, res) => {
  const items = await PlanOffer.find({})
    .sort({ plan: 1, cycle: 1, currency: 1 })
    .lean();
  return new ApiResponse(200, { items }).send(res);
});

/** PUT /api/platform/plan-offers — create or replace the offer for plan + cycle + currency. */
const setPlanOffer = asyncHandler(async (req, res) => {
  const {
    plan,
    cycle,
    currency,
    offerPrice,
    label = "",
    validFrom = null,
    validUntil = null,
    active = true,
  } = req.body;
  if (!pricingConfig.supported(currency))
    throw ApiError.badRequest(`${currency} is not a supported currency`);
  const p = pricingConfig.planPrice(plan, currency);
  const listPrice = cycle === "annual" ? p.annual : p.monthly;
  const price = pricingService.roundFor(offerPrice, currency);
  if (!listPrice || !(price < listPrice))
    throw ApiError.badRequest(
      `The offer price must be lower than the list price (${currency} ${listPrice}).`,
    );
  if (validFrom && validUntil && validFrom > validUntil)
    throw ApiError.badRequest("validUntil must be after validFrom");
  const offer = await PlanOffer.findOneAndUpdate(
    { plan, cycle, currency },
    {
      $set: {
        offerPrice: price,
        label,
        validFrom,
        validUntil,
        active,
        createdBy: req.user.actorId,
      },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  ).lean();
  await AuditLog.create({
    userId: req.user.actorId,
    action: "platform.offer.set",
    entityType: "PlanOffer",
    entityId: offer._id,
    meta: { plan, cycle, currency, offerPrice: price, listPrice, active },
    ip: req.ip,
  });
  return new ApiResponse(200, { offer }, "Offer saved").send(res);
});

/** DELETE /api/platform/plan-offers/:id — clears the offer (list price applies again). */
const clearPlanOffer = asyncHandler(async (req, res) => {
  if (!OBJECT_ID.test(String(req.params.id)))
    throw ApiError.notFound("Offer not found");
  const offer = await PlanOffer.findByIdAndDelete(req.params.id).lean();
  if (!offer) throw ApiError.notFound("Offer not found");
  await AuditLog.create({
    userId: req.user.actorId,
    action: "platform.offer.clear",
    entityType: "PlanOffer",
    entityId: offer._id,
    meta: { plan: offer.plan, cycle: offer.cycle, currency: offer.currency },
    ip: req.ip,
  });
  return new ApiResponse(200, { cleared: true }, "Offer cleared").send(res);
});

/* ------------------------------------------------------------------ */
/* Customer users (every login across all companies) + audit log       */
/* ------------------------------------------------------------------ */
const isStaff = (u) =>
  Boolean(
    u &&
    (u.isSuperAdmin ||
      env.saas.superAdminEmails.includes(String(u.email).toLowerCase())),
  );
const escapeRx = (v) =>
  new RegExp(String(v).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
const userRow = (u, orgMap) => {
  const org = u.orgId ? orgMap.get(String(u.orgId)) : null;
  return {
    id: String(u._id),
    name: u.name,
    email: u.email,
    phone: u.phone || null,
    orgRole: u.orgRole === "manager" ? "agent" : u.orgRole,
    isActive: u.isActive !== false,
    emailVerified: u.emailVerified !== false,
    mustChangePassword: !!u.mustChangePassword,
    lastLoginAt: u.lastLoginAt || null,
    createdAt: u.createdAt,
    org: org
      ? {
          id: String(org._id),
          name: org.name,
          plan: org.plan,
          status: org.status,
        }
      : null,
  };
};

/** GET /api/platform/users?search=&status=&role=&page=&limit= */
const listUsers = asyncHandler(async (req, res) => {
  const { search, status, role } = req.query;
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 50));
  const filter = { isSuperAdmin: { $ne: true } };
  if (env.saas.superAdminEmails.length)
    filter.email = { $nin: env.saas.superAdminEmails };
  if (status === "active") filter.isActive = { $ne: false };
  if (status === "inactive") filter.isActive = false;
  if (status === "unverified") filter.emailVerified = false;
  if (["owner", "agent"].includes(role))
    filter.orgRole = role === "agent" ? { $in: ["agent", "manager"] } : "owner";
  if (search) {
    const rx = escapeRx(search);
    const orgIds = (
      await Organization.find({ name: rx }).select("_id").limit(200).lean()
    ).map((o) => o._id);
    filter.$or = [
      { name: rx },
      { email: rx },
      { phone: rx },
      ...(orgIds.length ? [{ orgId: { $in: orgIds } }] : []),
    ];
  }
  const [total, users] = await Promise.all([
    User.countDocuments(filter),
    User.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
  ]);
  const orgs = await Organization.find({
    _id: { $in: users.map((u) => u.orgId).filter(Boolean) },
  })
    .select("name plan status")
    .lean();
  const orgMap = new Map(orgs.map((o) => [String(o._id), o]));
  return new ApiResponse(200, {
    items: users.map((u) => userRow(u, orgMap)),
    total,
    page,
    pages: Math.max(1, Math.ceil(total / limit)),
  }).send(res);
});

/** GET /api/platform/users/:id — one user, their company and recent activity. */
const getUserDetail = asyncHandler(async (req, res) => {
  if (!OBJECT_ID.test(String(req.params.id)))
    throw ApiError.notFound("User not found");
  const user = await User.findById(req.params.id).lean();
  if (!user || isStaff(user)) throw ApiError.notFound("User not found");
  const org = user.orgId
    ? await Organization.findById(user.orgId)
        .select(
          "name plan status city billingEmail trialEndsAt currentPeriodEnd",
        )
        .lean()
    : null;
  const [recent, invoices] = await Promise.all([
    AuditLog.find({ userId: user._id })
      .sort({ createdAt: -1 })
      .limit(30)
      .lean(),
    org && String(org._id) && user.orgRole === "owner"
      ? Invoice.find({ orgId: org._id })
          .sort({ createdAt: -1 })
          .limit(20)
          .lean()
      : [],
  ]);
  return new ApiResponse(200, {
    user: {
      ...userRow(user, new Map(org ? [[String(org._id), org]] : [])),
      permissions: user.permissions || null,
      role: user.role,
    },
    org: org ? { ...org, id: String(org._id) } : null,
    recent,
    invoices,
  }).send(res);
});

/** PATCH /api/platform/users/:id { isActive?, name?, phone? } — block / unblock a login. Audited. */
const updateUser = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user || isStaff(user)) throw ApiError.notFound("User not found");
  const b = req.body;
  if (typeof b.isActive === "boolean") {
    user.isActive = b.isActive;
    if (!b.isActive) {
      user.refreshTokenHash = null;
      user.tokenVersion = (user.tokenVersion || 0) + 1; // signs the user out everywhere
    }
  }
  if (b.name) user.name = b.name;
  if (b.phone !== undefined) user.phone = b.phone;
  await user.save();
  await AuditLog.create({
    userId: req.admin.id,
    orgId: user.orgId || null,
    action: "platform.user.update",
    entityType: "User",
    entityId: user._id,
    meta: b,
    ip: req.ip,
  });
  const org = user.orgId
    ? await Organization.findById(user.orgId).select("name plan status").lean()
    : null;
  return new ApiResponse(
    200,
    {
      user: userRow(
        user.toObject(),
        new Map(org ? [[String(org._id), org]] : []),
      ),
    },
    "User updated",
  ).send(res);
});

/** POST /api/platform/users/:id/password { password } — set a temporary password; user must change it at next login. Audited. */
const setUserPassword = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user || isStaff(user)) throw ApiError.notFound("User not found");
  user.setPassword(req.body.password);
  user.mustChangePassword = true;
  user.refreshTokenHash = null;
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();
  await AuditLog.create({
    userId: req.admin.id,
    orgId: user.orgId || null,
    action: "platform.user.password",
    entityType: "User",
    entityId: user._id,
    ip: req.ip,
  });
  return new ApiResponse(
    200,
    { ok: true },
    "Password set — the user must change it at next login",
  ).send(res);
});

/** GET /api/platform/audit?action=&search=&orgId=&page= — full audit trail across all companies. */
const auditTrail = asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 50));
  const filter = {};
  if (req.query.action)
    filter.action = {
      $regex: `^${String(req.query.action).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`,
      $options: "i",
    };
  if (req.query.orgId && OBJECT_ID.test(String(req.query.orgId)))
    filter.orgId = req.query.orgId;
  if (req.query.search)
    filter.action = {
      $regex: String(req.query.search).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      $options: "i",
    };
  const [total, items] = await Promise.all([
    AuditLog.countDocuments(filter),
    AuditLog.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate("userId", "name email")
      .populate("orgId", "name")
      .lean(),
  ]);
  return new ApiResponse(200, {
    items,
    total,
    page,
    pages: Math.max(1, Math.ceil(total / limit)),
  }).send(res);
});

/* ------------------------------------------------------------------ */
/* Support tickets (customer → Visitsly)                               */
/* ------------------------------------------------------------------ */
const SupportTicket = require("../models/SupportTicket");
const support = require("./supportController");

const ticketRow = (t) => ({
  id: String(t._id),
  number: t.number,
  subject: t.subject,
  category: t.category,
  priority: t.priority,
  status: t.status,
  adminUnread: !!t.adminUnread,
  lastReplyBy: t.lastReplyBy,
  lastMessageAt: t.lastMessageAt,
  createdAt: t.createdAt,
  resolvedAt: t.resolvedAt,
  rating: t.rating,
  org:
    t.orgId && t.orgId._id
      ? {
          id: String(t.orgId._id),
          name: t.orgId.name,
          plan: t.orgId.plan,
          status: t.orgId.status,
        }
      : null,
  user:
    t.userId && t.userId._id
      ? {
          id: String(t.userId._id),
          name: t.userId.name,
          email: t.userId.email,
          phone: t.userId.phone,
        }
      : null,
  assignedTo:
    t.assignedTo && t.assignedTo._id
      ? { id: String(t.assignedTo._id), name: t.assignedTo.name }
      : null,
});

/** GET /api/platform/tickets?status=&priority=&search=&page= */
const listTickets = asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 30));
  const filter = {};
  if (req.query.status === "active")
    filter.status = { $in: ["open", "in_progress", "waiting_customer"] };
  else if (SupportTicket.STATUSES.includes(req.query.status))
    filter.status = req.query.status;
  if (SupportTicket.PRIORITIES.includes(req.query.priority))
    filter.priority = req.query.priority;
  if (req.query.orgId && OBJECT_ID.test(String(req.query.orgId)))
    filter.orgId = req.query.orgId;
  if (req.query.search) {
    const rx = escapeRx(req.query.search);
    const orgIds = (
      await Organization.find({ name: rx }).select("_id").limit(100).lean()
    ).map((o) => o._id);
    filter.$or = [
      { subject: rx },
      { number: rx },
      ...(orgIds.length ? [{ orgId: { $in: orgIds } }] : []),
    ];
  }
  const [total, items, counts] = await Promise.all([
    SupportTicket.countDocuments(filter),
    SupportTicket.find(filter)
      .select("-messages")
      .sort({ adminUnread: -1, lastMessageAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate("orgId", "name plan status")
      .populate("userId", "name email phone")
      .populate("assignedTo", "name")
      .lean(),
    SupportTicket.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }]),
  ]);
  const byStatus = Object.fromEntries(counts.map((c) => [c._id, c.n]));
  return new ApiResponse(200, {
    items: items.map(ticketRow),
    total,
    page,
    pages: Math.max(1, Math.ceil(total / limit)),
    byStatus,
  }).send(res);
});

/** GET /api/platform/tickets/:id — full thread incl. internal notes; marks it read. */
const getTicket = asyncHandler(async (req, res) => {
  if (!OBJECT_ID.test(String(req.params.id)))
    throw ApiError.notFound("Ticket not found");
  const t = await SupportTicket.findById(req.params.id)
    .populate("orgId", "name plan status")
    .populate("userId", "name email phone")
    .populate("assignedTo", "name");
  if (!t) throw ApiError.notFound("Ticket not found");
  if (t.adminUnread) {
    t.adminUnread = false;
    await t.save();
  }
  const o = t.toObject();
  return new ApiResponse(200, {
    ticket: {
      ...ticketRow(o),
      messages: (o.messages || []).map((m) => ({
        id: String(m._id),
        authorType: m.authorType,
        authorName: m.authorName,
        body: m.body,
        internal: !!m.internal,
        createdAt: m.createdAt,
      })),
    },
  }).send(res);
});

/** POST /api/platform/tickets/:id/reply { message, internal?, status? } */
const replyTicket = asyncHandler(async (req, res) => {
  const t = await SupportTicket.findById(req.params.id);
  if (!t) throw ApiError.notFound("Ticket not found");
  const { message, internal = false, status } = req.body;
  t.messages.push({
    authorType: "admin",
    authorId: req.admin.id,
    authorName: req.admin.name,
    body: message,
    internal,
  });
  if (!internal) {
    t.lastMessageAt = new Date();
    t.lastReplyBy = "admin";
    t.customerUnread = true;
    if (t.status === "open" && !status) t.status = "in_progress";
  }
  if (status && SupportTicket.STATUSES.includes(status)) {
    t.status = status;
    t.resolvedAt = ["resolved", "closed"].includes(status)
      ? t.resolvedAt || new Date()
      : null;
  }
  if (!t.assignedTo) t.assignedTo = req.admin.id;
  t.adminUnread = false;
  await t.save();
  if (!internal) await support.notifyCustomer(t);
  await AuditLog.create({
    userId: req.admin.id,
    orgId: t.orgId,
    action: internal ? "platform.ticket.note" : "platform.ticket.reply",
    entityType: "SupportTicket",
    entityId: t._id,
    meta: { number: t.number, status: t.status },
    ip: req.ip,
  });
  return new ApiResponse(
    200,
    { ok: true, status: t.status },
    internal ? "Note added" : "Reply sent",
  ).send(res);
});

/** PATCH /api/platform/tickets/:id { status?, priority?, assignedTo? } */
const updateTicket = asyncHandler(async (req, res) => {
  const t = await SupportTicket.findById(req.params.id);
  if (!t) throw ApiError.notFound("Ticket not found");
  const b = req.body;
  if (b.status) {
    t.status = b.status;
    t.resolvedAt = ["resolved", "closed"].includes(b.status)
      ? t.resolvedAt || new Date()
      : null;
    if (["resolved", "closed"].includes(b.status)) t.customerUnread = true;
  }
  if (b.priority) t.priority = b.priority;
  if (b.assignedTo !== undefined) t.assignedTo = b.assignedTo;
  await t.save();
  if (b.status === "resolved") await support.notifyCustomer(t);
  await AuditLog.create({
    userId: req.admin.id,
    orgId: t.orgId,
    action: "platform.ticket.update",
    entityType: "SupportTicket",
    entityId: t._id,
    meta: { number: t.number, ...b },
    ip: req.ip,
  });
  return new ApiResponse(200, { ok: true }, "Ticket updated").send(res);
});

module.exports = {
  listTickets,
  getTicket,
  replyTicket,
  updateTicket,
  listUsers,
  getUserDetail,
  updateUser,
  setUserPassword,
  auditTrail,
  emailOverview,
  emailCredit,
  emailUnpause,
  listCoupons,
  createCoupon,
  updateCoupon,
  disableCoupon,
  couponRedemptions,
  listPlanOffers,
  setPlanOffer,
  clearPlanOffer,
  stats,
  listOrgs,
  getOrgDetail,
  updateOrg,
  recordPayment,
  supportSession,
  listPayments,
  paymentPdf,
  listAdmins,
  createAdmin,
  updateAdmin,
  listRequests,
  updateRequest,
  activity,
  revenue,
};
