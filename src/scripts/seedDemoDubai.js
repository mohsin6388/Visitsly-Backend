/**
 * npm run seed:demo-dubai
 * Production me (NODE_ENV=production) sirf: npm run seed:demo-dubai -- --force
 *
 * Nayi DEMO org (country AE) + demo owner user + 4 DEMO properties + English/Arabic opening text.
 * Sab data NAKLI hai: permit "DEMO-0000x", koi asli permit / BRN / ORN / escrow account number nahi.
 * Idempotent: dobara chalane par jo ban chuka hai woh skip hota hai.
 * Kisi existing org / user / lead / property ko nahi chhuta (sirf is run me bane docs rollback hote hain).
 */
require("dotenv").config();
const crypto = require("crypto");

const DEMO_SLUG = "demo-dubai";
const DEMO_ORG_NAME = "DEMO Dubai Real Estate";
const DAY = 24 * 60 * 60 * 1000;

const isProd =
  String(process.env.NODE_ENV || "").toLowerCase() === "production";
if (isProd && !process.argv.includes("--force")) {
  console.error(
    "[seed:demo-dubai] NODE_ENV=production hai. Demo data production me daalna hai to: npm run seed:demo-dubai -- --force",
  );
  process.exit(1);
}

const OPENING_EN =
  "Hello {{1}}! Thanks for your enquiry about {{2}}. I can share prices, the payment plan and arrange a viewing. When is a good time to talk?";
const OPENING_AR =
  "مرحباً {{1}}! شكراً لاهتمامك بمشروع {{2}}. يسعدني أن أشاركك الأسعار وخطة الدفع وأرتب لك زيارة. ما هو الوقت المناسب للتواصل؟";
// Settings.openingText = plain text (placeholder nahi).
const OPENING_TEXT =
  "Hello! Thanks for your enquiry. I can share prices, payment plans and arrange a viewing. When is a good time to talk?";

const ESCROW_DEMO =
  "DEMO escrow note: payments only into the project escrow account (demo placeholder, no real account).";

// Sab prices / dates / sizes DEMO hain. Asli listing se mat milana.
const DEMO_PROPERTIES = [
  {
    projectName: "DEMO Marina Heights",
    location: "Dubai Marina",
    bhk: "1-3",
    budgetMin: 1400000,
    budgetMax: 3200000,
    sizeSqft: 1100,
    handover: { date: new Date(Date.UTC(2027, 11, 31)), label: "Q4 2027" },
    plan: "Payment plan (demo): 20% on booking, 40% during construction, 40% on handover.",
    range: "Units from 750 to 1,800 sq.ft.",
    amenities: [
      "Infinity pool",
      "Gym",
      "Marina view",
      "Kids play area",
      "Covered parking",
      "24h security",
    ],
    nearbyMetro: "Dubai Marina area metro / tram (demo)",
    nearbyMall: "Dubai Marina Mall",
    serviceCharge: 15,
    portalRefs: [
      { portal: "propertyfinder", ref: "DEMO-PF-001" },
      { portal: "bayut", ref: "DEMO-BAY-001" },
    ],
  },
  {
    projectName: "DEMO JVC Residences",
    location: "Jumeirah Village Circle (JVC)",
    bhk: "Studio-2",
    budgetMin: 600000,
    budgetMax: 1400000,
    sizeSqft: 650,
    handover: { date: new Date(Date.UTC(2027, 5, 30)), label: "Q2 2027" },
    plan: "Payment plan (demo): 10% on booking, 50% during construction, 40% on handover.",
    range: "Units from 450 to 1,100 sq.ft.",
    amenities: [
      "Swimming pool",
      "Gym",
      "Landscaped park",
      "Co-working lounge",
      "Parking",
    ],
    nearbyMetro: "No walkable metro (demo)",
    nearbyMall: "Circle Mall",
    serviceCharge: 13,
    portalRefs: [{ portal: "dubizzle", ref: "DEMO-DBZ-002" }],
  },
  {
    projectName: "DEMO Downtown Views",
    location: "Downtown Dubai",
    bhk: "2-4",
    budgetMin: 2800000,
    budgetMax: 7500000,
    sizeSqft: 1500,
    handover: { date: new Date(Date.UTC(2028, 2, 31)), label: "Q1 2028" },
    plan: "Payment plan (demo): 30% on booking, 40% during construction, 30% on handover.",
    range: "Units from 1,100 to 3,200 sq.ft.",
    amenities: [
      "Skyline view",
      "Private lift lobby",
      "Sky pool",
      "Spa",
      "Concierge",
      "Parking",
    ],
    nearbyMetro: "Burj Khalifa / Dubai Mall metro (demo)",
    nearbyMall: "The Dubai Mall",
    serviceCharge: 18,
    portalRefs: [{ portal: "propertyfinder", ref: "DEMO-PF-003" }],
  },
  {
    projectName: "DEMO Business Bay Tower",
    location: "Business Bay",
    bhk: "1-2",
    budgetMin: 1100000,
    budgetMax: 2400000,
    sizeSqft: 900,
    handover: { date: new Date(Date.UTC(2027, 8, 30)), label: "Q3 2027" },
    plan: "Payment plan (demo): 20% on booking, 50% during construction, 30% on handover.",
    range: "Units from 650 to 1,500 sq.ft.",
    amenities: [
      "Canal view",
      "Pool",
      "Gym",
      "Business lounge",
      "Retail podium",
      "Parking",
    ],
    nearbyMetro: "Business Bay metro (demo)",
    nearbyMall: "Bay Avenue Mall",
    serviceCharge: 16,
    portalRefs: [{ portal: "bayut", ref: "DEMO-BAY-004" }],
  },
];

