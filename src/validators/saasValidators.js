const { z } = require("zod");

// Only Owner and Agent exist; teammates are always added as agents.
const orgRoles = z.enum(["agent"]);
const permissionsSchema = z
  .object({
    dashboard: z.boolean(),
    leads: z.boolean(),
    inbox: z.boolean(),
    whatsappLeads: z.boolean(),
    siteVisits: z.boolean(),
    followUps: z.boolean(),
    properties: z.boolean(),
    leadCreate: z.boolean(),
    leadImport: z.boolean(),
    leadEdit: z.boolean(),
    leadDelete: z.boolean(),
    chatReply: z.boolean(),
    showFullPhone: z.boolean(),
  })
  .partial()
  .strict();
const planCode = z.enum(["starter", "growth", "builder", "enterprise"]);
const cycle = z.enum(["monthly", "annual"]);

const updateOrgSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2).max(120).optional(),
    city: z.string().trim().max(80).optional(),
    businessType: z.enum(["broker", "agency", "builder", "other"]).optional(),
    gstin: z.string().trim().max(20).optional(),
    taxId: z.string().trim().max(30).optional(),
    brokerOrn: z.string().trim().max(30).optional(), // AE only; format check nahi (verify with local counsel)
    billingEmail: z.string().email().optional().or(z.literal("")),
    phone: z.string().trim().max(20).optional(),
    country: z.string().trim().toUpperCase().max(8).optional(),
  }),
});

const countryCode = z
  .string()
  .trim()
  .toUpperCase()
  .refine(
    (c) => require("../config/countries").isCountryCode(c),
    "Choose a valid country",
  );

// Onboarding wizard — final submit (PATCH /api/org/profile).
const orgProfileSchema = z.object({
  body: z.object({
    ownerName: z.string().trim().min(2, "Enter your name").max(100),
    companyName: z.string().trim().min(2, "Enter your company name").max(120),
    country: countryCode,
    city: z.string().trim().min(2, "Enter your city").max(80),
    businessType: z.enum(["broker", "agency", "builder"], {
      errorMap: () => ({ message: "Choose Broker, Agency or Builder" }),
    }),
  }),
});

// Onboarding wizard — answers saved after each step (PATCH /api/org/profile/draft).
const orgProfileDraftSchema = z.object({
  body: z.object({
    ownerName: z.string().trim().max(100).optional(),
    companyName: z.string().trim().max(120).optional(),
    country: z.string().trim().toUpperCase().max(8).optional(),
    city: z.string().trim().max(80).optional(),
    businessType: z.enum(["broker", "agency", "builder", ""]).optional(),
    step: z.number().int().min(0).max(10).optional(),
  }),
});

const onboardingSchema = z.object({
  // Completion flags are server-owned and set from actual connection/data events.
  // The client may only choose whether to hide the compact checklist.
  body: z.object({ dismissed: z.boolean().optional() }),
});

const embeddedSignupPrepareSchema = z.object({
  body: z.object({
    // 'extra' adds a 2nd/3rd number and never touches the main one.
    target: z.enum(["main", "extra"]).optional(),
    label: z.string().trim().max(60).optional(),
    reconnectPhoneNumberId: z.string().trim().regex(/^\d+$/).optional(),
    code: z.string().trim().min(5).max(4096),
    wabaId: z.string().trim().regex(/^\d+$/, "Invalid WABA ID"),
    phoneNumberId: z
      .string()
      .trim()
      .regex(/^\d+$/, "Invalid Phone Number ID")
      .optional(),
    eventType: z
      .enum([
        "FINISH",
        "FINISH_ONLY_WABA",
        "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING",
      ])
      .optional(),
  }),
});

const embeddedSignupCompleteSchema = z.object({
  body: z.object({
    attemptId: z
      .string()
      .regex(/^[a-f\d]{24}$/i, "Invalid or expired connection attempt"),
    phoneNumberId: z.string().trim().regex(/^\d+$/, "Invalid Phone Number ID"),
    // Required for a NEW number; not used for coexistence (existing Business app number).
    pin: z
      .string()
      .regex(/^\d{6}$/, "Registration PIN must be exactly 6 digits")
      .optional(),
  }),
});

const whatsappTestMessageSchema = z.object({
  body: z.object({
    phone: z.string().trim().min(8).max(20),
    text: z.string().trim().max(500).optional(),
  }),
});

const embeddedSignupSchema = z.object({
  body: z.object({
    code: z.string().min(5),
    wabaId: z.string().regex(/^\d+$/, "Invalid WABA ID"),
    phoneNumberId: z.string().regex(/^\d+$/, "Invalid Phone Number ID"),
    pin: z
      .string()
      .regex(/^\d{6}$/, "Registration PIN must be exactly 6 digits"),
  }),
});

