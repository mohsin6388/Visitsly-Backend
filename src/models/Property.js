const mongoose = require("mongoose");
const { Schema } = mongoose;

const isInt = {
  validator: Number.isInteger,
  message: "{PATH} must be a whole number",
};

const unitMixSchema = new Schema(
  {
    bhk: { type: String, required: true, trim: true }, // "3 BHK"
    typeLabel: { type: String, trim: true }, // "Type A"
    superArea: { type: Number, min: 0 },
    builtUpArea: { type: Number, min: 0 },
    carpetArea: { type: Number, min: 0 },
    balconyArea: { type: Number, min: 0 },
    totalUnits: { type: Number, default: 0, min: 0, validate: isInt },
    availableUnits: { type: Number, default: 0, min: 0, validate: isInt },
    ratePerSqft: { type: Number, min: 0 }, // tower rate ka override
  },
  { _id: true },
);

// =====================================================================
// BUILDER STRUCTURED DATA  (Project -> Phases -> Towers -> Configurations -> Units)
// Everything below is OPTIONAL. Broker / Agency / old Builder properties
// never get these keys (all arrays use `default: undefined`).
// Manual entry and AI-brochure confirm both save into THIS structure.
// =====================================================================
const AREA_UNITS = ["sqft", "sqm", "sqyd", "acre", "hectare", "other"];
// null / empty is allowed (field not applicable); otherwise it must be a whole number
const isIntOrNull = {
  validator: (v) => v === null || v === undefined || Number.isInteger(v),
  message: "{PATH} must be a whole number",
};
const nonNegInt = { type: Number, min: 0, validate: isIntOrNull };
const money = { type: Number, min: 0 };

const roomSchema = new Schema(
  {
    // free text on purpose: "Study", "Puja Room", "Utility with Toilet", custom ...
    type: { type: String, required: true, trim: true },
    count: { type: Number, default: 1, min: 0, validate: isIntOrNull },
    note: { type: String, trim: true },
  },
  { _id: false },
);

// where an AI-extracted value came from (so the review screen can show it)
const sourceSchema = new Schema(
  {
    pages: [{ type: Number, min: 1 }],
    evidence: { type: String, trim: true, maxlength: 600 },
    confidence: { type: Number, min: 0, max: 1, default: null },
    needsReview: { type: Boolean, default: false },
  },
  { _id: false },
);

const areaSchema = new Schema(
  {
    superBuiltUpArea: { type: Number, min: 0, default: null },
    builtUpArea: { type: Number, min: 0, default: null },
    carpetArea: { type: Number, min: 0, default: null },
    balconyArea: { type: Number, min: 0, default: null },
    otherAreas: {
      type: [
        new Schema(
          {
            label: { type: String, trim: true },
            value: { type: Number, min: 0 },
          },
          { _id: false },
        ),
      ],
      default: undefined,
    },
    unit: { type: String, enum: AREA_UNITS, default: "sqft" },
  },
  { _id: false },
);

const chargeLineSchema = new Schema(
  {
    label: { type: String, trim: true },
    amount: { type: Number, min: 0, default: null },
    basis: {
      type: String,
      enum: ["fixed", "perSqft", "percent"],
      default: "fixed",
    },
    note: { type: String, trim: true },
  },
  { _id: false },
);

// Pricing of ONE configuration (independent of every other configuration)
const configPricingSchema = new Schema(
  {
    startingPrice: { ...money, default: null },
    maxPrice: { ...money, default: null },
    baseRatePerSqft: { ...money, default: null },
    plc: { ...money, default: null }, // preferred-location charge (per sq ft)
    floorRise: { ...money, default: null }, // per sq ft per floor / flat, see notes
    otherCharges: { type: [chargeLineSchema], default: undefined },
    notes: { type: String, trim: true },
  },
  { _id: false },
);

// A project can have many configurations (Type A, Type B ...). One record each.
// Two configurations with the same BHK are NEVER merged automatically.
const configurationSchema = new Schema(
  {
    name: { type: String, required: true, trim: true }, // exact brochure name: "Type A"
    label: { type: String, trim: true }, // "3 BHK + 3 Toilet + 3 Balcony"
    apartmentType: { type: String, trim: true }, // Apartment / Duplex / Penthouse / Villa ...
    bhk: { type: Number, min: 0, default: null }, // 0 = studio
    bedroomCount: { ...nonNegInt, default: null },
    toiletCount: { ...nonNegInt, default: null },
    attachedToilets: { ...nonNegInt, default: null },
    commonToilets: { ...nonNegInt, default: null },
    balconyCount: { ...nonNegInt, default: null },
    // Only rooms that really exist in this configuration (Study, Servant Room,
    // Utility, Puja Room, Family Room, Lounge, Store Room, Foyer, Dress Area ...)
    rooms: { type: [roomSchema], default: undefined },
    areas: { type: areaSchema, default: undefined },
    pricing: { type: configPricingSchema, default: undefined },
    floorPlanUrls: [{ type: String, trim: true }],
    // links by NAME (ids do not exist yet when a new project is created)
    towerNames: { type: [{ type: String, trim: true }], default: undefined },
    phaseNames: { type: [{ type: String, trim: true }], default: undefined },
    notes: { type: String, trim: true },
    source: { type: sourceSchema, default: undefined },
  },
  { _id: true },
);

