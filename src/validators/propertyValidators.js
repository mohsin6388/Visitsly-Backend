const { z } = require("zod");

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid id");

// AE (Dubai) optional helpers. Date string: YYYY-MM-DD (ya khaali).
const aeDate = z
  .string()
  .max(40)
  .refine(
    (v) => v === "" || !Number.isNaN(Date.parse(v)),
    "Date must be like YYYY-MM-DD",
  );
const aePortalRefs = z
  .array(
    z.object({
      portal: z.string().min(1).max(40),
      ref: z.string().min(1).max(100),
    }),
  )
  .max(20);

// ---- Towers / floor-rise / view-PLC helpers ----
const nonNegNullable = z.number().nonnegative().nullable().optional();
const floorInt = z.number().int().nonnegative().nullable().optional();

const positiveArea = z
  .number()
  .positive("Area must be greater than 0")
  .nullable()
  .optional();
const unitCount = z
  .number()
  .int("Must be a whole number")
  .nonnegative()
  .default(0);

const unitMixSchema = z
  .object({
    _id: objectId.optional(),
    bhk: z.string().trim().min(1, "BHK is required").max(40),
    typeLabel: z.string().max(60).optional(),
    superArea: positiveArea,
    builtUpArea: positiveArea,
    carpetArea: positiveArea,
    balconyArea: positiveArea,
    totalUnits: unitCount,
    availableUnits: unitCount,
    ratePerSqft: nonNegNullable,
  })
  .superRefine((u, ctx) => {
    if (u.availableUnits > u.totalUnits) {
      ctx.addIssue({
        code: "custom",
        path: ["availableUnits"],
        message: "Available flats cannot be more than total flats",
      });
    }
  });

// =====================================================================
// BUILDER STRUCTURED DATA  (Project -> Phases -> Towers -> Configurations -> Units)
// Every field is optional. A Builder project is NOT rejected just because
// a brochure / form does not contain every detail.
// "" from a form input is treated as "not filled" (null).
// =====================================================================
// "" -> null (not filled); numeric text like "1100" -> 1100 (form inputs send strings)
const blankToNull = (v) => {
  if (v === "" || v === undefined) return null;
  if (typeof v === "string") {
    const t = v.trim().replace(/,/g, "");
    if (t === "") return null;
    if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t);
  }
  return v;
};
const optText = (max) => z.string().trim().max(max).optional();
const optUrl = z
  .string()
  .trim()
  .url("Must be a valid URL")
  .max(1000)
  .optional()
  .or(z.literal(""))
  .nullable();

const optMoney = z.preprocess(
  blankToNull,
  z.number().nonnegative("Must be 0 or more").nullable().optional(),
);
const optArea = z.preprocess(
  blankToNull,
  z.number().positive("Area must be greater than 0").nullable().optional(),
);
const optCount = z.preprocess(
  blankToNull,
  z
    .number()
    .int("Must be a whole number")
    .nonnegative("Cannot be negative")
    .max(500)
    .nullable()
    .optional(),
);
const optPercent = z.preprocess(
  blankToNull,
  z
    .number()
    .min(0)
    .max(100, "Percent must be between 0 and 100")
    .nullable()
    .optional(),
);
// BHK: 0 = studio, 2.5 style half-steps allowed (some brochures use them)
const optBhk = z.preprocess(
  blankToNull,
  z
    .number()
    .min(0)
    .max(20)
    .refine(
      (n) => Number.isInteger(n * 2),
      "BHK must be a whole or half number",
    )
    .nullable()
    .optional(),
);
const optDate = aeDate.nullable().optional();
const areaUnit = z.enum(["sqft", "sqm", "sqyd", "acre", "hectare", "other"]);
const idOpt = objectId.optional(); // keeps ids stable when the UI sends records back on edit

const sourceInfoSchema = z.object({
  pages: z.array(z.number().int().min(1).max(2000)).max(50).optional(),
  evidence: z.string().max(600).optional(),
  confidence: z.number().min(0).max(1).nullable().optional(),
  needsReview: z.boolean().optional(),
});