const manualConnectSchema = z.object({
  body: z.object({
    // Lenient on input (people paste with spaces / "Bearer " / quotes); the
    // service cleans and validates properly with friendly messages.
    accessToken: z
      .string()
      .trim()
      .min(20, "The access token looks incomplete — paste the full token")
      .max(2000),
    phoneNumberId: z
      .string()
      .trim()
      .transform((v) => v.replace(/\D/g, ""))
      .refine(
        (v) => v.length >= 8,
        "Invalid Phone Number ID (digits only, from WhatsApp Manager → API Setup)",
      ),
    businessAccountId: z
      .string()
      .trim()
      .transform((v) => v.replace(/\D/g, ""))
      .refine(
        (v) => v.length >= 8,
        "Invalid WhatsApp Business Account ID (digits only)",
      ),
  }),
});

const openingTemplateSchema = z.object({
  body: z.object({
    name: z.string().trim().max(512).nullable().optional(),
    language: z.string().trim().max(15).nullable().optional(),
    // How template {{variables}} are filled for every lead.
    variables: z
      .array(
        z.object({
          component: z.enum(["header", "body"]),
          key: z.string().trim().min(1).max(60),
          source: z.enum(["name", "phone", "email", "company", "fixed"]),
          value: z.string().trim().max(1024).optional(),
        }),
      )
      .max(20)
      .optional(),
  }),
});

const inviteSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2).max(100),
    email: z.string().email(),
    phone: z.string().trim().max(20).optional(),
    orgRole: orgRoles.default("agent"),
    brnNumber: z.string().trim().max(30).optional(), // AE only
    permissions: permissionsSchema.optional(),
    password: z
      .string()
      .min(8)
      .regex(/[A-Z]/, "Password must contain an uppercase letter")
      .regex(/[0-9]/, "Password must contain a number")
      .optional(),
  }),
});

const strongPassword = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128)
  .regex(/[A-Z]/, "Password needs one capital letter (A-Z)")
  .regex(/[0-9]/, "Password needs one number (0-9)");

const bulkInviteSchema = z.object({
  body: z.object({
    members: z
      .array(
        z.object({
          name: z.string().trim().min(2, "Enter a name").max(100),
          email: z.string().trim().email("Invalid email"),
          phone: z.string().trim().max(20).optional().or(z.literal("")),
          orgRole: orgRoles.default("agent"),
          permissions: permissionsSchema.optional(),
          password: strongPassword
            .optional()
            .or(z.literal("").transform(() => undefined)),
        }),
      )
      .min(1, "Add at least one teammate")
      .max(50, "Add up to 50 teammates at a time"),
  }),
});

const setMemberPasswordSchema = z.object({
  params: z.object({ id: z.string().regex(/^[a-f\d]{24}$/i) }),
  body: z.object({ password: strongPassword }),
});

const updateMemberSchema = z.object({
  params: z.object({ id: z.string().regex(/^[a-f\d]{24}$/i) }),
  body: z.object({
    name: z.string().trim().min(2).max(100).optional(),
    orgRole: orgRoles.optional(),
    brnNumber: z.string().trim().max(30).optional(), // AE only
    permissions: permissionsSchema.optional(),
    isActive: z.boolean().optional(),
  }),
});

const memberIdSchema = z.object({
  params: z.object({ id: z.string().regex(/^[a-f\d]{24}$/i) }),
});

const couponCodeField = z.string().trim().min(1).max(40);

const checkoutSchema = z.object({
  body: z.object({
    plan: planCode,
    cycle: cycle.default("monthly"),
    coupon: couponCodeField.optional(),
  }),
});

const quoteSchema = z.object({
  query: z.object({
    plan: planCode,
    cycle: cycle.default("monthly"),
    coupon: couponCodeField.optional(),
  }),
});

// GET (query) or POST (body) /api/billing/coupon/validate — the controller reads whichever carries the data.
const couponValidateSchema = z.object({
  body: z.object({
    code: couponCodeField,
    plan: planCode,
    cycle: cycle.default("monthly"),
  }),
});
const couponValidateQuerySchema = z.object({
  query: z.object({
    code: couponCodeField,
    plan: planCode,
    cycle: cycle.default("monthly"),
  }),
});

const checkoutAbandonSchema = z.object({
  body: z.object({
    orderId: z.string().max(60).optional(),
    subscriptionId: z.string().max(60).optional(),
  }),
});

