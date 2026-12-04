/**
 * B3 purge safety test (two+ orgs). Run ONLY against a dedicated TEST database.
 *   PowerShell:
 *     $env:TEST_MONGO_URI   = "<uri that ends with /visitsly_purge_test>"
 *     $env:TEST_DB_CONFIRM  = "visitsly_purge_test"
 *     node src/services/compliance/purgeTwoOrgs.check.js
 * Refuses to run unless: db name ends with "_test", TEST_DB_CONFIRM equals the db name,
 * and the DB has no other due-for-purge orgs (so it can never purge anything it did not seed).
 */
const mongoose = require("mongoose");
const Organization = require("../../models/Organization");
const Invoice = require("../../models/Invoice");
const AuditLog = require("../../models/AuditLog");

const SCOPED = [
  "Lead",
  "Conversation",
  "Property",
  "PropertySite",
  "CallLog",
  "EmailMessage",
  "Meeting",
  "FollowUp",
  "Quote",
  "Audience",
  "Campaign",
  "OutboundJob",
];
const FULL = SCOPED.length + 2; // + Message + ChannelPartner
const DAY = 24 * 3600 * 1000;
const runId = `purgetest-${Date.now()}`;
let failed = 0;

const oid = () => new mongoose.Types.ObjectId();
const coll = (name) =>
  mongoose.connection.collection(
    require(`../../models/${name}`).collection.name,
  );
function check(label, ok) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) failed += 1;
}
async function insert(name, doc) {
  try {
    return await coll(name).insertOne({ ...doc, __purgeTest: runId });
  } catch (err) {
    throw new Error(`seed failed for ${name}: ${err.message}`);
  }
}

async function seedTenant(ownerId, orgId) {
  // Every doc gets its own leadId: some collections have a unique index on it.
  const leadId = oid();
  for (const name of SCOPED) {
    await insert(
      name,
      name === "Lead" ? { _id: leadId, ownerId } : { ownerId, leadId },
    );
  }
  await insert("Message", { leadId });
  await insert("ChannelPartner", { orgId });
  return { ownerId, orgId, leadId };
}

async function tenantCount({ ownerId, orgId, leadId }) {
  let n = 0;
  for (const name of SCOPED)
    n += await coll(name).countDocuments({ ownerId, __purgeTest: runId });
  n += await coll("Message").countDocuments({ leadId, __purgeTest: runId });
  n += await coll("ChannelPartner").countDocuments({
    orgId,
    __purgeTest: runId,
  });
  return n;
}

const makeOrg = (label, ownerUserId, status, deletion) =>
  Organization.create({
    name: `PurgeTest ${label}`,
    slug: `${runId}-${label}`,
    ownerUserId,
    status,
    ...(deletion ? { deletion } : {}),
  });

async function main() {
  const uri = process.env.TEST_MONGO_URI;
  if (!uri) {
    console.error("TEST_MONGO_URI is required");
    process.exit(1);
  }
  process.env.DATA_PURGE_ENABLED = "true";
  await mongoose.connect(uri);
  const dbName = mongoose.connection.name;
  if (!/_test$/i.test(dbName) || process.env.TEST_DB_CONFIRM !== dbName) {
    console.error(
      `Refusing to run: db "${dbName}" must end with "_test" and TEST_DB_CONFIRM must equal the db name`,
    );
    await mongoose.disconnect();
    process.exit(1);
  }
  const stray = await Organization.countDocuments({
    status: "cancelled",
    "deletion.requestedAt": { $ne: null },
    "deletion.purgeAt": { $lte: new Date() },
    "deletion.purgedAt": null,
  });
  if (stray > 0) {
    console.error(
      `Refusing to run: db "${dbName}" already has ${stray} org(s) due for purge`,
    );
    await mongoose.disconnect();
    process.exit(1);
  }
  const { purgeDue } = require("./dataProtection");

  const past = new Date(Date.now() - DAY);
  const future = new Date(Date.now() + 30 * DAY);
  const due = { requestedAt: past, purgeAt: past, purgedAt: null };
  const orgIds = [];

  try {
    const ownerA = oid(),
      ownerB = oid(),
      ownerC = oid(),
      ownerS = oid(),
      ownerR = oid();
    const A = await makeOrg("a", ownerA, "cancelled", due);
    const B = await makeOrg("b", ownerB, "cancelled", {
      requestedAt: new Date(),
      purgeAt: future,
      purgedAt: null,
    });
    const C = await makeOrg("c", ownerC, "active");
    const S1 = await makeOrg("s1", ownerS, "cancelled", due); // due, but owner has a live org
    const S2 = await makeOrg("s2", ownerS, "active");
    const R = await makeOrg("r", ownerR, "active", due); // restored, stale deletion dates
    orgIds.push(A._id, B._id, C._id, S1._id, S2._id, R._id);

    const tA = await seedTenant(ownerA, A._id);
    const tB = await seedTenant(ownerB, B._id);
    const tC = await seedTenant(ownerC, C._id);
    const tS = await seedTenant(ownerS, S1._id);
    const tR = await seedTenant(ownerR, R._id);
    await Invoice.collection.insertOne({ orgId: A._id, __purgeTest: runId });

    const seeded = await Promise.all([tA, tB, tC, tS, tR].map(tenantCount));
    check(
      "seed: every tenant has full data",
      seeded.every((n) => n === FULL),
    );

    await purgeDue();

    const a = await Organization.findById(A._id).lean();
    check("A: Organization record kept", !!a);
    check("A: deletion.purgedAt set", !!a?.deletion?.purgedAt);
    check("A: tenant data deleted", (await tenantCount(tA)) === 0);
    check(
      "A: Invoice kept",
      (await Invoice.collection.countDocuments({
        orgId: A._id,
        __purgeTest: runId,
      })) === 1,
    );
    check(
      "A: audit org.purge written",
      (await AuditLog.collection.countDocuments({
        orgId: A._id,
        action: "org.purge",
      })) === 1,
    );

    for (const [label, org, t] of [
      ["B (not due yet)", B, tB],
      ["C (normal active)", C, tC],
      ["S1 (owner has live org)", S1, tS],
      ["R (active, stale deletion)", R, tR],
    ]) {
      const cur = await Organization.findById(org._id).lean();
      check(`${label}: data intact`, (await tenantCount(t)) === FULL);
      check(`${label}: purgedAt still null`, !cur?.deletion?.purgedAt);
      check(
        `${label}: no org.purge audit`,
        (await AuditLog.collection.countDocuments({
          orgId: org._id,
          action: "org.purge",
        })) === 0,
      );
    }
  } finally {
    for (const name of [...SCOPED, "Message", "ChannelPartner"])
      await coll(name).deleteMany({ __purgeTest: runId });
    await Invoice.collection.deleteMany({ __purgeTest: runId });
    await AuditLog.collection.deleteMany({ orgId: { $in: orgIds } });
    await Organization.deleteMany({ _id: { $in: orgIds } });
    await mongoose.disconnect();
  }
  console.log(failed ? `\n${failed} CHECK(S) FAILED` : "\nALL CHECKS PASSED");
  process.exitCode = failed ? 1 : 0;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