const roomSchema = z.object({
  type: z.string().trim().min(1, "Room name is required").max(80),
  count: z
    .number()
    .int("Must be a whole number")
    .min(0)
    .max(50)
    .optional()
    .default(1),
  note: optText(200),
});

const chargeLineSchema = z.object({
  label: z.string().trim().min(1, "Charge name is required").max(100),
  amount: optMoney,
  basis: z.enum(["fixed", "perSqft", "percent"]).optional(),
  note: optText(200),
});

const configAreasSchema = z.object({
  superBuiltUpArea: optArea,
  builtUpArea: optArea,
  carpetArea: optArea,
  balconyArea: optArea,
  otherAreas: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(80),
        value: optArea,
      }),
    )
    .max(20)
    .optional(),
  unit: areaUnit.optional(),
});

const configPricingSchema = z
  .object({
    startingPrice: optMoney,
    maxPrice: optMoney,
    baseRatePerSqft: optMoney,
    plc: optMoney,
    floorRise: optMoney,
    otherCharges: z.array(chargeLineSchema).max(30).optional(),
    notes: optText(1000),
  })
  .superRefine((p, ctx) => {
    if (
      typeof p.startingPrice === "number" &&
      typeof p.maxPrice === "number" &&
      p.startingPrice > p.maxPrice
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["startingPrice"],
        message: "Starting price cannot be greater than maximum price",
      });
    }
  });

const configurationSchema = z.object({
  _id: idOpt,
  name: z
    .string()
    .trim()
    .min(1, "Configuration name is required (e.g. Type A)")
    .max(100),
  label: optText(200),
  apartmentType: optText(60),
  bhk: optBhk,
  bedroomCount: optCount,
  toiletCount: optCount,
  attachedToilets: optCount,
  commonToilets: optCount,
  balconyCount: optCount,
  rooms: z.array(roomSchema).max(40).optional(),
  areas: configAreasSchema.optional(),
  pricing: configPricingSchema.optional(),
  floorPlanUrls: z
    .array(z.string().trim().url("Floor plan must be a valid URL"))
    .max(10)
    .optional(),
  towerNames: z.array(z.string().trim().min(1).max(100)).max(100).optional(),
  phaseNames: z.array(z.string().trim().min(1).max(100)).max(30).optional(),
  notes: optText(1000),
  source: sourceInfoSchema.optional(),
});

const phaseSchema = z.object({
  _id: idOpt,
  name: z.string().trim().min(1, "Phase name is required").max(100),
  reraNumber: optText(100), // exactly as printed
  reraAuthority: optText(150),
  reraWebsite: optUrl,
  registrationDate: optDate,
  proposedCompletionDate: optDate,
  status: optText(60),
  towerNames: z.array(z.string().trim().min(1).max(100)).max(100).optional(),
  notes: optText(1000),
  source: sourceInfoSchema.optional(),
});

const legalDocumentSchema = z.object({
  _id: idOpt,
  category: z.enum(["legal", "approval", "permit", "other"]).optional(),
  name: z.string().trim().min(1, "Document name is required").max(150),
  number: optText(100),
  issuedBy: optText(150),
  issuedDate: optDate,
  expiryDate: optDate,
  phaseName: optText(100),
  url: optUrl,
});

const specificationSchema = z.object({
  category: z
    .string()
    .trim()
    .min(1, "Specification category is required")
    .max(80),
  label: optText(120),
  value: optText(500),
  source: sourceInfoSchema.optional(),
});

const paymentPlanSchema = z.object({
  name: optText(100),
  milestones: z
    .array(
      z.object({
        label: optText(120),
        percent: optPercent,
        note: optText(200),
      }),
    )
    .max(30)
    .optional(),
  notes: optText(1000),
});

const projectChargesSchema = z
  .object({
    basePrice: optMoney,
    priceMin: optMoney,
    priceMax: optMoney,
    ratePerSqft: optMoney,
    plc: optMoney,
    clubCharges: optMoney,
    parkingCharges: optMoney,
    maintenanceCharges: optMoney,
    maintenanceBasis: z
      .enum(["fixed", "perSqft", "perMonth", "perYear"])
      .optional(),
    gstPercent: optPercent,
    registrationCharges: optMoney,
    otherCharges: z.array(chargeLineSchema).max(30).optional(),
    paymentPlans: z.array(paymentPlanSchema).max(10).optional(),
    notes: optText(1500),
  })
  .superRefine((c, ctx) => {
    if (
      typeof c.priceMin === "number" &&
      typeof c.priceMax === "number" &&
      c.priceMin > c.priceMax
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["priceMin"],
        message: "Minimum price cannot be greater than maximum price",
      });
    }
  });

