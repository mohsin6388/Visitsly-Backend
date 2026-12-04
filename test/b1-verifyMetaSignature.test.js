const test = require("node:test");
const assert = require("node:assert");
const crypto = require("crypto");
const env = require("../src/config/env");
const verifyMetaSignature = require("../src/middlewares/verifyMetaSignature");

function run({
  nodeEnv,
  strict,
  secret,
  signature,
  rawBody = Buffer.from("{}"),
}) {
  const saved = {
    NODE_ENV: process.env.NODE_ENV,
    STRICT: process.env.STRICT_PROD_ENV,
    secret: env.platformMeta.appSecret,
  };
  process.env.NODE_ENV = nodeEnv;
  if (strict === undefined) delete process.env.STRICT_PROD_ENV;
  else process.env.STRICT_PROD_ENV = strict;
  env.platformMeta.appSecret = secret || null;

  const result = { nextCalled: false, status: null };
  const req = { get: () => signature, rawBody };
  const res = {
    sendStatus(code) {
      result.status = code;
    },
  };
  try {
    verifyMetaSignature(req, res, () => {
      result.nextCalled = true;
    });
  } finally {
    process.env.NODE_ENV = saved.NODE_ENV;
    if (saved.STRICT === undefined) delete process.env.STRICT_PROD_ENV;
    else process.env.STRICT_PROD_ENV = saved.STRICT;
    env.platformMeta.appSecret = saved.secret;
  }
  return result;
}

test("development + no secret: skip check (next)", () => {
  const r = run({ nodeEnv: "development" });
  assert.strictEqual(r.nextCalled, true);
  assert.strictEqual(r.status, null);
});

test("production + no secret + STRICT not set: still passes (today's behavior)", () => {
  const r = run({ nodeEnv: "production" });
  assert.strictEqual(r.nextCalled, true);
  assert.strictEqual(r.status, null);
});

test("production + no secret + STRICT=false: still passes", () => {
  const r = run({ nodeEnv: "production", strict: "false" });
  assert.strictEqual(r.nextCalled, true);
});

test("production + no secret + STRICT=true: 401", () => {
  const r = run({ nodeEnv: "production", strict: "true" });
  assert.strictEqual(r.nextCalled, false);
  assert.strictEqual(r.status, 401);
});

test("secret set + missing signature: 401 (unchanged)", () => {
  const r = run({ nodeEnv: "production", secret: "x".repeat(32) });
  assert.strictEqual(r.nextCalled, false);
  assert.strictEqual(r.status, 401);
});

test("secret set + valid signature: passes (unchanged)", () => {
  const secret = "x".repeat(32);
  const rawBody = Buffer.from('{"a":1}');
  const signature =
    "sha256=" +
    crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  const r = run({ nodeEnv: "production", secret, signature, rawBody });
  assert.strictEqual(r.nextCalled, true);
});