// Phase = a registration unit. Each phase can have its OWN RERA number.
const phaseSchema = new Schema(
  {
    name: { type: String, required: true, trim: true }, // "Phase 1"
    reraNumber: { type: String, trim: true }, // exactly as printed
    reraAuthority: { type: String, trim: true }, // "HRERA Gurugram"
    reraWebsite: { type: String, trim: true },
    registrationDate: { type: Date, default: null },
    proposedCompletionDate: { type: Date, default: null },
    status: { type: String, trim: true },
    towerNames: { type: [{ type: String, trim: true }], default: undefined },
    notes: { type: String, trim: true },
    source: { type: sourceSchema, default: undefined },
  },
  { _id: true },
);

// Legal / approval / permit documents (project or phase level)
const legalDocumentSchema = new Schema(
  {
    category: {
      type: String,
      enum: ["legal", "approval", "permit", "other"],
      default: "other",
    },
    name: { type: String, required: true, trim: true },
    number: { type: String, trim: true },
    issuedBy: { type: String, trim: true },
    issuedDate: { type: Date, default: null },
    expiryDate: { type: Date, default: null },
    phaseName: { type: String, trim: true },
    url: { type: String, trim: true },
  },
  { _id: true },
);

// Construction specification line: { category: "Flooring", label: "Living", value: "Vitrified tiles" }
const specificationSchema = new Schema(
  {
    category: { type: String, required: true, trim: true }, // Structure / Flooring / Kitchen ... or custom
    label: { type: String, trim: true },
    value: { type: String, trim: true },
    source: { type: sourceSchema, default: undefined },
  },
  { _id: false },
);

const paymentPlanSchema = new Schema(
  {
    name: { type: String, trim: true }, // "Construction linked"
    milestones: {
      type: [
        new Schema(
          {
            label: { type: String, trim: true },
            percent: { type: Number, min: 0, max: 100 },
            note: { type: String, trim: true },
          },
          { _id: false },
        ),
      ],
      default: undefined,
    },
    notes: { type: String, trim: true },
  },
  { _id: false },
);

// Project-level extra charges (club, parking, maintenance, GST ...)
const projectChargesSchema = new Schema(
  {
    basePrice: { ...money, default: null },
    priceMin: { ...money, default: null },
    priceMax: { ...money, default: null },
    ratePerSqft: { ...money, default: null },
    plc: { ...money, default: null },
    clubCharges: { ...money, default: null },
    parkingCharges: { ...money, default: null },
    maintenanceCharges: { ...money, default: null },
    maintenanceBasis: {
      type: String,
      enum: ["fixed", "perSqft", "perMonth", "perYear"],
      default: undefined,
    },
    gstPercent: { type: Number, min: 0, max: 100, default: null },
    registrationCharges: { ...money, default: null },
    otherCharges: { type: [chargeLineSchema], default: undefined },
    paymentPlans: { type: [paymentPlanSchema], default: undefined },
    notes: { type: String, trim: true },
  },
  { _id: false },
);

// OPTIONAL individual unit record. Aggregate inventory (towers[].unitMix)
// stays separate and is never derived from these.
const unitSchema = new Schema(
  {
    unitNumber: { type: String, required: true, trim: true }, // "A-1204"
    towerName: { type: String, trim: true },
    floorNumber: { type: Number, default: null },
    configurationName: { type: String, trim: true },
    area: { type: Number, min: 0, default: null },
    carpetArea: { type: Number, min: 0, default: null },
    balconyArea: { type: Number, min: 0, default: null },
    facing: { type: String, trim: true }, // facing / view
    status: {
      type: String,
      enum: ["available", "booked", "sold"],
      default: "available",
    },
    price: { ...money, default: null },
    parking: { type: String, trim: true },
    notes: { type: String, trim: true },
  },
  { _id: true },
);

