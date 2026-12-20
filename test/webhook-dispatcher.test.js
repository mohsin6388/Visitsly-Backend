/**
 * Webhook dispatcher tests - no database needed.
 *   node --test test/webhook-dispatcher.test.js
 */
process.env.SAAS_MODE = "true";
const test = require("node:test");
const assert = require("node:assert");
const http = require("http");
const crypto = require("crypto");

const env = require("../src/config/env");
const ownership = require("../src/services/whatsapp/webhookOwnership");
const forwarder = require("../src/services/whatsapp/bulkAutopilotForwarder");
const dispatch = require("../src/middlewares/dispatchWhatsappWebhook");
const verifyInternalSignature = require("../src/middlewares/verifyInternalSignature");

const { OWNER } = ownership;
const VIS_PN = "1000000000001";
const BA_PN = "2000000000002";
const VIS_WABA = "3000000000003";
const BA_WABA = "4000000000004";
const SECRET = "x".repeat(40);

// Fake resolver standing in for the Organization / registry lookups.
// Mirrors the real priority: phone number first, then WABA; Visitsly before BulkAutopilot.
const resolve = async ({ phoneNumberId, wabaId }) => {
  if (phoneNumberId === VIS_PN) return OWNER.VISITSLY;
  if (phoneNumberId === BA_PN) return OWNER.BULKAUTOPILOT;
  if (wabaId === VIS_WABA) return OWNER.VISITSLY;
  if (wabaId === BA_WABA) return OWNER.BULKAUTOPILOT;
  return OWNER.UNMATCHED;
};

const msgChange = (pn, id) => ({
  field: "messages",
  value: {
    messaging_product: "whatsapp",
    metadata: { display_phone_number: "15550000000", phone_number_id: pn },
    messages: [
      { from: "919876543210", id, type: "text", text: { body: "hi" } },
    ],
  },
});
const statusChange = (pn, id, status) => ({
  field: "messages",
  value: { metadata: { phone_number_id: pn }, statuses: [{ id, status }] },
});

function payload(entries) {
  return { object: "whatsapp_business_account", entry: entries };
}

test("mixed payload is split: every change goes to exactly one product", async () => {
  const p = payload([
    {
      id: VIS_WABA,
      time: 1,
      changes: [
        msgChange(VIS_PN, "wamid.V1"),
        statusChange(BA_PN, "wamid.B1", "delivered"),
      ],
    },
    {
      id: BA_WABA,
      time: 2,
      changes: [
        {
          field: "message_template_status_update",
          value: { event: "APPROVED", message_template_id: 9 },
        },
        statusChange(BA_PN, "wamid.B2", "read"),
      ],
    },
  ]);
  const { visitsly, forwards } = await dispatch.splitPayload(p, resolve);

  assert.strictEqual(forwards.length, 3);
  assert.strictEqual(visitsly.entry.length, 1);
  assert.strictEqual(visitsly.entry[0].id, VIS_WABA);
  assert.strictEqual(visitsly.entry[0].changes.length, 1);
  assert.strictEqual(
    visitsly.entry[0].changes[0].value.messages[0].id,
    "wamid.V1",
  );

  // Each forwarded body keeps the Meta envelope and carries exactly one change.
  for (const f of forwards) {
    const b = JSON.parse(f.body);
    assert.strictEqual(b.object, "whatsapp_business_account");
    assert.strictEqual(b.entry.length, 1);
    assert.strictEqual(b.entry[0].changes.length, 1);
    assert.ok(b.entry[0].id && b.entry[0].time);
    assert.ok(
      !f.body.includes("wamid.V1"),
      "Visitsly event leaked into the BulkAutopilot body",
    );
  }
  // WABA-level event (no phone_number_id) was routed by WABA id.
  assert.ok(
    forwards.some(
      (f) =>
        f.meta.field === "message_template_status_update" &&
        f.meta.wabaId === BA_WABA,
    ),
  );
});

test("a payload with nothing for BulkAutopilot is passed on untouched (same object)", async () => {
  const p = payload([
    { id: VIS_WABA, time: 1, changes: [msgChange(VIS_PN, "wamid.V2")] },
  ]);
  const { visitsly, forwards } = await dispatch.splitPayload(p, resolve);
  assert.strictEqual(forwards.length, 0);
  assert.strictEqual(visitsly, p);
});