function propertyDoc(p, i, ownerId) {
  const permitExpiry = new Date(Date.now() + 365 * DAY);
  return {
    ownerId,
    projectName: p.projectName,
    builderName: "Demo Developer LLC",
    propertyType: "Apartment",
    bhk: p.bhk,
    location: p.location,
    city: "Dubai",
    budgetMin: p.budgetMin,
    budgetMax: p.budgetMax,
    sizeSqft: p.sizeSqft,
    amenities: p.amenities,
    parking: true,
    nearbyMetro: p.nearbyMetro,
    description: [
      `DEMO listing (fake data). ${p.range}`,
      `Handover: ${p.handover.label}.`,
      p.plan,
      `Nearby: ${p.nearbyMetro}; mall: ${p.nearbyMall}.`,
    ].join(" "),
    possession: p.handover.label,
    // AE fields (Property model me pehle se hain)
    permitNumber: `DEMO-${String(i + 1).padStart(5, "0")}`,
    permitExpiry,
    developerName: "Demo Developer LLC",
    handoverDate: p.handover.date,
    escrowAccountNote: ESCROW_DEMO,
    isFreehold: true,
    serviceChargePerSqft: p.serviceCharge,
    currency: "AED",
    isDemo: true,
    portalRefs: p.portalRefs,
  };
}