// Tower. Original fields are unchanged; the new ones are optional additions.
const towerSchema = new Schema(
  {
    name: { type: String, trim: true }, // "Tower A - Sapphire"
    totalFloors: { type: Number, default: null },
    unitTypes: [{ type: String, trim: true }], // "3 BHK","4 BHK","Duplex","Penthouse"
    superBuiltUpMin: { type: Number, default: null },
    superBuiltUpMax: { type: Number, default: null },
    carpetMin: { type: Number, default: null },
    carpetMax: { type: Number, default: null },
    ratePerSqft: { type: Number, min: 0 },
    unitMix: { type: [unitMixSchema], default: undefined },
    // server khud calculate karega
    totalUnits: { type: Number },
    availableUnits: { type: Number },
    inventoryUpdatedAt: { type: Date },

    // ---- NEW (optional) ----
    number: { type: String, trim: true }, // tower number / code: "A", "T3"
    status: { type: String, trim: true }, // "Under construction", "Ready" ...
    phaseName: { type: String, trim: true },
    configurationNames: {
      type: [{ type: String, trim: true }],
      default: undefined,
    },
    amenities: { type: [{ type: String, trim: true }], default: undefined },
    specifications: { type: [specificationSchema], default: undefined },
    source: { type: sourceSchema, default: undefined },
  },
  { _id: true },
);

