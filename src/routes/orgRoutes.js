const express = require("express");
const rateLimit = require("express-rate-limit");
const router = express.Router();
const authenticate = require("../middlewares/auth");
const roleGuard = require("../middlewares/roleGuard");
const validate = require("../middlewares/validate");
const c = require("../controllers/orgController");
const v = require("../validators/saasValidators");
const g = require("../controllers/growthController");
const cp = require("../controllers/cpController");
const { z } = require("zod");
const { requireFeature } = require("../services/saas/subscription");

const oid = z.string().regex(/^[a-f\d]{24}$/i);
const s = {
  sources: z.object({
    body: z.object({
      autoWhatsapp: z.boolean().optional(),
      regenerateKey: z.boolean().optional(),
    }),
  }),
  metaPages: z.object({
    body: z.object({ userAccessToken: z.string().min(20) }),
  }),
  metaConnect: z.object({
    body: z.object({
      pageId: z.string().regex(/^\d+$/),
      pageToken: z.string().min(20).optional(),
      pageName: z.string().max(150).optional(),
    }),
  }),
  routing: z.object({
    body: z.object({
      mode: z.enum(["off", "round_robin"]).optional(),
      agentIds: z.array(oid).max(200).optional(),
      agentsSeeOnlyAssigned: z.boolean().optional(),
    }),
  }),
  assign: z.object({
    body: z.object({
      leadIds: z.array(oid).min(1).max(5000),
      userId: oid.nullable(),
    }),
  }),
  weekly: z.object({
    body: z.object({
      enabled: z.boolean().optional(),
      phone: z.string().max(20).nullable().optional(),
    }),
  }),
  number: z.object({
    body: z.object({
      reconnect: z.boolean().optional(),
      label: z.string().max(40).optional(),
      accessToken: z.string().min(20).optional(),
      phoneNumberId: z.string().regex(/^\d+$/),
      businessAccountId: z.string().regex(/^\d+$/).optional(),
    }),
  }),
  cpSettings: z.object({
    body: z.object({
      enabled: z.boolean().optional(),
      defaultCommissionPct: z.number().min(0).max(20).optional(),
      leadProtectionDays: z.number().int().min(7).max(365).optional(),
      autoApprove: z.boolean().optional(),
    }),
  }),
  cpUpdate: z.object({
    params: z.object({ id: oid }),
    body: z.object({
      status: z
        .enum(["pending", "approved", "rejected", "suspended"])
        .optional(),
      commissionPct: z.number().min(0).max(20).nullable().optional(),
    }),
  }),
  deal: z.object({
    params: z.object({ leadId: oid }),
    body: z.object({
      dealValue: z.number().min(0).max(1e11).optional(),
      bookedAt: z.string().optional(),
      undo: z.boolean().optional(),
    }),
  }),
};

router.use(authenticate);

const managers = roleGuard.org("owner");

router.get("/", c.getOrg);
// Data protection (owner only). Existing routes ko nahi chhua.
const dp = require("../controllers/dataProtectionController");
router.get("/data-export", managers, dp.exportData);
router.post("/delete-request", managers, dp.deleteRequest);
router.patch("/", managers, validate(v.updateOrgSchema), c.updateOrg);
router.patch(
  "/onboarding",
  managers,
  validate(v.onboardingSchema),
  c.updateOnboarding,
);
// Onboarding wizard (owner only): final submit + per-step draft.
router.patch(
  "/profile",
  roleGuard.org("owner"),
  validate(v.orgProfileSchema),
  c.updateProfile,
);
router.patch(
  "/profile/draft",
  roleGuard.org("owner"),
  validate(v.orgProfileDraftSchema),
  c.saveProfileDraft,
);

router.get("/whatsapp", managers, c.getWhatsapp);
router.get("/whatsapp/number-labels", c.whatsappNumberLabels);
router.get("/whatsapp/health", managers, c.whatsappHealth);
router.post("/whatsapp/fix-webhook", managers, c.fixWhatsappWebhook);
router.post(
  "/whatsapp/embedded-signup",
  managers,
  validate(v.embeddedSignupSchema),
  c.connectEmbedded,
); // backward-compatible legacy flow
router.post(
  "/whatsapp/embedded-signup/prepare",
  managers,
  validate(v.embeddedSignupPrepareSchema),
  c.prepareEmbeddedSignup,
);
router.post(
  "/whatsapp/embedded-signup/complete",
  managers,
  validate(v.embeddedSignupCompleteSchema),
  c.completeEmbeddedSignup,
);
router.post(
  "/whatsapp/manual",
  managers,
  validate(v.manualConnectSchema),
  c.connectManual,
);
router.post("/whatsapp/disconnect", managers, c.disconnectWhatsapp);
router.post(
  "/whatsapp/test-message",
  managers,
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) =>
      String(req.org?._id || req.user?.actorId || "authenticated"),
    message: {
      success: false,
      message: "Too many test messages. Try again in 15 minutes.",
    },
  }),
  validate(v.whatsappTestMessageSchema),
  c.sendWhatsappTestMessage,
);
router.post("/whatsapp/coexistence/sync", managers, c.retryCoexistenceSync);
router.post(
  "/whatsapp/numbers/:phoneNumberId/coexistence/sync",
  managers,
  c.retryCoexistenceSync,
);
router.get(
  "/whatsapp/opening-template/options",
  managers,
  c.listOpeningTemplateOptions,
);
router.patch(
  "/whatsapp/opening-template",
  managers,
  validate(v.openingTemplateSchema),
  c.updateOpeningTemplate,
);