/* ---- Platform (admin panel): coupons + plan offers ---- */
const isoDate = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  z.coerce.date().nullable(),
);
const couponBody = z.object({
  code: z
    .string()
    .trim()
    .min(3)
    .max(40)
    .regex(/^[A-Za-z0-9_-]+$/, "Use letters, numbers, - or _ only"),
  description: z.string().max(200).optional(),
  type: z.enum(["percent", "flat"]),
  value: z.number().positive(),
  currency: z.enum(["INR", "AED", "USD"]).nullable().optional(),
  validFrom: isoDate.optional(),
  validUntil: isoDate.optional(),
  maxRedemptions: z.number().int().min(1).nullable().optional(),
  perOrgLimit: z.number().int().min(1).max(100).optional(),
  applicablePlans: z.array(z.enum(["starter", "growth", "builder"])).optional(),
  applicableCycles: z.array(z.enum(["monthly", "annual"])).optional(),
  active: z.boolean().optional(),
  appliesTo: z.enum(["first", "all"]).optional(),
});
const couponRules = (b, ctx) => {
  if (b.type === "percent" && b.value !== undefined && b.value > 100)
    ctx.addIssue({
      code: "custom",
      path: ["value"],
      message: "A percent coupon can be at most 100",
    });
  if (b.type === "flat" && !b.currency)
    ctx.addIssue({
      code: "custom",
      path: ["currency"],
      message: "A flat coupon needs a currency",
    });
  if (b.validFrom && b.validUntil && b.validFrom > b.validUntil)
    ctx.addIssue({
      code: "custom",
      path: ["validUntil"],
      message: "validUntil must be after validFrom",
    });
};
const couponCreateSchema = z.object({
  body: couponBody.superRefine(couponRules),
});
const couponUpdateSchema = z.object({
  params: z.object({ id: z.string().regex(/^[a-f\d]{24}$/i) }),
  body: couponBody
    .omit({ code: true })
    .partial()
    .superRefine((b, ctx) => {
      if (b.type === "percent" && b.value !== undefined && b.value > 100)
        ctx.addIssue({
          code: "custom",
          path: ["value"],
          message: "A percent coupon can be at most 100",
        });
      if (b.validFrom && b.validUntil && b.validFrom > b.validUntil)
        ctx.addIssue({
          code: "custom",
          path: ["validUntil"],
          message: "validUntil must be after validFrom",
        });
    }),
});
const planOfferSetSchema = z.object({
  body: z.object({
    plan: z.enum(["starter", "growth", "builder"]),
    cycle: cycle,
    currency: z.enum(["INR", "AED", "USD"]).default("INR"),
    offerPrice: z.number().positive(),
    label: z.string().max(60).optional(),
    validFrom: isoDate.optional(),
    validUntil: isoDate.optional(),
    active: z.boolean().optional(),
  }),
});

const verifySchema = z.object({
  body: z.object({
    razorpay_payment_id: z.string().min(5),
    razorpay_subscription_id: z.string().min(5),
    razorpay_signature: z.string().min(10),
  }),
});

const limitValue = z.union([z.number().int().min(0), z.null()]).optional();

const platformUpdateSchema = z.object({
  params: z.object({ id: z.string().regex(/^[a-f\d]{24}$/i) }),
  body: z.object({
    plan: z
      .enum(["trial", "starter", "growth", "builder", "enterprise"])
      .optional(),
    billingCycle: cycle.optional(),
    status: z
      .enum(["trialing", "active", "past_due", "suspended", "cancelled"])
      .optional(),
    suspendedReason: z.string().max(300).optional(),
    extendTrialDays: z.number().int().min(1).max(365).optional(),
    currentPeriodEnd: z.string().optional(),
    limitOverrides: z
      .object({
        users: limitValue,
        contacts: limitValue,
        aiConversations: limitValue,
        whatsappNumbers: limitValue,
        campaignsPerMonth: limitValue,
        bulkMessages: limitValue,
        aiRepliesPerContact: limitValue,
        voiceMinutesIncluded: limitValue,
      })
      .nullable()
      .optional(),
    priceOverride: z.number().int().min(0).nullable().optional(),
    // Billing country (sets the currency). Customers can't change it after
    // onboarding; only the platform admin can.
    country: countryCode.optional(),
    callingApproval: z.boolean().optional(),
    featureOverrides: z
      .record(z.string().max(40), z.boolean().nullable())
      .nullable()
      .optional(),
    notes: z.string().max(5000).optional(),
    addons: z
      .object({
        extraUsers: z.number().int().min(0).max(1000).optional(),
        extraNumbers: z.number().int().min(0).max(50).optional(),
        aiPacks: z.number().int().min(0).max(1000).optional(),
      })
      .optional(),
    branding: z
      .object({
        productName: z.string().max(60).optional(),
        logoUrl: z.string().max(500).optional(),
        primaryColor: z
          .string()
          .regex(/^(#[0-9a-fA-F]{6})?$/)
          .optional(),
        customDomain: z
          .string()
          .max(200)
          .regex(
            /^([a-z0-9-]+\.)+[a-z]{2,}$|^$/i,
            "Domain jaise crm.company.com",
          )
          .optional(),
      })
      .optional(),
  }),
});

const adminCreateSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2).max(100),
    email: z.string().email(),
    password: z
      .string()
      .min(10, "Admin password must be at least 10 characters")
      .regex(/[A-Z]/)
      .regex(/[0-9]/),
  }),
});

