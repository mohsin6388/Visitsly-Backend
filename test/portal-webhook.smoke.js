/* eslint-disable no-console */
/**
 * Dubai portal webhook smoke test (additive) — NO database, nakli data.
 *   node test/portal-webhook.smoke.js
 *
 * Covers: galat / missing secret reject, sahi secret accept (X-Visitsly-Secret aur Bearer),
 * India org par endpoint hai hi nahi (404), unknown portal 404, suspended org 403,
 * secret rotate karne par purana secret band, DB me secret ka hash (asli secret nahi),
 * idempotency (same payload dobara -> duplicate), batch limit 50, failure par 500.
 *
 * NOTE: leadCapture module yahan nakli (stub) hai. Stub wahi rule follow karta hai jo asli
 * captureLead me hai (externalId pehle dekha ja chuka ho -> reason "duplicate_event").
 * Asli captureLead ka DB-level dedupe is test me nahi chalta.
 */
const path = require("path");
const assert = require("assert");

const ROOT = path.resolve(__dirname, "..");
process.chdir(ROOT);
process.env.SAAS_MODE = "true";
const R = (p) => require(path.join(ROOT, "src", p));
const mongoose = require("mongoose");
mongoose.set("bufferCommands", false);

const { createFake } = require("./helpers/fakeMongo");
const Organization = R("models/Organization");
const orgsDb = createFake();
orgsDb.install(Organization);

const AE_KEY = "a".repeat(24);
const IN_KEY = "b".repeat(24);
const SUSP_KEY = "c".repeat(24);
const aeOrg = orgsDb.seed({
  _id: "org_ae",
  country: "AE",
  status: "active",
  ownerUserId: "u1",
  leadCapture: { key: AE_KEY },
});
orgsDb.seed({
  _id: "org_in",
  country: "IN",
  status: "active",
  ownerUserId: "u2",
  leadCapture: { key: IN_KEY },
});
orgsDb.seed({
  _id: "org_susp",
  country: "AE",
  status: "suspended",
  ownerUserId: "u3",
  leadCapture: { key: SUSP_KEY },
});

// ---- leadCapture stub (controller require karne se PEHLE) ----
const captured = []; // captureLead ko jo input mila
const seenExternal = new Set();
let failNext = false;
const stub = {
  orgByCaptureKey: async (key) => {
    const o = orgsDb.docs.find(
      (d) => d.leadCapture && d.leadCapture.key === key,
    );
    return o ? { ...o } : null;
  },
  ensureCaptureKey: async () => AE_KEY,
  captureLead: async (input) => {
    if (failNext) {
      failNext = false;
      throw new Error("boom");
    }
    captured.push(input);
    if (!input.phone && !input.email)
      return { lead: null, created: false, reason: "no_contact" };
    if (input.externalId) {
      if (seenExternal.has(input.externalId))
        return {
          lead: { _id: "l1" },
          created: false,
          reason: "duplicate_event",
        };
      seenExternal.add(input.externalId);
    }
    return { lead: { _id: `l${captured.length}` }, created: true };
  },
};
const lcPath = require.resolve(
  path.join(ROOT, "src/services/leads/leadCapture"),
);
require.cache[lcPath] = {
  id: lcPath,
  filename: lcPath,
  loaded: true,
  exports: stub,
};

const ctrl = R("controllers/portalWebhookController");
const secrets = R("services/leads/portalWebhookSecret");

// ---- fake req/res ----
function call({
  key = AE_KEY,
  portal = "bayut",
  headers = {},
  body = {},
} = {}) {
  const h = Object.fromEntries(
    Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]),
  );
  const req = {
    params: { key, portal },
    body,
    get: (n) => h[String(n).toLowerCase()],
  };
  return new Promise((resolve) => {
    const res = {
      statusCode: 200,
      status(c) {
        this.statusCode = c;
        return this;
      },
      json(b) {
        resolve({ status: this.statusCode, body: b });
        return this;
      },
    };
    ctrl.receive(req, res, (err) =>
      resolve({ status: err ? err.statusCode || 500 : 200, error: err }),
    );
  });
}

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

const lead = (extra = {}) => ({
  id: "PF-1001",
  name: "Test Buyer",
  phone: "+971500000001",
  message: "Interested",
  ...extra,
});