const unitSchema = z.object({
  _id: idOpt,
  unitNumber: z.string().trim().min(1, "Unit number is required").max(40),
  towerName: optText(100),
  floorNumber: z.preprocess(
    blankToNull,
    z.number().int().min(-5).max(300).nullable().optional(),
  ),
  configurationName: optText(100),
  area: optArea,
  carpetArea: optArea,
  balconyArea: optArea,
  facing: optText(60),
  status: z.enum(["available", "booked", "sold"]).optional(),
  price: optMoney,
  parking: optText(100),
  notes: optText(500),
});

const nearbyListSchema = z.object({
  metro: z.array(z.string().trim().min(1).max(150)).max(30).optional(),
  schools: z.array(z.string().trim().min(1).max(150)).max(30).optional(),
  hospitals: z.array(z.string().trim().min(1).max(150)).max(30).optional(),
  shopping: z.array(z.string().trim().min(1).max(150)).max(30).optional(),
  roads: z.array(z.string().trim().min(1).max(150)).max(30).optional(),
  airports: z.array(z.string().trim().min(1).max(150)).max(30).optional(),
});

const landAreaSchema = z.object({
  value: optArea,
  unit: areaUnit.optional(),
});

const towerSchema = z
  .object({
    _id: objectId.optional(), // keeps tower ids stable when the UI sends towers back on edit
    name: z.string().max(100).optional(),
    totalFloors: floorInt,
    unitTypes: z.array(z.string().max(40)).max(20).optional(),
    superBuiltUpMin: nonNegNullable,
    superBuiltUpMax: nonNegNullable,
    carpetMin: nonNegNullable,
    carpetMax: nonNegNullable,
    ratePerSqft: nonNegNullable,
    unitMix: z.array(unitMixSchema).max(50).optional(),
    // ---- NEW optional builder fields ----
    number: optText(40),
    status: optText(60),
    phaseName: optText(100),
    configurationNames: z
      .array(z.string().trim().min(1).max(100))
      .max(100)
      .optional(),
    amenities: z.array(z.string().trim().min(1).max(80)).max(60).optional(),
    specifications: z.array(specificationSchema).max(100).optional(),
    source: sourceInfoSchema.optional(),
  })
  .superRefine((t, ctx) => {
    const bad = (lo, hi) =>
      typeof lo === "number" && typeof hi === "number" && lo > hi;
    if (bad(t.superBuiltUpMin, t.superBuiltUpMax)) {
      ctx.addIssue({
        code: "custom",
        path: ["superBuiltUpMin"],
        message: "Super built-up min cannot be greater than max",
      });
    }
    if (bad(t.carpetMin, t.carpetMax)) {
      ctx.addIssue({
        code: "custom",
        path: ["carpetMin"],
        message: "Carpet min cannot be greater than max",
      });
    }
  });

const surchargeType = z.enum(["percent", "perSqft"]);
const percentGuard = (v, ctx) => {
  if (v.type === "percent" && typeof v.value === "number" && v.value > 100) {
    ctx.addIssue({
      code: "custom",
      path: ["value"],
      message: "Percent must be between 0 and 100",
    });
  }
};

const floorRiseSchema = z
  .object({
    enabled: z.boolean().optional(),
    type: surchargeType.optional(),
    value: nonNegNullable,
    fromFloor: floorInt,
  })
  .superRefine(percentGuard);

const viewPlcSchema = z
  .object({
    enabled: z.boolean().optional(),
    type: surchargeType.optional(),
    value: nonNegNullable,
    facings: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  })
  .superRefine(percentGuard);