router.post("/whatsapp/numbers", managers, validate(s.number), c.addNumber);
router.delete("/whatsapp/numbers/:phoneNumberId", managers, c.removeNumber);

// Lead sources (website form, hosted form, portals, Google Ads, Meta Lead Ads)
router.get("/lead-sources", managers, g.getLeadSources);
router.patch(
  "/lead-sources",
  managers,
  validate(s.sources),
  g.updateLeadSources,
);
router.post(
  "/lead-sources/test",
  managers,
  validate(
    z.object({
      body: z.object({
        phone: z.string().trim().min(10).max(20),
        name: z.string().trim().max(80).optional(),
        source: z
          .enum([
            "website_form",
            "facebook_ads",
            "google_ads",
            "99acres",
            "magicbricks",
            "housing",
            "propertyfinder",
            "bayut",
            "dubizzle",
          ])
          .optional(),
      }),
    }),
  ),
  g.testLeadSource,
);
router.post(
  "/lead-sources/meta/pages",
  managers,
  requireFeature("metaLeadAds"),
  validate(s.metaPages),
  g.metaPages,
);
router.post(
  "/lead-sources/meta/connect",
  managers,
  requireFeature("metaLeadAds"),
  validate(s.metaConnect),
  g.metaConnect,
);

router.post("/lead-sources/meta/disconnect", managers, g.metaDisconnect);
// Dubai portal webhook (owner only, AE orgs). Secret sirf rotate response me ek baar.
router.get(
  "/lead-sources/portal-webhook",
  managers,
  require("../controllers/portalWebhookController").ownerStatus,
);
router.post(
  "/lead-sources/portal-webhook/rotate",
  managers,
  require("../controllers/portalWebhookController").ownerRotate,
);

// Lead routing (Growth+: Team Lead Assignment)
const routingFeature = requireFeature("teamRouting");
router.get("/routing", managers, g.getRouting);
router.patch(
  "/routing",
  managers,
  routingFeature,
  validate(s.routing),
  g.updateRouting,
);
router.post(
  "/routing/assign",
  managers,
  routingFeature,
  validate(s.assign),
  g.assignLeads,
);
router.post(
  "/routing/distribute",
  managers,
  routingFeature,
  g.distributeUnassigned,
);

// Weekly WhatsApp report (Builder Pro+)
router.patch(
  "/weekly-report",
  managers,
  requireFeature("weeklyReports"),
  validate(s.weekly),
  g.updateWeeklyReport,
);

// Channel partners (builders)
router.get("/channel-partners", managers, cp.listPartners);
router.patch(
  "/channel-partners/settings",
  managers,
  validate(s.cpSettings),
  cp.updateSettings,
);
router.patch(
  "/channel-partners/:id",
  managers,
  validate(s.cpUpdate),
  cp.updatePartner,
);
router.post("/deals/:leadId", managers, validate(s.deal), cp.markBooked);

// Requests to PropAI (add-ons, Enterprise, white-label, AI calling)
router.get("/requests", managers, g.listMyRequests);
router.post(
  "/requests",
  managers,
  validate(v.customerRequestSchema),
  g.createRequest,
);

router.get("/team", managers, c.listTeam);
router.post("/team", managers, validate(v.inviteSchema), c.inviteMember);
router.post("/team/bulk", managers, validate(v.bulkInviteSchema), c.bulkInvite);
router.post(
  "/team/:id/set-password",
  managers,
  validate(v.setMemberPasswordSchema),
  c.setMemberPassword,
);
router.patch(
  "/team/:id",
  managers,
  validate(v.updateMemberSchema),
  c.updateMember,
);
router.post(
  "/team/:id/reset-password",
  managers,
  validate(v.memberIdSchema),
  c.resetMemberPassword,
);

module.exports = router;
