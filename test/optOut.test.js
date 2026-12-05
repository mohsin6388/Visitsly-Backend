const test = require("node:test");
const assert = require("node:assert");
const { isOptOut, isResubscribe } = require("../src/services/whatsapp/optOut");

test("normal messages are NOT opt-outs", () => {
  for (const m of [
    "Block A me flat hai?",
    "bus stop paas hai?",
    "hi",
    "hello",
    "block a",
    "bus stop",
  ]) {
    assert.strictEqual(isOptOut(m), false, m);
  }
});

test("whole-message keywords opt out", () => {
  for (const m of [
    "stop",
    "STOP!",
    "block",
    "Block.",
    "unsubscribe",
    "band karo",
  ]) {
    assert.strictEqual(isOptOut(m), true, m);
  }
});

test("clear phrases opt out", () => {
  for (const m of [
    "please stop messaging me",
    "stop sending",
    "Don't message me",
    "I want to unsubscribe",
    "لا ترسل لي رسائل",
  ]) {
    assert.strictEqual(isOptOut(m), true, m);
  }
});

test("START re-subscribes, hi/hello do not", () => {
  assert.strictEqual(isResubscribe("START"), true);
  assert.strictEqual(isResubscribe("Start!"), true);
  assert.strictEqual(isResubscribe("hi"), false);
  assert.strictEqual(isResubscribe("hello"), false);
});