// Keys only a Builder can send. The controller removes these for Broker / Agency
// organisations, exactly like it already does for the AE-only fields.
const BUILDER_ONLY_KEYS = [
  "builderDataVersion",
  "projectType",
  "state",
  "country",
  "pinCode",
  "website",
  "projectStatus",
  "launchDate",
  "possessionDate",
  "totalLandArea",
  "totalTowers",
  "totalFloors",
  "totalUnits",
  "nearby",
  "masterPlanUrl",
  "configurations",
  "reraAuthority",
  "reraWebsite",
  "phases",
  "legalDocuments",
  "specifications",
  "charges",
  "units",
];

const key = (s) =>
  String(s || "")
    .trim()
    .toLowerCase();
const hasBuilderData = (b) =>
  [
    "configurations",
    "phases",
    "units",
    "legalDocuments",
    "specifications",
    "charges",
  ].some((k) => b[k] !== undefined);

/**
 * Cross-record checks for the builder structure (names must match, no
 * duplicates). Runs only when builder data is in the body, and only checks a
 * link when BOTH sides are sent (so a PATCH that sends only `configurations`
 * does not fail because `towers` was not re-sent).
 */
function builderCrossCheck(b, ctx) {
  if (!b || !hasBuilderData(b)) return;
  const add = (path, message) =>
    ctx.addIssue({ code: "custom", path, message });

  const configNames = new Set();
  (b.configurations || []).forEach((c, i) => {
    const k = key(c.name);
    if (configNames.has(k)) {
      add(
        ["configurations", i, "name"],
        `Configuration "${c.name}" is added twice. Use a different name (e.g. Type A / Type B).`,
      );
    }
    configNames.add(k);
  });

  const phaseNames = new Set();
  (b.phases || []).forEach((p, i) => {
    const k = key(p.name);
    if (phaseNames.has(k))
      add(["phases", i, "name"], `Phase "${p.name}" is added twice.`);
    phaseNames.add(k);
  });

  const towerNames = new Set(
    (b.towers || []).map((t) => key(t.name)).filter(Boolean),
  );
  const towersSent = Array.isArray(b.towers);
  const phasesSent = Array.isArray(b.phases);
  const configsSent = Array.isArray(b.configurations);

  (b.configurations || []).forEach((c, i) => {
    if (towersSent) {
      (c.towerNames || []).forEach((n, j) => {
        if (!towerNames.has(key(n)))
          add(
            ["configurations", i, "towerNames", j],
            `Tower "${n}" does not exist in this project.`,
          );
      });
    }
    if (phasesSent) {
      (c.phaseNames || []).forEach((n, j) => {
        if (!phaseNames.has(key(n)))
          add(
            ["configurations", i, "phaseNames", j],
            `Phase "${n}" does not exist in this project.`,
          );
      });
    }
  });

  (b.phases || []).forEach((p, i) => {
    if (towersSent) {
      (p.towerNames || []).forEach((n, j) => {
        if (!towerNames.has(key(n)))
          add(
            ["phases", i, "towerNames", j],
            `Tower "${n}" does not exist in this project.`,
          );
      });
    }
  });

  if (phasesSent) {
    (b.towers || []).forEach((t, i) => {
      if (t.phaseName && !phaseNames.has(key(t.phaseName))) {
        add(
          ["towers", i, "phaseName"],
          `Phase "${t.phaseName}" does not exist in this project.`,
        );
      }
    });
  }
  if (configsSent) {
    (b.towers || []).forEach((t, i) => {
      (t.configurationNames || []).forEach((n, j) => {
        if (!configNames.has(key(n)))
          add(
            ["towers", i, "configurationNames", j],
            `Configuration "${n}" does not exist in this project.`,
          );
      });
    });
  }

  const seenUnits = new Set();
  (b.units || []).forEach((u, i) => {
    const uk = `${key(u.towerName)}|${key(u.unitNumber)}`;
    if (seenUnits.has(uk))
      add(
        ["units", i, "unitNumber"],
        `Unit ${u.unitNumber} is added twice${u.towerName ? ` in ${u.towerName}` : ""}.`,
      );
    seenUnits.add(uk);
    if (u.towerName && towersSent && !towerNames.has(key(u.towerName))) {
      add(
        ["units", i, "towerName"],
        `Tower "${u.towerName}" does not exist in this project.`,
      );
    }
    if (
      u.configurationName &&
      configsSent &&
      !configNames.has(key(u.configurationName))
    ) {
      add(
        ["units", i, "configurationName"],
        `Configuration "${u.configurationName}" does not exist in this project.`,
      );
    }
  });
}