(async () => {
  console.log("\nPortal webhook");
  const SECRET = await secrets.rotate(aeOrg._id);

  await test("secret ban gaya: pwh_ prefix, DB me sirf hash", () => {
    assert.ok(/^pwh_[a-f0-9]{48}$/.test(SECRET));
    const doc = orgsDb.docs.find((d) => d._id === "org_ae");
    assert.ok(doc.leadCapture.portalSecretHash);
    assert.ok(
      !JSON.stringify(doc).includes(SECRET),
      "asli secret DB me nahi hona chahiye",
    );
    assert.strictEqual(doc.leadCapture.portalSecretLast4, SECRET.slice(-4));
  });

  await test("galat secret -> 401, lead nahi bani", async () => {
    const n = captured.length;
    const r = await call({
      headers: { "X-Visitsly-Secret": "pwh_wrong" },
      body: lead(),
    });
    assert.strictEqual(r.status, 401);
    assert.strictEqual(captured.length, n);
  });

  await test("secret header hi nahi -> 401", async () => {
    const r = await call({ body: lead() });
    assert.strictEqual(r.status, 401);
  });

  await test("sahi secret (X-Visitsly-Secret) -> 200, lead bani", async () => {
    const r = await call({
      headers: { "X-Visitsly-Secret": SECRET },
      body: lead(),
    });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.data.created, 1);
    assert.strictEqual(r.body.data.duplicate, 0);
    const last = captured[captured.length - 1];
    assert.strictEqual(last.source, "bayut");
    assert.ok(
      /^bayut:[a-z]+:PF-1001$/.test(last.externalId),
      `externalId: ${last.externalId}`,
    );
  });

  await test("sahi secret (Authorization: Bearer) bhi chalta hai", async () => {
    const r = await call({
      portal: "propertyfinder",
      headers: { Authorization: `Bearer ${SECRET}` },
      body: lead({ id: "PF-2002", phone: "+971500000002" }),
    });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.data.created, 1);
  });

  await test("idempotency: same payload dobara -> duplicate, created 0", async () => {
    const h = { "X-Visitsly-Secret": SECRET };
    const first = await call({
      headers: h,
      body: lead({ id: "PF-3003", phone: "+971500000003" }),
    });
    assert.strictEqual(first.body.data.created, 1);
    const again = await call({
      headers: h,
      body: lead({ id: "PF-3003", phone: "+971500000003" }),
    });
    assert.strictEqual(again.status, 200);
    assert.strictEqual(again.body.data.created, 0);
    assert.strictEqual(again.body.data.duplicate, 1);
  });

  await test("idempotency: id na ho par time ho -> hash se same externalId", async () => {
    const h = { "X-Visitsly-Secret": SECRET };
    const body = {
      name: "No Id",
      phone: "+971500000004",
      message: "hi",
      created_at: "2026-03-01T10:00:00Z",
    };
    const a = await call({ headers: h, body });
    const idA = captured[captured.length - 1].externalId;
    const b = await call({ headers: h, body });
    assert.ok(idA && idA.startsWith("bayut:h:"), `externalId mila: ${idA}`);
    assert.strictEqual(captured[captured.length - 1].externalId, idA);
    assert.strictEqual(a.body.data.created, 1);
    assert.strictEqual(b.body.data.duplicate, 1);
  });

  await test("batch: ek hi id do baar -> created 1, duplicate 1", async () => {
    const h = { "X-Visitsly-Secret": SECRET };
    const r = await call({
      headers: h,
      body: [
        lead({ id: "PF-4004", phone: "+971500000005" }),
        lead({ id: "PF-4004", phone: "+971500000005" }),
      ],
    });
    assert.strictEqual(r.body.data.received, 2);
    assert.strictEqual(r.body.data.created, 1);
    assert.strictEqual(r.body.data.duplicate, 1);
  });

  await test("batch 50 se zyada -> sirf 50 process", async () => {
    const h = { "X-Visitsly-Secret": SECRET };
    const many = Array.from({ length: 60 }, (_, i) =>
      lead({ id: `BULK-${i}`, phone: `+9715000${String(1000 + i)}` }),
    );
    const r = await call({ headers: h, body: many });
    assert.strictEqual(r.body.data.received, 50);
  });

  await test("phone/email dono nahi -> skipped, 200", async () => {
    const r = await call({
      headers: { "X-Visitsly-Secret": SECRET },
      body: { id: "X-1", name: "No Contact" },
    });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.data.skipped, 1);
  });

  await test("captureLead fail -> 500 (portal retry karega)", async () => {
    failNext = true;
    const r = await call({
      headers: { "X-Visitsly-Secret": SECRET },
      body: lead({ id: "F-1", phone: "+971500000099" }),
    });
    assert.strictEqual(r.status, 500);
    assert.strictEqual(r.body.failed, 1);
  });

  await test("India org par endpoint nahi: 404 (secret ki parwah kiye bina)", async () => {
    const r = await call({
      key: IN_KEY,
      headers: { "X-Visitsly-Secret": SECRET },
      body: lead(),
    });
    assert.strictEqual(r.status, 404);
  });

  await test("galat portal naam -> 404", async () => {
    const r = await call({
      portal: "99acres",
      headers: { "X-Visitsly-Secret": SECRET },
      body: lead(),
    });
    assert.strictEqual(r.status, 404);
  });

  await test("galat / chhota capture key -> 404", async () => {
    const r = await call({
      key: "xyz",
      headers: { "X-Visitsly-Secret": SECRET },
      body: lead(),
    });
    assert.strictEqual(r.status, 404);
  });

  await test("suspended AE org -> 403", async () => {
    const r = await call({
      key: SUSP_KEY,
      headers: { "X-Visitsly-Secret": SECRET },
      body: lead(),
    });
    assert.strictEqual(r.status, 403);
  });

  await test("rotate ke baad purana secret band, naya chalta hai", async () => {
    const fresh = await secrets.rotate(aeOrg._id);
    assert.notStrictEqual(fresh, SECRET);
    const old = await call({
      headers: { "X-Visitsly-Secret": SECRET },
      body: lead({ id: "R-1", phone: "+971500000111" }),
    });
    assert.strictEqual(old.status, 401);
    const ok = await call({
      headers: { "X-Visitsly-Secret": fresh },
      body: lead({ id: "R-2", phone: "+971500000112" }),
    });
    assert.strictEqual(ok.status, 200);
  });

  console.log(
    `\n${passed} passed${process.exitCode ? ", FAILURES above" : ""}`,
  );
})();