const adminUpdateSchema = z.object({
  params: z.object({ id: z.string().regex(/^[a-f\d]{24}$/i) }),
  body: z.object({
    name: z.string().trim().min(2).max(100).optional(),
    isActive: z.boolean().optional(),
  }),
});

const requestUpdateSchema = z.object({
  params: z.object({ id: z.string().regex(/^[a-f\d]{24}$/i) }),
  body: z.object({
    status: z.enum(["open", "done", "rejected"]).optional(),
    adminNote: z.string().max(1000).optional(),
  }),
});

const customerRequestSchema = z.object({
  body: z.object({
    type: z.enum([
      "addon",
      "enterprise",
      "white_label",
      "voice",
      "support",
      "other",
    ]),
    addon: z
      .enum([
        "extraUser",
        "extraNumber",
        "extraAiConversations",
        "voiceMinute",
        "leadRevival",
      ])
      .optional(),
    quantity: z.number().int().min(1).max(1000).optional(),
    message: z.string().max(2000).optional(),
  }),
});

const offlinePaymentSchema = z.object({
  params: z.object({ id: z.string().regex(/^[a-f\d]{24}$/i) }),
  body: z.object({
    plan: z.enum(["starter", "growth", "builder", "enterprise"]).optional(),
    cycle: cycle.default("monthly"),
    amount: z.number().min(0),
    note: z.string().max(300).optional(),
    includesSetup: z.boolean().optional(),
  }),
});

const platformUserUpdateSchema = z.object({
  params: z.object({ id: z.string().regex(/^[a-f\d]{24}$/i) }),
  body: z.object({
    isActive: z.boolean().optional(),
    name: z.string().trim().min(2).max(100).optional(),
    phone: z.string().trim().max(20).optional(),
  }),
});

const platformUserPasswordSchema = z.object({
  params: z.object({ id: z.string().regex(/^[a-f\d]{24}$/i) }),
  body: z.object({ password: strongPassword }),
});

const ticketReplySchema = z.object({
  params: z.object({ id: z.string().regex(/^[a-f\d]{24}$/i) }),
  body: z.object({
    message: z.string().trim().min(1).max(5000),
    internal: z.boolean().optional(),
    status: z
      .enum(["open", "in_progress", "waiting_customer", "resolved", "closed"])
      .optional(),
  }),
});

const ticketUpdateSchema = z.object({
  params: z.object({ id: z.string().regex(/^[a-f\d]{24}$/i) }),
  body: z.object({
    status: z
      .enum(["open", "in_progress", "waiting_customer", "resolved", "closed"])
      .optional(),
    priority: z.enum(["low", "normal", "high", "urgent"]).optional(),
    assignedTo: z
      .string()
      .regex(/^[a-f\d]{24}$/i)
      .nullable()
      .optional(),
  }),
});

const orgListSchema = z.object({
  query: z.object({
    status: z
      .enum(["trialing", "active", "past_due", "suspended", "cancelled"])
      .optional(),
    plan: z.string().max(30).optional(),
    search: z.string().max(100).optional(),
  }),
});

module.exports = {
  ticketReplySchema,
  ticketUpdateSchema,
  platformUserUpdateSchema,
  platformUserPasswordSchema,
  adminCreateSchema,
  adminUpdateSchema,
  requestUpdateSchema,
  customerRequestSchema,
  updateOrgSchema,
  orgProfileSchema,
  orgProfileDraftSchema,
  onboardingSchema,
  embeddedSignupSchema,
  embeddedSignupPrepareSchema,
  embeddedSignupCompleteSchema,
  whatsappTestMessageSchema,
  manualConnectSchema,
  openingTemplateSchema,
  inviteSchema,
  bulkInviteSchema,
  setMemberPasswordSchema,
  updateMemberSchema,
  memberIdSchema,
  checkoutSchema,
  quoteSchema,
  couponValidateSchema,
  couponValidateQuerySchema,
  checkoutAbandonSchema,
  couponCreateSchema,
  couponUpdateSchema,
  planOfferSetSchema,
  verifySchema,
  platformUpdateSchema,
  offlinePaymentSchema,
  orgListSchema,
};
