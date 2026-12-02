/* eslint-disable no-console */
/**
 * AE real-estate smoke test (additive) — NO database, nakli data.
 *   node test/ae-realestate.smoke.js      (ya: npm run test:ae-realestate)
 *
 * Covers: portal email parsing (UAE: propertyfinder / bayut / dubizzle; India 99acres / MagicBricks /
 * Housing output same), Gmail forwarding confirmation, adGuard (permit missing / expired / ok),
 * AE prompt section, listing-reference match.
 * Fixtures: test/fixtures/portal-emails/*.json  ({ input, expected }). Sab data nakli hai.
 * Legal logic: verify with local counsel.
 */
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const Module = require("module");

const ROOT = path.resolve(__dirname, "..");
process.chdir(ROOT);
const R = (p) => require(path.join(ROOT, "src", p));

let passed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    console.error(`  ✗ ${name}\n`, err);
    process.exitCode = 1;
  }
}

// ADGUARD_ENFORCE ko test ke andar set karo, baad me purani value wapas.
async function withEnforce(value, fn) {
  const old = process.env.ADGUARD_ENFORCE;
  if (value === undefined) delete process.env.ADGUARD_ENFORCE;
  else process.env.ADGUARD_ENFORCE = value;
  try {
    await fn();
  } finally {
    if (old === undefined) delete process.env.ADGUARD_ENFORCE;
    else process.env.ADGUARD_ENFORCE = old;
  }
}