// Base shape (no refinements) so .partial() still works for update.
const propertyBodyShape = z.object({
  projectName: z.string().min(1, "Project name is required").max(150),
  builderName: z.string().max(150).optional(),
  propertyType: z.string().max(60).optional(),
  bhk: z.string().max(100).optional(),
  location: z.string().max(150).optional(),
  city: z.string().max(100).optional(),
  budgetMin: z.number().nonnegative().nullable().optional(),
  budgetMax: z.number().nonnegative().nullable().optional(),
  sizeSqft: z.number().nonnegative().nullable().optional(),
  amenities: z.array(z.string().max(60)).optional(),
  parking: z.boolean().optional(),
  reraNumber: z.string().max(60).optional(),
  nearbyMetro: z.string().max(150).optional(),
  nearbySchool: z.string().max(150).optional(),
  nearbyHospital: z.string().max(150).optional(),
  mapsLink: z.string().url("Must be a valid URL").optional().or(z.literal("")),
  description: z.string().max(4000).optional(),
  images: z.array(z.string().url("Each image must be a valid URL")).optional(),
  isActive: z.boolean().optional(),
  // Team member this property's enquiries go to (null = nobody / use normal routing).
  assignedTo: z
    .string()
    .regex(/^[0-9a-fA-F]{24}$/, "Invalid id")
    .nullable()
    .optional(),
  availability: z.enum(["available", "booked", "sold"]).optional(),
  floor: z.string().max(40).optional(),
  possession: z.string().max(60).optional(),
  // AE (Dubai) optional fields. IN org ke liye controller inhe hata deta hai.
  permitNumber: z.string().max(60).optional(),
  permitExpiry: aeDate.nullable().optional(),
  permitQrUrl: z
    .string()
    .url("Must be a valid URL")
    .optional()
    .or(z.literal("")),
  developerName: z.string().max(150).optional(),
  handoverDate: aeDate.nullable().optional(),
  escrowAccountNote: z.string().max(500).optional(),
  isFreehold: z.boolean().nullable().optional(),
  serviceChargePerSqft: z.number().nonnegative().nullable().optional(),
  currency: z.string().trim().length(3).optional(),
  isDemo: z.boolean().nullable().optional(),
  portalRefs: aePortalRefs.optional(),

  // Multi-tower luxury fields (optional)
  towers: z.array(towerSchema).max(100).optional(),
  floorRise: floorRiseSchema.optional(),
  viewPlc: viewPlcSchema.optional(),

  // ---- Builder structured data (all optional; stripped for Broker / Agency) ----
  builderDataVersion: z.number().int().min(1).max(10).optional(),
  projectType: optText(60),
  state: optText(100),
  country: z.string().trim().toUpperCase().max(8).optional(),
  pinCode: optText(12),
  website: optUrl,
  projectStatus: optText(60),
  launchDate: optDate,
  possessionDate: optDate,
  totalLandArea: landAreaSchema.optional(),
  totalTowers: optCount,
  totalFloors: optCount,
  totalUnits: z.preprocess(
    blankToNull,
    z.number().int().nonnegative().max(1000000).nullable().optional(),
  ),
  nearby: nearbyListSchema.optional(),
  masterPlanUrl: optUrl,
  configurations: z.array(configurationSchema).max(100).optional(),
  reraAuthority: optText(150),
  reraWebsite: optUrl,
  phases: z.array(phaseSchema).max(30).optional(),
  legalDocuments: z.array(legalDocumentSchema).max(100).optional(),
  specifications: z.array(specificationSchema).max(300).optional(),
  charges: projectChargesSchema.optional(),
  units: z.array(unitSchema).max(3000).optional(),
});

// Only checks when BOTH are numbers, so null / missing stays valid as before.
const budgetOrder = (b, ctx) => {
  if (
    typeof b.budgetMin === "number" &&
    typeof b.budgetMax === "number" &&
    b.budgetMin > b.budgetMax
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["budgetMin"],
      message: "Minimum budget cannot be greater than maximum budget",
    });
  }
};