test("a payload that is entirely BulkAutopilot leaves nothing for Visitsly", async () => {
  const p = payload([
    { id: BA_WABA, time: 1, changes: [msgChange(BA_PN, "wamid.B3")] },
  ]);
  const { visitsly, forwards } = await dispatch.splitPayload(p, resolve);
  assert.strictEqual(visitsly, null);
  assert.strictEqual(forwards.length, 1);
});

test("event keys are stable across Meta retries and unique per event", async () => {
  const build = () =>
    payload([
      {
        id: BA_WABA,
        time: 1,
        changes: [msgChange(BA_PN, "wamid.B4"), msgChange(BA_PN, "wamid.B5")],
      },
    ]);
  const a = (await dispatch.splitPayload(build(), resolve)).forwards.map(
    (f) => f.eventKey,
  );
  const b = (await dispatch.splitPayload(build(), resolve)).forwards.map(
    (f) => f.eventKey,
  );
  assert.deepStrictEqual(a, b);
  assert.notStrictEqual(a[0], a[1]);
});

test("unmatched numbers stay with Visitsly unless BULKAUTOPILOT_FORWARD_UNMATCHED is on", async () => {
  const mk = () =>
    payload([
      {
        id: "999999999",
        time: 1,
        changes: [msgChange("888888888", "wamid.U1")],
      },
    ]);
  const strict = await dispatch.splitPayload(mk(), resolve, {
    forwardUnmatched: false,
  });
  assert.strictEqual(strict.forwards.length, 0);
  const loose = await dispatch.splitPayload(mk(), resolve, {
    forwardUnmatched: true,
  });
  assert.strictEqual(loose.forwards.length, 1);
  assert.strictEqual(loose.visitsly, null);
});

test("entries with an unexpected shape stay on the legacy Visitsly path", async () => {
  const p = payload([
    { id: VIS_WABA, time: 1 },
    { id: BA_WABA, time: 2, changes: [msgChange(BA_PN, "wamid.B6")] },
  ]);
  const { visitsly, forwards } = await dispatch.splitPayload(p, resolve);
  assert.strictEqual(forwards.length, 1);
  assert.strictEqual(visitsly.entry.length, 1);
  assert.strictEqual(visitsly.entry[0].id, VIS_WABA);
});

// ---- middleware behaviour with stubs --------------------------------------
function runMiddleware(body, { enabled = true } = {}) {
  const saved = {
    cfg: { ...env.bulkAutopilot },
    resolveOwner: ownership.resolveOwner,
    enqueue: forwarder.enqueue,
    deliverSoon: forwarder.deliverSoon,
  };
  Object.assign(env.bulkAutopilot, {
    enabled,
    webhookUrl: "http://127.0.0.1:9/x",
    forwardSecret: SECRET,
    forwardUnmatched: false,
  });
  ownership.resolveOwner = resolve;
  const enqueued = [];
  forwarder.deliverSoon = () => {};
  const restore = () => {
    Object.assign(env.bulkAutopilot, saved.cfg);
    ownership.resolveOwner = saved.resolveOwner;
    forwarder.enqueue = saved.enqueue;
    forwarder.deliverSoon = saved.deliverSoon;
  };
  return {
    enqueued,
    setEnqueue(fn) {
      forwarder.enqueue = fn;
    },
    async run() {
      if (forwarder.enqueue === saved.enqueue) {
        forwarder.enqueue = async (items) => {
          enqueued.push(...items);
          return { created: items.map((_, i) => String(i)), duplicates: 0 };
        };
      }
      const req = { body, rawBody: Buffer.from(JSON.stringify(body)) };
      const out = { status: null, nextCalled: false, json: null };
      const res = {
        status(c) {
          out.status = c;
          return this;
        },
        json(j) {
          out.json = j;
          return this;
        },
        sendStatus(c) {
          out.status = c;
        },
      };
      await dispatch(req, res, () => {
        out.nextCalled = true;
      });
      restore();
      return { req, out };
    },
  };
}

