const mongoose = require("mongoose");
const { Schema } = mongoose;

const LEAD_STATUSES = [
  "new",
  "contacted",
  "qualified",
  "hot",
  "warm",
  "cold",
  "site_visit",
  "closed",
  "lost",
];

const leadSchema = new Schema(
  {
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    }, // broker
    // organizationId: { type: Schema.Types.ObjectId, required: true, index: true },

    name: { type: String, required: true, trim: true },
    phone: { type: String, default: null, trim: true },
    email: { type: String, trim: true, lowercase: true },
    city: { type: String, trim: true },
    location: { type: String, trim: true },
    // Upload Data fields (name, mobile, email, address, job title).
    address: { type: String, trim: true },
    jobTitle: { type: String, trim: true },
    // Sheet the contact came from (e.g. "kanpur_leads_oct.xlsx"); lets bulk
    // messaging show "contacts from this sheet" in one click.
    importFile: { type: String, trim: true, default: null },
    budgetMin: { type: Number, default: null },
    budgetMax: { type: Number, default: null },
    occupation: { type: String, trim: true },
    age: { type: Number, default: null },
    source: { type: String, trim: true, default: "manual" },
    notes: { type: String, trim: true },
    requirements: { type: String, trim: true },

    tags: [{ type: String, trim: true }],
    status: { type: String, enum: LEAD_STATUSES, default: "new", index: true },
    leadScore: { type: Number, default: 0, min: 0, max: 100 },
    hotAlertSentAt: { type: Date, default: null },
    // Customer asked us to stop messaging (STOP / unsubscribe). Campaigns,
    // follow-ups and AI must skip this lead until they message us again.
    optedOut: { type: Boolean, default: false, index: true },
    // Clicked "unsubscribe" in a bulk email. Only stops EMAIL campaigns (WhatsApp is unaffected).
    emailOptedOut: { type: Boolean, default: false },
    emailOptedOutAt: { type: Date, default: null },
    warmAlertSentAt: { type: Date, default: null },

    // ---- AI calling queue (AI calling → Leads) ----
    aiCall: {
      // queued → calling → done (answered) / missed / failed; cancelled = removed from the queue
      status: {
        type: String,
        enum: [
          "queued",
          "calling",
          "done",
          "missed",
          "failed",
          "cancelled",
          null,
        ],
        default: null,
        index: true,
      },
      queuedAt: { type: Date, default: null },
      lastCallAt: { type: Date, default: null },
      lastCallId: {
        type: Schema.Types.ObjectId,
        ref: "CallLog",
        default: null,
      },
      calls: { type: Number, default: 0 },
      outcome: { type: String, default: null },
      rating: {
        type: String,
        enum: ["hot", "warm", "cold", "not_interested", null],
        default: null,
      }, // AI's read of the customer after the call
      error: { type: String, default: null },
      // Planned call-back / retry: a queued lead is only called once this time has passed.
      nextCallAt: { type: Date, default: null },
      // Why this call is queued: 'callback' (customer asked to call later) | 'retry' (not reached).
      reason: { type: String, default: null },
      // Unanswered-call retries already made for the current attempt (max 1).
      retries: { type: Number, default: 0 },
    },
    // UAE DNCR check result, 7 din cache (see voice/callPolicy.js).
    dncr: {
      status: { type: Boolean, default: null },
      checkedAt: { type: Date, default: null },
    },
    // India DND (TRAI) check result, cached for 7 days (see voice/callPolicy.js).
    dnd: {
      status: { type: Boolean, default: null },
      checkedAt: { type: Date, default: null },
    },

    // Consent record (optional). Purane leads par ye field nahi hota. Legal use: verify with local counsel.
    // status: 'enquiry' (lead ne khud enquiry bheji) | 'unverified' (import) | 'explicit' (future use)
    consent: {
      status: {
        type: String,
        enum: ["enquiry", "unverified", "explicit", null],
      },
      source: { type: String },
      text: { type: String },
      at: { type: Date },
    },

    duplicateOf: { type: Schema.Types.ObjectId, ref: "Lead", default: null },
    assignedTo: { type: Schema.Types.ObjectId, ref: "User", default: null },
    assignedAt: { type: Date, default: null },
    // How the lead got its current owner: an owner's manual choice is never overridden automatically.
    assignSource: {
      type: String,
      enum: ["manual", "round_robin", "property", null],
      default: null,
    },

    // ---- Lead capture (website form, portals, Meta / Google lead ads) ----
    sourceDetail: { type: String, trim: true, default: null }, // form / campaign / portal listing
    project: { type: String, trim: true, default: null },
    captureCount: { type: Number, default: 0 }, // how many times this buyer enquired
    lastCapturedAt: { type: Date, default: null },
    externalId: { type: String, default: null }, // e.g. Meta leadgen_id (dedupe retries)

    // ---- Channel partner (broker) who registered this lead with a builder ----
    channelPartnerId: {
      type: Schema.Types.ObjectId,
      ref: "ChannelPartner",
      default: null,
      index: true,
    },
    cpProtectedUntil: { type: Date, default: null },

    // ---- Deal ----
    bookedAt: { type: Date, default: null },
    dealValue: { type: Number, default: null },
  },
  { timestamps: true },
);

// A phone number must be unique per broker (not globally) - two different
// brokers can legitimately have the same buyer in their own pipeline.
// Email-only leads must not collide on null/missing phone values. Deployments
// should migrate the old ownerId_1_phone_1 unique index as documented in README.
leadSchema.index(
  { ownerId: 1, phone: 1 },
  {
    unique: true,
    partialFilterExpression: { phone: { $type: "string" } },
    name: "owner_phone_unique_nonempty",
  },
);
leadSchema.index({ ownerId: 1, email: 1 });
leadSchema.index({ ownerId: 1, status: 1 });
leadSchema.index({ ownerId: 1, importFile: 1, createdAt: 1 });
leadSchema.index({ ownerId: 1, assignedTo: 1 });
leadSchema.index({ ownerId: 1, source: 1, createdAt: -1 });
leadSchema.index({ ownerId: 1, externalId: 1 });
leadSchema.index({ ownerId: 1, createdAt: -1 });
leadSchema.index({ ownerId: 1, status: 1, createdAt: -1 });
leadSchema.index({ name: "text", notes: "text", requirements: "text" });

leadSchema.statics.STATUSES = LEAD_STATUSES;

module.exports = mongoose.model("Lead", leadSchema);