const bodyChecks = (b, ctx) => {
  budgetOrder(b, ctx);
  builderCrossCheck(b, ctx);
};

const createPropertySchema = z.object({
  body: propertyBodyShape.superRefine(bodyChecks),
});

const updatePropertySchema = z.object({
  params: z.object({ id: objectId }),
  body: propertyBodyShape.partial().superRefine(bodyChecks),
});

const listPropertiesQuerySchema = z.object({
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().optional(),
    city: z.string().optional(),
    propertyType: z.string().optional(),
    bhk: z.string().optional(),
    minBudget: z.coerce.number().nonnegative().optional(),
    maxBudget: z.coerce.number().nonnegative().optional(),
    isActive: z.coerce.boolean().optional(),
    availability: z.enum(["available", "booked", "sold"]).optional(),
    sortBy: z
      .enum(["createdAt", "updatedAt", "projectName", "budgetMin"])
      .default("createdAt"),
    sortOrder: z.enum(["asc", "desc"]).default("desc"),
  }),
});

const idParamSchema = z.object({
  params: z.object({ id: objectId }),
});

const bulkDeleteSchema = z.object({
  body: z.object({
    ids: z.array(objectId).min(1, "At least one id is required"),
  }),
});

const importConfirmSchema = z.object({
  body: z.object({
    rows: z
      .array(
        z.object({
          projectName: z.string().min(1),
          builderName: z.string().optional().default(""),
          propertyType: z.string().optional().default(""),
          bhk: z.string().optional().default(""),
          location: z.string().optional().default(""),
          city: z.string().optional().default(""),
          budgetMin: z.number().nullable().optional(),
          budgetMax: z.number().nullable().optional(),
          sizeSqft: z.number().nullable().optional(),
          amenities: z.array(z.string()).optional().default([]),
          parking: z.boolean().optional().default(false),
          reraNumber: z.string().optional().default(""),
          nearbyMetro: z.string().optional().default(""),
          nearbySchool: z.string().optional().default(""),
          nearbyHospital: z.string().optional().default(""),
          mapsLink: z.string().optional().default(""),
          description: z.string().optional().default(""),
          images: z.array(z.string()).optional().default([]),
          availability: z
            .enum(["available", "booked", "sold"])
            .optional()
            .default("available"),
          floor: z.string().optional().default(""),
          possession: z.string().optional().default(""),

          // AE (Dubai) optional fields (koi default nahi, taaki IN rows same rahein)
          permitNumber: z.string().optional(),
          permitExpiry: aeDate.nullable().optional(),
          permitQrUrl: z.string().optional(),
          developerName: z.string().optional(),
          handoverDate: aeDate.nullable().optional(),
          escrowAccountNote: z.string().optional(),
          isFreehold: z.boolean().nullable().optional(),
          serviceChargePerSqft: z.number().nullable().optional(),
          currency: z.string().optional(),
          isDemo: z.boolean().nullable().optional(),
          portalRefs: aePortalRefs.optional(),
        }),
      )
      .min(1, "No rows to import"),
  }),
});

const unitAvailabilitySchema = z.object({
  params: z.object({ id: objectId, towerId: objectId, mixId: objectId }),
  body: z
    .object({
      availableUnits: z.number().int().nonnegative().optional(),
      delta: z.number().int().optional(),
    })
    .refine(
      (b) => (b.availableUnits === undefined) !== (b.delta === undefined),
      "Send either availableUnits or delta",
    ),
});

module.exports = {
  createPropertySchema,
  updatePropertySchema,
  listPropertiesQuerySchema,
  idParamSchema,
  bulkDeleteSchema,
  importConfirmSchema,
  unitAvailabilitySchema,
  // Reused by brochureValidation.js so manual entry and AI confirm share one structure
  BUILDER_ONLY_KEYS,
  builderCrossCheck,
  builderSchemas: {
    configurationSchema,
    phaseSchema,
    towerSchema,
    legalDocumentSchema,
    specificationSchema,
    projectChargesSchema,
    unitSchema,
    nearbyListSchema,
    landAreaSchema,
    sourceInfoSchema,
  },
};