test("middleware: disabled = exact legacy pass-through", async () => {
  const body = payload([
    { id: BA_WABA, time: 1, changes: [msgChange(BA_PN, "wamid.M0")] },
  ]);
  const h = runMiddleware(body, { enabled: false });
  const { req, out } = await h.run();
  assert.ok(out.nextCalled);
  assert.strictEqual(req.body, body);
  assert.strictEqual(h.enqueued.length, 0);
});

test("middleware: mixed payload -> BulkAutopilot enqueued, req.body trimmed to Visitsly, next() called", async () => {
  const body = payload([
    { id: VIS_WABA, time: 1, changes: [msgChange(VIS_PN, "wamid.M1")] },
    { id: BA_WABA, time: 2, changes: [msgChange(BA_PN, "wamid.M2")] },
  ]);
  const h = runMiddleware(body);
  const { req, out } = await h.run();
  assert.ok(out.nextCalled);
  assert.strictEqual(h.enqueued.length, 1);
  assert.strictEqual(req.body.entry.length, 1);
  assert.strictEqual(
    req.body.entry[0].changes[0].value.messages[0].id,
    "wamid.M1",
  );
});

test("middleware: all-BulkAutopilot payload is acknowledged and NOT passed to Visitsly", async () => {
  const body = payload([
    { id: BA_WABA, time: 1, changes: [msgChange(BA_PN, "wamid.M3")] },
  ]);
  const h = runMiddleware(body);
  const { out } = await h.run();
  assert.strictEqual(out.nextCalled, false);
  assert.strictEqual(out.status, 200);
  assert.strictEqual(h.enqueued.length, 1);
});

test("middleware: if the outbox write fails Meta gets 503 and nothing is processed", async () => {
  const body = payload([
    { id: VIS_WABA, time: 1, changes: [msgChange(VIS_PN, "wamid.M4")] },
    { id: BA_WABA, time: 2, changes: [msgChange(BA_PN, "wamid.M5")] },
  ]);
  const h = runMiddleware(body);
  h.setEnqueue(async () => {
    throw new Error("mongo down");
  });
  const { out } = await h.run();
  assert.strictEqual(out.status, 503);
  assert.strictEqual(out.nextCalled, false);
});

test("middleware: non-WhatsApp payloads pass through", async () => {
  const body = { object: "page", entry: [] };
  const h = runMiddleware(body);
  const { out } = await h.run();
  assert.ok(out.nextCalled);
});

// ---- signed delivery over real HTTP ---------------------------------------
function withServer(handler) {
  return new Promise((resolveStart) => {
    const seen = [];
    const srv = http.createServer((req, res) => {
      let data = "";
      req.on("data", (d) => (data += d));
      req.on("end", () => {
        seen.push({ headers: req.headers, body: data });
        handler(req, res, seen.length);
      });
    });
    srv.listen(0, "127.0.0.1", () =>
      resolveStart({
        srv,
        seen,
        url: `http://127.0.0.1:${srv.address().port}/hook`,
      }),
    );
  });
}

test("delivery is HMAC-signed over timestamp.eventId.body and the body is sent byte-for-byte", async () => {
  const { srv, seen, url } = await withServer((req, res) =>
    res.writeHead(200).end("ok"),
  );
  const saved = { ...env.bulkAutopilot };
  Object.assign(env.bulkAutopilot, {
    webhookUrl: url,
    forwardSecret: SECRET,
    timeoutMs: 3000,
  });
  try {
    const body = JSON.stringify({
      object: "whatsapp_business_account",
      entry: [{ id: BA_WABA, changes: [msgChange(BA_PN, "wamid.S1")] }],
    });
    const r = await forwarder._internals.send({
      eventKey: "ba:abc",
      body,
      attempts: 2,
    });
    assert.strictEqual(r.ok, true);
    const h = seen[0].headers;
    assert.strictEqual(seen[0].body, body);
    assert.strictEqual(h["x-visitsly-event-id"], "ba:abc");
    assert.strictEqual(h["x-visitsly-delivery-attempt"], "2");
    const expected =
      "sha256=" +
      crypto
        .createHmac("sha256", SECRET)
        .update(`${h["x-visitsly-timestamp"]}.ba:abc.${body}`)
        .digest("hex");
    assert.strictEqual(h["x-visitsly-signature"], expected);
    assert.ok(!JSON.stringify(h).includes(SECRET), "secret must never be sent");
  } finally {
    Object.assign(env.bulkAutopilot, saved);
    srv.close();
  }
});