(async () => {
  // ---------- 1) Portal email fixtures ----------
  console.log("\nPortal emails");
  const { parsePortalEmail } = R("services/leads/portalParsers");
  const dir = path.join(__dirname, "fixtures", "portal-emails");
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort();
  assert.ok(
    files.length >= 7,
    "fixtures missing in test/fixtures/portal-emails",
  );
  for (const f of files) {
    const fx = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
    await test(f.replace(".json", ""), () => {
      assert.deepStrictEqual(parsePortalEmail(fx.input), fx.expected);
    });
  }

  await test("India portals: listingRef / agent keys nahi aati", () => {
    for (const f of files.filter((n) => n.startsWith("in-"))) {
      const out = parsePortalEmail(
        JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")).input,
      );
      assert.ok(!("listingRef" in out) && !("agent" in out), f);
    }
  });

  await test("UAE landline lead ka phone null (WhatsApp ke liye mobile chahiye)", () => {
    const out = parsePortalEmail({
      from: "a@bayut.com",
      subject: "s",
      text: "Name: T\nPhone: +971 4 123 4567",
    });
    assert.strictEqual(out.phone, null);
  });

  // ---------- 2) adGuard ----------
  console.log("\nadGuard");
  const adGuard = R("services/compliance/adGuard");
  const AE = { country: "AE" };
  const IN = { country: "IN" };
  const okProp = {
    projectName: "Test Tower",
    permitNumber: "TEST-0001",
    permitExpiry: "2099-12-31",
  };
  const missing = { projectName: "Test Tower", permitNumber: "" };
  const expired = {
    projectName: "Test Tower",
    permitNumber: "TEST-0002",
    permitExpiry: "2020-01-01",
  };

  await test("permit ok => block nahi", () =>
    withEnforce("true", () => {
      const r = adGuard.checkProperty({ property: okProp, org: AE });
      assert.strictEqual(r.wouldBlock, false);
      assert.strictEqual(r.allowed, true);
    }));

  await test("permit number bina expiry => ok maana jaata hai", () =>
    withEnforce("true", () => {
      const r = adGuard.checkProperty({
        property: { permitNumber: "TEST-0003" },
        org: AE,
      });
      assert.strictEqual(r.allowed, true);
    }));

  await test("permit missing + ENFORCE=true => block (permit_missing)", () =>
    withEnforce("true", () => {
      const r = adGuard.checkProperty({ property: missing, org: AE });
      assert.strictEqual(r.allowed, false);
      assert.strictEqual(r.code, "permit_missing");
    }));

  await test("permit expired + ENFORCE=true => block (permit_expired)", () =>
    withEnforce("true", () => {
      const r = adGuard.checkProperty({ property: expired, org: AE });
      assert.strictEqual(r.allowed, false);
      assert.strictEqual(r.code, "permit_expired");
    }));

  await test("ENFORCE off (default) => allowed, par wouldBlock true", () =>
    withEnforce(undefined, () => {
      for (const p of [missing, expired]) {
        const r = adGuard.checkProperty({ property: p, org: AE });
        assert.strictEqual(r.allowed, true);
        assert.strictEqual(r.wouldBlock, true);
      }
    }));

  await test("India org => guard lagta hi nahi", () =>
    withEnforce("true", () => {
      const r = adGuard.checkProperty({ property: missing, org: IN });
      assert.strictEqual(r.applies, false);
      assert.strictEqual(r.allowed, true);
    }));

  await test("filterProperties: enforce par bina permit wali bahar", () =>
    withEnforce("true", () => {
      const r = adGuard.filterProperties({
        properties: [okProp, missing, expired],
        org: AE,
      });
      assert.strictEqual(r.allowed.length, 1);
      assert.strictEqual(r.blocked.length, 2);
    }));

  await test("agent handoff text: English default, Arabic on request", () => {
    assert.ok(/agents will share/i.test(adGuard.agentHandoffText("English")));
    assert.ok(/[\u0600-\u06FF]/.test(adGuard.agentHandoffText("ar")));
  });

  // ---------- 3) AE prompt section ----------
  console.log("\nAE prompt");
  const { aeInstruction } = R("services/compliance/aePrompt");
  await test("India => khaali string", () => {
    assert.strictEqual(aeInstruction({ org: IN, properties: [okProp] }), "");
  });
  await test("AE => escrow + permit number + language", () => {
    const t = aeInstruction({ org: AE, properties: [okProp] });
    assert.ok(/escrow/i.test(t));
    assert.ok(t.includes("Test Tower: TEST-0001"));
    assert.ok(/Arabic/.test(t));
  });

  // ---------- 4) Listing reference match (Property stub) ----------
  console.log("\nListing reference");
  let lastQuery = null;
  const origLoad = Module._load;
  Module._load = function (request, ...rest) {
    if (/models\/Property$/.test(request)) {
      return {
        findOne(q) {
          lastQuery = q;
          return {
            select: () => ({
              lean: async () => ({ _id: "p1", projectName: "Test Tower" }),
            }),
          };
        },
      };
    }
    if (/utils\/logger$/.test(request))
      return { info() {}, warn() {}, error() {} };
    return origLoad.call(this, request, ...rest);
  };
  let findByListingRef;
  try {
    ({ findByListingRef } = R("services/leads/portalPropertyMatch"));
  } finally {
    Module._load = origLoad;
  }
  const aeOrg = { country: "AE", ownerUserId: "u1" };
  await test("AE + bayut + ref => property milti hai", async () => {
    const p = await findByListingRef({
      org: aeOrg,
      source: "bayut",
      listingRef: "BAY-TEST-2002",
    });
    assert.strictEqual(p.projectName, "Test Tower");
    assert.strictEqual(lastQuery.portalRefs.$elemMatch.portal, "bayut");
    assert.ok(lastQuery.portalRefs.$elemMatch.ref.test("bay-test-2002"));
  });
  await test("India org / India portal / khaali ref => null, DB query nahi", async () => {
    lastQuery = null;
    assert.strictEqual(
      await findByListingRef({
        org: { country: "IN", ownerUserId: "u1" },
        source: "bayut",
        listingRef: "X1",
      }),
      null,
    );
    assert.strictEqual(
      await findByListingRef({
        org: aeOrg,
        source: "99acres",
        listingRef: "X1",
      }),
      null,
    );
    assert.strictEqual(
      await findByListingRef({ org: aeOrg, source: "bayut", listingRef: "" }),
      null,
    );
    assert.strictEqual(lastQuery, null);
  });

  console.log(`\n${passed} passed${process.exitCode ? " — some FAILED" : ""}`);
})();
