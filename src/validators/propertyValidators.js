// const { z } = require("zod");

// const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid id");

// // AE (Dubai) optional helpers. Date string: YYYY-MM-DD (ya khaali).
// const aeDate = z
//   .string()
//   .max(40)
//   .refine(
//     (v) => v === "" || !Number.isNaN(Date.parse(v)),
//     "Date must be like YYYY-MM-DD",
//   );
// const aePortalRefs = z
//   .array(
//     z.object({
//       portal: z.string().min(1).max(40),
//       ref: z.string().min(1).max(100),
//     }),
//   )
//   .max(20);

// const createPropertySchema = z.object({
//   body: z.object({
//     projectName: z.string().min(1, "Project name is required").max(150),
//     builderName: z.string().max(150).optional(),
//     propertyType: z.string().max(60).optional(),
//     bhk: z.string().max(30).optional(),
//     location: z.string().max(150).optional(),
//     city: z.string().max(100).optional(),
//     budgetMin: z.number().nonnegative().nullable().optional(),
//     budgetMax: z.number().nonnegative().nullable().optional(),
//     sizeSqft: z.number().nonnegative().nullable().optional(),
//     amenities: z.array(z.string().max(60)).optional(),
//     parking: z.boolean().optional(),
//     reraNumber: z.string().max(60).optional(),
//     nearbyMetro: z.string().max(150).optional(),
//     nearbySchool: z.string().max(150).optional(),
//     nearbyHospital: z.string().max(150).optional(),
//     mapsLink: z
//       .string()
//       .url("Must be a valid URL")
//       .optional()
//       .or(z.literal("")),
//     description: z.string().max(4000).optional(),
//     images: z
//       .array(z.string().url("Each image must be a valid URL"))
//       .optional(),
//     isActive: z.boolean().optional(),
//     availability: z.enum(["available", "booked", "sold"]).optional(),
//     floor: z.string().max(40).optional(),
//     possession: z.string().max(60).optional(),
//     // AE (Dubai) optional fields. IN org ke liye controller inhe hata deta hai.
//     permitNumber: z.string().max(60).optional(),
//     permitExpiry: aeDate.nullable().optional(),
//     permitQrUrl: z
//       .string()
//       .url("Must be a valid URL")
//       .optional()
//       .or(z.literal("")),
//     developerName: z.string().max(150).optional(),
//     handoverDate: aeDate.nullable().optional(),
//     escrowAccountNote: z.string().max(500).optional(),
//     isFreehold: z.boolean().nullable().optional(),
//     serviceChargePerSqft: z.number().nonnegative().nullable().optional(),
//     currency: z.string().trim().length(3).optional(),
//     isDemo: z.boolean().nullable().optional(),
//     portalRefs: aePortalRefs.optional(),
//   }),
// });

// const updatePropertySchema = z.object({
//   params: z.object({ id: objectId }),
//   body: createPropertySchema.shape.body.partial(),
// });

// const listPropertiesQuerySchema = z.object({
//   query: z.object({
//     page: z.coerce.number().int().min(1).default(1),
//     limit: z.coerce.number().int().min(1).max(100).default(20),
//     search: z.string().optional(),
//     city: z.string().optional(),
//     propertyType: z.string().optional(),
//     bhk: z.string().optional(),
//     minBudget: z.coerce.number().nonnegative().optional(),
//     maxBudget: z.coerce.number().nonnegative().optional(),
//     isActive: z.coerce.boolean().optional(),
//     availability: z.enum(["available", "booked", "sold"]).optional(),
//     sortBy: z
//       .enum(["createdAt", "updatedAt", "projectName", "budgetMin"])
//       .default("createdAt"),
//     sortOrder: z.enum(["asc", "desc"]).default("desc"),
//   }),
// });

// const idParamSchema = z.object({
//   params: z.object({ id: objectId }),
// });

// const bulkDeleteSchema = z.object({
//   body: z.object({
//     ids: z.array(objectId).min(1, "At least one id is required"),
//   }),
// });

// const importConfirmSchema = z.object({
//   body: z.object({
//     rows: z
//       .array(
//         z.object({
//           projectName: z.string().min(1),
//           builderName: z.string().optional().default(""),
//           propertyType: z.string().optional().default(""),
//           bhk: z.string().optional().default(""),
//           location: z.string().optional().default(""),
//           city: z.string().optional().default(""),
//           budgetMin: z.number().nullable().optional(),
//           budgetMax: z.number().nullable().optional(),
//           sizeSqft: z.number().nullable().optional(),
//           amenities: z.array(z.string()).optional().default([]),
//           parking: z.boolean().optional().default(false),
//           reraNumber: z.string().optional().default(""),
//           nearbyMetro: z.string().optional().default(""),
//           nearbySchool: z.string().optional().default(""),
//           nearbyHospital: z.string().optional().default(""),
//           mapsLink: z.string().optional().default(""),
//           description: z.string().optional().default(""),
//           images: z.array(z.string()).optional().default([]),
//           availability: z
//             .enum(["available", "booked", "sold"])
//             .optional()
//             .default("available"),
//           floor: z.string().optional().default(""),
//           possession: z.string().optional().default(""),

//           // AE (Dubai) optional fields (koi default nahi, taaki IN rows same rahein)
//           permitNumber: z.string().optional(),
//           permitExpiry: aeDate.nullable().optional(),
//           permitQrUrl: z.string().optional(),
//           developerName: z.string().optional(),
//           handoverDate: aeDate.nullable().optional(),
//           escrowAccountNote: z.string().optional(),
//           isFreehold: z.boolean().nullable().optional(),
//           serviceChargePerSqft: z.number().nullable().optional(),
//           currency: z.string().optional(),
//           isDemo: z.boolean().nullable().optional(),
//           portalRefs: aePortalRefs.optional(),
//         }),
//       )
//       .min(1, "No rows to import"),
//   }),
// });

// module.exports = {
//   createPropertySchema,
//   updatePropertySchema,
//   listPropertiesQuerySchema,
//   idParamSchema,
//   bulkDeleteSchema,
//   importConfirmSchema,
// };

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

// Base shape (no refinements) so .partial() still works for update.
const propertyBodyShape = z.object({
  projectName: z.string().min(1, "Project name is required").max(150),
  builderName: z.string().max(150).optional(),
  propertyType: z.string().max(60).optional(),
  bhk: z.string().max(30).optional(),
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
  towers: z.array(towerSchema).max(30).optional(),
  floorRise: floorRiseSchema.optional(),
  viewPlc: viewPlcSchema.optional(),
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

const createPropertySchema = z.object({
  body: propertyBodyShape.superRefine(budgetOrder),
});

const updatePropertySchema = z.object({
  params: z.object({ id: objectId }),
  body: propertyBodyShape.partial().superRefine(budgetOrder),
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

module.exports = {
  createPropertySchema,
  updatePropertySchema,
  listPropertiesQuerySchema,
  idParamSchema,
  bulkDeleteSchema,
  importConfirmSchema,
};