test("delivery outcomes: 5xx retryable, 400 permanent, redirect not followed, timeout retryable", async () => {
  const saved = { ...env.bulkAutopilot };
  const run = async (handler, timeoutMs = 3000) => {
    const { srv, url } = await withServer(handler);
    Object.assign(env.bulkAutopilot, {
      webhookUrl: url,
      forwardSecret: SECRET,
      timeoutMs,
    });
    try {
      return await forwarder._internals.send({
        eventKey: "ba:t",
        body: "{}",
        attempts: 1,
      });
    } finally {
      srv.closeAllConnections?.();
      srv.close();
    }
  };
  try {
    assert.deepStrictEqual(
      (await run((q, s) => s.writeHead(503).end())).retryable,
      true,
    );
    assert.deepStrictEqual(
      (await run((q, s) => s.writeHead(400).end())).retryable,
      false,
    );
    const redirect = await run((q, s) =>
      s.writeHead(302, { Location: "http://evil.example/" }).end(),
    );
    assert.strictEqual(redirect.ok, false);
    const slow = await run(() => {}, 1000); // never answers
    assert.strictEqual(slow.ok, false);
    assert.strictEqual(slow.retryable, true);
  } finally {
    Object.assign(env.bulkAutopilot, saved);
  }
});

test("backoff grows and is capped", () => {
  const { backoffMs } = forwarder._internals;
  assert.ok(backoffMs(1) < backoffMs(4));
  assert.ok(backoffMs(99) <= 3 * 3600e3 * 1.16);
});

test("configProblem reports missing / weak configuration", () => {
  const saved = { ...env.bulkAutopilot };
  try {
    Object.assign(env.bulkAutopilot, {
      enabled: true,
      webhookUrl: "",
      forwardSecret: SECRET,
    });
    assert.match(forwarder.configProblem(), /WEBHOOK_URL/);
    Object.assign(env.bulkAutopilot, {
      webhookUrl: "http://127.0.0.1:5100/x",
      forwardSecret: "short",
    });
    assert.match(forwarder.configProblem(), /FORWARD_SECRET/);
    Object.assign(env.bulkAutopilot, { forwardSecret: SECRET });
    assert.strictEqual(forwarder.configProblem(), null);
  } finally {
    Object.assign(env.bulkAutopilot, saved);
  }
});

// ---- registry endpoint authentication --------------------------------------
function callAuth({
  secret,
  method = "POST",
  url = "/api/internal/bulkautopilot/routes",
  body = '{"wabaId":"123456"}',
  tsOffset = 0,
  tamper = false,
  badSig = false,
}) {
  const saved = env.bulkAutopilot.registrySecret;
  env.bulkAutopilot.registrySecret = secret;
  const ts = String(Math.floor(Date.now() / 1000) + tsOffset);
  const signed = verifyInternalSignature.expectedSignature(
    SECRET,
    ts,
    method,
    url,
    body,
  );
  const headers = {
    "x-bulkautopilot-timestamp": ts,
    "x-bulkautopilot-signature": badSig ? "sha256=" + "0".repeat(64) : signed,
  };
  const req = {
    method,
    originalUrl: url + "?x=1",
    rawBody: Buffer.from(tamper ? body + " " : body),
    get: (h) => headers[h.toLowerCase()],
  };
  const out = { status: null, next: false };
  verifyInternalSignature(
    req,
    { sendStatus: (c) => (out.status = c) },
    () => (out.next = true),
  );
  env.bulkAutopilot.registrySecret = saved;
  return out;
}

test("registry auth: valid signature passes; tampered / expired / wrong / no secret are refused", () => {
  assert.strictEqual(callAuth({ secret: SECRET }).next, true);
  assert.strictEqual(callAuth({ secret: SECRET, tamper: true }).status, 401);
  assert.strictEqual(callAuth({ secret: SECRET, tsOffset: -3600 }).status, 401);
  assert.strictEqual(callAuth({ secret: SECRET, badSig: true }).status, 401);
  assert.strictEqual(callAuth({ secret: "y".repeat(40) }).status, 401);
  assert.strictEqual(callAuth({ secret: null }).status, 404);
});
