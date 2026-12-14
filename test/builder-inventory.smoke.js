/* eslint-disable no-console */
/**
 * Builder inventory smoke test — NO database, NO network.
 *   npm run test:builder
 */
const path = require("path");
const assert = require("assert");
const ROOT = path.resolve(__dirname, "..");
process.chdir(ROOT);
const R = (p) => require(path.join(ROOT, p));
const mongoose = require("mongoose");
mongoose.set("bufferCommands", false);
const { createFake } = require("./helpers/fakeMongo");

let passed = 0;
let failed = 0;
async function t(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  ok   ${name}`);
  } catch (e) {
    failed += 1;
    console.log(`  FAIL ${name}\n       ${e.message}`);
  }
}

const id = () => new mongoose.Types.ObjectId().toString();
const call = (fn, req) =>
  new Promise((resolve) => {
    const res = {
      status() {
        return this;
      },
      json: (body) => resolve({ body }),
    };
    fn(req, res, (err) => resolve({ err }));
  });

(async () => {
  const Property = R("src/models/Property");
  const AuditLog = R("src/models/AuditLog");
  const v = R("src/validators/propertyValidators");
  const inv = R("src/services/properties/builderInventory");
  const fake = createFake().install(Property);
  const audit = createFake().install(AuditLog);

  // fakeMongo has no arrayFilters: turn towers.$[t].unitMix.$[m] into indexes here.
  const plainUpdate = Property.findOneAndUpdate;
  Property.findOneAndUpdate = (filter, update, opts = {}) => {
    if (!opts.arrayFilters) return plainUpdate(filter, update, opts);
    const [{ "t._id": towerId }, { "m._id": mixId }] = opts.arrayFilters;
    const doc = fake.docs.find((d) => String(d._id) === String(filter._id));
    const ti = doc.towers.findIndex((x) => x._id === towerId);
    const mi = doc.towers[ti].unitMix.findIndex((x) => x._id === mixId);
    const fix = (o = {}) =>
      Object.fromEntries(
        Object.entries(o).map(([k, val]) => [
          k.replace("$[t]", ti).replace("$[m]", mi),
          val,
        ]),
      );
    return plainUpdate(
      filter,
      { $set: fix(update.$set), $inc: fix(update.$inc) },
      opts,
    );
  };

  const controller = R("src/controllers/propertyController");
  const OWNER = id();
  const builder = { businessType: "builder" };
  const unit = (extra) => ({
    bhk: "3 BHK",
    superArea: 1500,
    carpetArea: 1100,
    totalUnits: 10,
    availableUnits: 4,
    ...extra,
  });
  const parse = (towers) =>
    v.createPropertySchema.safeParse({ body: { projectName: "P", towers } });

  console.log("validation");
  await t("good unit mix passes; client totals are dropped", () => {
    const r = parse([{ name: "A", totalUnits: 99, unitMix: [unit()] }]);
    assert.ok(r.success);
    assert.strictEqual(r.data.body.towers[0].totalUnits, undefined);
  });
  await t("available > total, decimals and zero area are rejected", () => {
    for (const bad of [
      { availableUnits: 11 },
      { totalUnits: 2.5 },
      { superArea: 0 },
    ]) {
      assert.ok(!parse([{ name: "A", unitMix: [unit(bad)] }]).success);
    }
  });
  await t("100 towers allowed, 101 rejected", () => {
    const many = (n) =>
      Array.from({ length: n }, (_, i) => ({ name: `T${i}` }));
    assert.ok(parse(many(100)).success);
    assert.ok(!parse(many(101)).success);
  });
  await t(
    "availability body needs exactly one of availableUnits / delta",
    () => {
      const params = { id: id(), towerId: id(), mixId: id() };
      const ok = (body) =>
        v.unitAvailabilitySchema.safeParse({ params, body }).success;
      assert.ok(ok({ delta: -1 }));
      assert.ok(!ok({}));
      assert.ok(!ok({ delta: 1, availableUnits: 2 }));
      assert.ok(!ok({ availableUnits: -1 }));
    },
  );

  console.log("derived totals + strip");
  await t("create derives tower, property and budget summaries", async () => {
    const before = fake.docs.length;
    const { body, err } = await call(controller.createProperty, {
      org: builder,
      user: { id: OWNER },
      body: {
        projectName: "P",
        budgetMin: null,
        budgetMax: null,
        towers: [
          { name: "A", ratePerSqft: 5000, unitMix: [unit()] },
          {
            name: "B",
            ratePerSqft: 5000,
            unitMix: [
              unit({ bhk: "2 BHK", superArea: 1000, ratePerSqft: 6000 }),
            ],
          },
        ],
      },
    });
    assert.ok(body, err?.message);
    const p = fake.docs[before];
    assert.strictEqual(p.inventory.totalTowers, 2);
    assert.strictEqual(p.inventory.totalUnits, 20);
    assert.strictEqual(p.inventory.availableUnits, 8);
    assert.strictEqual(p.bhk, "2-3");
    assert.strictEqual(p.sizeSqft, 1000);
    assert.strictEqual(p.budgetMin, 6000000);
    assert.strictEqual(p.budgetMax, 7500000);
  });
  await t("a budget typed by the user is never overwritten", () => {
    const out = inv.summariseInventory(
      {
        budgetMin: 1,
        budgetMax: null,
        towers: [{ ratePerSqft: 5000, unitMix: [unit()] }],
      },
      { isCreate: true },
    );
    assert.strictEqual(out.budgetMin, 1);
    assert.strictEqual(out.budgetMax, null);
  });
  await t("non-builder: unit mix, tower rate and inventory are removed", () => {
    const out = inv.stripBuilderFields(
      {
        inventory: { totalUnits: 5 },
        towers: [{ name: "A", ratePerSqft: 1, unitMix: [unit()] }],
      },
      { businessType: "broker" },
    );
    assert.deepStrictEqual(out, { towers: [{ name: "A" }] });
  });
  await t("backward compatible: no unit mix means nothing is added", () => {
    const body = { projectName: "Old", towers: [{ name: "A" }] };
    assert.deepStrictEqual(inv.fillTowersFromUnitMix(body), body);
    assert.strictEqual(inv.summariseInventory(body), body);
    const doc = new Property({ ownerId: OWNER, projectName: "Old" }).toObject();
    assert.ok(!("inventory" in doc) && !("towers" in doc));
  });

  console.log("atomic availability update");
  const TOWER = id();
  const MIX = id();
  const PID = id();
  fake.seed({
    _id: PID,
    ownerId: OWNER,
    towers: [
      {
        _id: TOWER,
        availableUnits: 1,
        unitMix: [{ _id: MIX, totalUnits: 2, availableUnits: 1 }],
      },
    ],
    inventory: { totalUnits: 2, availableUnits: 1 },
  });
  const patch = (body, org = builder, user = OWNER) =>
    call(controller.updateUnitAvailability, {
      org,
      user: { id: user },
      query: {},
      params: { id: PID, towerId: TOWER, mixId: MIX },
      body,
    });
  const doc = () => fake.docs.find((d) => d._id === PID);
  const count = () => doc().towers[0].unitMix[0].availableUnits;

  await t("cannot go below 0 or above total", async () => {
    assert.strictEqual((await patch({ delta: 5 })).err.statusCode, 400);
    assert.strictEqual((await patch({ delta: -2 })).err.statusCode, 400);
    assert.strictEqual(
      (await patch({ availableUnits: 3 })).err.statusCode,
      400,
    );
    assert.strictEqual(count(), 1);
  });
  await t(
    "-1 updates unit, tower and property totals + timestamp + audit",
    async () => {
      const r = await patch({ delta: -1 });
      assert.ok(r.body, r.err?.message);
      assert.strictEqual(count(), 0);
      assert.strictEqual(doc().towers[0].availableUnits, 0);
      assert.strictEqual(doc().inventory.availableUnits, 0);
      assert.ok(doc().inventory.updatedAt);
      assert.strictEqual(audit.docs[0].action, "property.availability");
    },
  );
  await t("two parallel -1 on the last flat: only one wins", async () => {
    await patch({ availableUnits: 1 });
    const results = await Promise.all([
      patch({ delta: -1 }),
      patch({ delta: -1 }),
    ]);
    assert.strictEqual(results.filter((r) => r.body).length, 1);
    assert.strictEqual(count(), 0);
  });
  await t("broker gets 403, another owner gets 404", async () => {
    const broker = await patch({ delta: 1 }, { businessType: "broker" });
    assert.strictEqual(broker.err.statusCode, 403);
    assert.strictEqual(
      (await patch({ delta: 1 }, builder, id())).err.statusCode,
      404,
    );
  });

  console.log("AI");
  await t("matcher hides only fully sold-out tracked inventory", async () => {
    fake.docs.length = 0;
    const base = { ownerId: OWNER, isActive: true, availability: "available" };
    fake.seed({
      ...base,
      projectName: "Sold",
      inventory: { totalUnits: 5, availableUnits: 0 },
    });
    fake.seed({
      ...base,
      projectName: "Open",
      inventory: { totalUnits: 5, availableUnits: 1 },
    });
    fake.seed({ ...base, projectName: "Legacy" });
    // the fake has no $nin, and the matcher only needs the list back
    Property.find = () => ({
      limit: () => ({ lean: async () => fake.docs }),
    });
    const { matchProperties } = R("src/services/ai/propertyMatcher");
    const names = (await matchProperties({ query: "all projects" })).map(
      (p) => p.projectName,
    );
    assert.ok(!names.includes("Sold"), names.join());
    assert.ok(names.includes("Open") && names.includes("Legacy"), names.join());
  });
  await t("prompt has status and date, never exact counts", () => {
    const { buildSystemInstruction } = R("src/services/ai/promptBuilder");
    const text = buildSystemInstruction({
      matchedProperties: [
        {
          projectName: "P",
          inventory: { updatedAt: new Date() },
          towers: [
            {
              name: "A",
              ratePerSqft: 5000,
              unitMix: [unit({ totalUnits: 4737, availableUnits: 1313 })],
            },
          ],
        },
      ],
    });
    assert.ok(text.includes("status: available"));
    assert.ok(text.includes("Inventory last updated"));
    assert.ok(!text.includes("4737") && !text.includes("1313"));
  });

  console.log(`\n${passed} passed${failed ? `, ${failed} FAILED` : ""}`);
  process.exit(failed ? 1 : 0);
})();