// Small log kept after an AI brochure import (shown on the review screen)
const extractionMetaSchema = new Schema(
  {
    model: { type: String, trim: true },
    pageCount: { type: Number, min: 0 },
    warnings: {
      type: [
        new Schema(
          {
            field: { type: String, trim: true },
            message: { type: String, trim: true },
            pages: [{ type: Number, min: 1 }],
          },
          { _id: false },
        ),
      ],
      default: undefined,
    },
    reviewedAt: { type: Date, default: null },
    reviewedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { _id: false },
);

const nearbyListSchema = new Schema(
  {
    metro: { type: [{ type: String, trim: true }], default: undefined },
    schools: { type: [{ type: String, trim: true }], default: undefined },
    hospitals: { type: [{ type: String, trim: true }], default: undefined },
    shopping: { type: [{ type: String, trim: true }], default: undefined },
    roads: { type: [{ type: String, trim: true }], default: undefined },
    airports: { type: [{ type: String, trim: true }], default: undefined },
  },
  { _id: false },
);

const propertySchema = new Schema(
  {
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    }, // builder

    projectName: { type: String, required: true, trim: true },
    builderName: { type: String, trim: true },
    propertyType: { type: String, trim: true }, // Apartment / Villa / Plot / Commercial ...
    bhk: { type: String, trim: true }, // "2", "3", "2-3", "Studio"
    location: { type: String, trim: true },
    city: { type: String, trim: true, index: true },

    budgetMin: { type: Number, default: null },
    budgetMax: { type: Number, default: null },
    sizeSqft: { type: Number, default: null },

    amenities: [{ type: String, trim: true }],
    parking: { type: Boolean, default: false },
    reraNumber: { type: String, trim: true },

    nearbyMetro: { type: String, trim: true },
    nearbySchool: { type: String, trim: true },
    nearbyHospital: { type: String, trim: true },
    mapsLink: { type: String, trim: true },

    description: { type: String, trim: true },
    images: [{ type: String, trim: true }],

    brochureUrl: {
      type: String,
      trim: true,
      default: null,
    },

    brochureName: {
      type: String,
      trim: true,
      default: null,
    },

    floorPlanUrl: {
      type: String,
      trim: true,
      default: null,
    },

    videoUrl: {
      type: String,
      trim: true,
      default: null,
    },

    dataSource: {
      type: String,
      enum: ["manual", "csv", "brochure"],
      default: "manual",
    },

    brochureExtractionStatus: {
      type: String,
      enum: ["not_applicable", "pending", "processing", "completed", "failed"],
      default: "not_applicable",
    },

    brochureExtractedAt: {
      type: Date,
      default: null,
    },

    isActive: { type: Boolean, default: true },

    // Team member who handles this property: new enquiries for it are assigned to them.
    assignedTo: { type: Schema.Types.ObjectId, ref: "User", default: null },

    // Excel-mode inventory status. Only "available" units are suggested by the AI.
    availability: {
      type: String,
      enum: ["available", "booked", "sold"],
      default: "available",
      index: true,
    },
    floor: { type: String, trim: true, default: "" },
    possession: { type: String, trim: true, default: "" },

    // ---- Multi-tower / luxury project fields (all optional) ----
    // NOTE: when `towers` is present, the top-level `bhk`, `sizeSqft`,
    // `budgetMin` and `budgetMax` act as AUTO-DERIVED SUMMARIES so that
    // listing filters and the AI matcher keep working unchanged:
    //   - bhk / sizeSqft are derived server-side from towers
    //     (see deriveSummaryFromTowers in propertyController.js)
    //   - budgetMin / budgetMax come straight from the form
    // Old properties without towers keep using these fields as-is.
    towers: {
      type: [towerSchema],
      default: undefined, // old docs should not get an empty []
    },

    // towers[].unitMix se server par derive hota hai
    inventory: {
      type: new Schema(
        {
          totalTowers: { type: Number },
          totalUnits: { type: Number },
          availableUnits: { type: Number },
          updatedAt: { type: Date },
        },
        { _id: false },
      ),
      default: undefined,
    },

    floorRise: {
      // top-floor / higher-floor extra charge
      enabled: { type: Boolean, default: false },
      type: { type: String, enum: ["percent", "perSqft"], default: "perSqft" },
      value: { type: Number, default: null },
      fromFloor: { type: Number, default: null }, // applies from this floor upward
    },
    viewPlc: {
      // outside / park / road facing PLC
      enabled: { type: Boolean, default: false },
      type: { type: String, enum: ["percent", "perSqft"], default: "perSqft" },
      value: { type: Number, default: null },
      facings: [{ type: String, trim: true }], // "Park","Road","Outside"
    },

    // ---- AE (Dubai) optional fields. IN orgs me khaali rehte hain. ----
    // Permit / escrow rules: verify with local counsel.
    permitNumber: { type: String, trim: true },
    permitExpiry: { type: Date },
    permitQrUrl: { type: String, trim: true },
    developerName: { type: String, trim: true },
    handoverDate: { type: Date },
    escrowAccountNote: { type: String, trim: true },
    isFreehold: { type: Boolean },
    serviceChargePerSqft: { type: Number },
    currency: { type: String, trim: true, uppercase: true },
    isDemo: { type: Boolean },
    portalRefs: {
      type: [
        new Schema(
          {
            portal: { type: String, trim: true, lowercase: true }, // propertyfinder / bayut / dubizzle
            ref: { type: String, trim: true },
          },
          { _id: false },
        ),
      ],
      default: undefined, // IN docs me khaali [] bhi save na ho
    },

    // ================= BUILDER STRUCTURED DATA (all optional) =================
    // Set to 2 by the builder form / brochure confirm. Undefined on old records.
    builderDataVersion: { type: Number, default: undefined },

    // ---- A. Project level ----
    projectType: { type: String, trim: true }, // Residential / Commercial / Mixed use ...
    state: { type: String, trim: true },
    country: { type: String, trim: true, uppercase: true }, // "IN" / "AE"
    pinCode: { type: String, trim: true },
    website: { type: String, trim: true },
    projectStatus: { type: String, trim: true }, // Upcoming / Under construction / Ready to move
    launchDate: { type: Date, default: null },
    possessionDate: { type: Date, default: null },
    totalLandArea: {
      type: new Schema(
        {
          value: { type: Number, min: 0, default: null },
          unit: { type: String, enum: AREA_UNITS, default: "acre" },
        },
        { _id: false },
      ),
      default: undefined,
    },
    totalTowers: { ...nonNegInt, default: undefined },
    totalFloors: { ...nonNegInt, default: undefined },
    totalUnits: { ...nonNegInt, default: undefined },
    // The old nearbyMetro / nearbySchool / nearbyHospital strings are kept.
    // This holds the full lists (several places in each group).
    nearby: { type: nearbyListSchema, default: undefined },
    masterPlanUrl: { type: String, trim: true, default: null },

    // ---- B. Configurations (separate record per apartment type) ----
    configurations: { type: [configurationSchema], default: undefined },

    // ---- C. Phases + legal ----
    reraAuthority: { type: String, trim: true }, // project-level (old reraNumber is kept)
    reraWebsite: { type: String, trim: true },
    phases: { type: [phaseSchema], default: undefined },
    legalDocuments: { type: [legalDocumentSchema], default: undefined },

    // ---- D. Amenities / specifications / charges ----
    // `amenities` (string list) is kept as the project amenity list.
    specifications: { type: [specificationSchema], default: undefined },
    charges: { type: projectChargesSchema, default: undefined },

    // ---- E. Optional individual units (aggregate inventory stays in towers[].unitMix) ----
    units: {
      type: [unitSchema],
      default: undefined,
      validate: {
        validator: (v) => !v || v.length <= 3000,
        message: "A project can store at most 3000 individual units",
      },
    },

    // ---- F. AI brochure import log ----
    brochureExtraction: { type: extractionMetaSchema, default: undefined },
  },
  { timestamps: true },
);

propertySchema.index({
  ownerId: 1,
  city: 1,
  budgetMin: 1,
  budgetMax: 1,
  bhk: 1,
});
propertySchema.index({
  projectName: "text",
  description: "text",
  location: "text",
});

module.exports = mongoose.model("Property", propertySchema);
