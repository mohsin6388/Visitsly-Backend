const test = require("node:test");
const assert = require("node:assert");
const { getProdEnvProblems } = require("../src/config/prodEnvCheck");

const good = () => ({
  NODE_ENV: "production",
  JWT_ACCESS_SECRET: "a".repeat(40),
  JWT_REFRESH_SECRET: "b".repeat(40),
  ADMIN_JWT_ACCESS_SECRET: "c".repeat(40),
  ADMIN_JWT_REFRESH_SECRET: "d".repeat(40),
  ENCRYPTION_KEY: "e".repeat(40),
  MONGO_URI: "mongodb+srv://user:pw@cluster0.example.net/db",
  META_WHATSAPP_APP_SECRET: "f".repeat(32),
  COOKIE_SECURE: "true",
});

const names = (env) => getProdEnvProblems(env).map((p) => p.name);

test("not production: never reports anything", () => {
  assert.deepStrictEqual(getProdEnvProblems({ NODE_ENV: "development" }), []);
  assert.deepStrictEqual(getProdEnvProblems({}), []);
});

test("good production env: no problems", () => {
  assert.deepStrictEqual(getProdEnvProblems(good()), []);
});

test("missing secret is reported", () => {
  const env = good();
  delete env.ADMIN_JWT_ACCESS_SECRET;
  assert.deepStrictEqual(names(env), ["ADMIN_JWT_ACCESS_SECRET"]);
});

test("short and change_me secrets are reported", () => {
  const env = good();
  env.JWT_ACCESS_SECRET = "short";
  env.ENCRYPTION_KEY = "please_change_me_".padEnd(40, "x");
  assert.deepStrictEqual(names(env), ["JWT_ACCESS_SECRET", "ENCRYPTION_KEY"]);
});

test("MONGO_URI: missing and localhost variants are reported", () => {
  for (const uri of [
    undefined,
    "mongodb://127.0.0.1:27017/real_estate_crm",
    "mongodb://localhost:27017/x",
    "mongodb://user:pw@localhost/x",
    "mongodb://a.example.net:27017,localhost:27018/x",
  ]) {
    const env = good();
    if (uri === undefined) delete env.MONGO_URI;
    else env.MONGO_URI = uri;
    assert.deepStrictEqual(names(env), ["MONGO_URI"], String(uri));
  }
});

test("MONGO_URI: remote host with 'localhost' only in the password is fine", () => {
  const env = good();
  env.MONGO_URI = "mongodb+srv://user:localhost@cluster0.example.net/db";
  assert.deepStrictEqual(getProdEnvProblems(env), []);
});

test("empty META secret and COOKIE_SECURE != true are reported", () => {
  const env = good();
  env.META_WHATSAPP_APP_SECRET = "  ";
  env.COOKIE_SECURE = "false";
  assert.deepStrictEqual(names(env), [
    "META_WHATSAPP_APP_SECRET",
    "COOKIE_SECURE",
  ]);
});

test("result never contains the secret values", () => {
  const env = good();
  env.JWT_ACCESS_SECRET = "supersecretvalue-short";
  const out = JSON.stringify(getProdEnvProblems(env));
  assert.ok(!out.includes("supersecretvalue"));
});