(async () => {
  const connectDB = require("../config/db");
  const mongoose = require("mongoose");
  const User = require("../models/User");
  const Organization = require("../models/Organization");
  const Settings = require("../models/Settings");
  const Property = require("../models/Property");
  const WhatsAppTemplateAsset = require("../models/WhatsAppTemplateAsset");

  const email = String(
    process.env.DEMO_DUBAI_EMAIL || "demo.dubai@visitsly.test",
  )
    .trim()
    .toLowerCase();
  const trialDays =
    Number(process.env.DEMO_DUBAI_TRIAL_DAYS) > 0
      ? Number(process.env.DEMO_DUBAI_TRIAL_DAYS)
      : 30;

  await connectDB();

  const created = { user: null, org: null };
  let org = null;
  let owner = null;
  let password = null;
  const out = { properties: 0, skippedProperties: 0 };

  try {
    org = await Organization.findOne({ slug: DEMO_SLUG });
    if (org) {
      owner = await User.findById(org.ownerUserId).select("email");
      if (
        !owner ||
        owner.email !== email ||
        String(org.country).toUpperCase() !== "AE"
      ) {
        throw new Error(
          `Slug "${DEMO_SLUG}" pe pehle se koi aur org hai (demo nahi lag raha). Kuch nahi badla. DEMO_DUBAI_EMAIL / slug check karo.`,
        );
      }
    } else {
      if (await User.exists({ email })) {
        throw new Error(
          `User ${email} pehle se hai. Kuch nahi badla. DEMO_DUBAI_EMAIL me alag email do.`,
        );
      }
      const envPw = String(process.env.DEMO_DUBAI_PASSWORD || "");
      password =
        envPw.length >= 12
          ? envPw
          : crypto.randomBytes(9).toString("base64url");
      owner = new User({
        name: "Demo Dubai Owner",
        email,
        role: "broker",
        orgRole: "owner",
        emailVerified: true,
      });
      owner.setPassword(password);
      await owner.save();
      created.user = owner;

      org = await Organization.create({
        name: DEMO_ORG_NAME,
        slug: DEMO_SLUG,
        ownerUserId: owner._id,
        city: "Dubai",
        businessType: "broker",
        billingEmail: email,
        plan: "trial",
        status: "trialing",
        country: "AE",
        currency: require("../config/pricing").currencyForCountry("AE"),
        trialEndsAt: new Date(Date.now() + trialDays * DAY),
        onboarding: {
          companyDone: true,
          profileDone: true,
          profileCompletedAt: new Date(),
        },
      });
      created.org = org;
      await User.updateOne({ _id: owner._id }, { $set: { orgId: org._id } });
    }

    await Settings.updateOne(
      { orgId: org._id },
      {
        $setOnInsert: {
          companyName: org.name,
          openingText: OPENING_TEXT,
          referral: { enabled: false },
        },
      },
      { upsert: true },
    );

    const ownerId = org.ownerUserId;
    for (const [i, p] of DEMO_PROPERTIES.entries()) {
      if (await Property.exists({ ownerId, projectName: p.projectName })) {
        out.skippedProperties++;
        continue;
      }
      await Property.create(propertyDoc(p, i, ownerId));
      out.properties++;
    }

    // English + Arabic opening text (asli Meta-approved template alag se approve karwana padega).
    for (const [language, bodyText] of [
      ["en", OPENING_EN],
      ["ar", OPENING_AR],
    ]) {
      await WhatsAppTemplateAsset.updateOne(
        { ownerId, name: "demo_dubai_opening", language },
        { $setOnInsert: { bodyText, imageUrl: "" } },
        { upsert: true },
      );
    }

    console.log(
      `[seed:demo-dubai] Done. Org: ${org.name} (${org.slug}), country AE.`,
    );
    console.log(
      `[seed:demo-dubai] Properties added: ${out.properties}, already present: ${out.skippedProperties}.`,
    );
    if (password) {
      console.log(
        `[seed:demo-dubai] Demo login: ${email}  password: ${password}  (sirf abhi dikh raha hai, note kar lo)`,
      );
    } else {
      console.log(
        "[seed:demo-dubai] Demo org pehle se thi; user/password nahi badla.",
      );
    }
  } catch (err) {
    // Sirf is run me bane docs wapas hatao. Existing kuch nahi chhuta.
    if (created.org) {
      await Property.deleteMany({
        ownerId: created.org.ownerUserId,
        isDemo: true,
      }).catch(() => {});
      await WhatsAppTemplateAsset.deleteMany({
        ownerId: created.org.ownerUserId,
        name: "demo_dubai_opening",
      }).catch(() => {});
      await Settings.deleteOne({ orgId: created.org._id }).catch(() => {});
      await Organization.deleteOne({ _id: created.org._id }).catch(() => {});
    }
    if (created.user)
      await User.deleteOne({ _id: created.user._id }).catch(() => {});
    throw err;
  } finally {
    await mongoose.disconnect().catch(() => {});
  }
  process.exit(0);
})().catch((err) => {
  console.error("[seed:demo-dubai] Failed:", err.message);
  process.exit(1);
});
