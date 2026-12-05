/* eslint-disable no-console */
/**
 * AE compliance smoke test (additive) — NO database.
 *   node test/ae-compliance.smoke.js      (ya: npm run test:ae-compliance)
 *
 * Covers: Arabic / Urdu opt-out (purane English/Hinglish words same), sendWindow (AE reschedule,
 * IN par koi asar nahi), UAE calling: approval + DNCR fail-closed, India DND / hours unchanged.
 * Legal logic: verify with local counsel.
 */
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const ROOT = path.resolve(__dirname, "..");
process.chdir(ROOT);
process.env.GEMINI_API_KEY = "test";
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

// OPT_OUT_RE webhookHandler me export nahi hota: source se wahi line padh kar chalate hain (source ko nahi chhua).
// Opt-out / START matcher lives in its own module; webhookHandler.js calls it.
const { isOptOut, isResubscribe } = R("services/whatsapp/optOut");
// Source of a file with full-line // comments removed (used by the wiring guard tests below).
const liveSrc = (rel) =>
  fs
    .readFileSync(path.join(ROOT, rel), "utf8")
    .split(/\r?\n/)
    .filter((l) => !/^\s*\/\//.test(l))
    .join("\n");

function withEnv(vars, fn) {
  const old = {};
  for (const k of Object.keys(vars)) {
    old[k] = process.env[k];
    if (vars[k] === undefined) delete process.env[k];
    else process.env[k] = vars[k];
  }
  const restore = () => {
    for (const k of Object.keys(old)) {
      if (old[k] === undefined) delete process.env[k];
      else process.env[k] = old[k];
    }
  };
  try {
    const r = fn();
    if (r && typeof r.then === "function") return r.finally(restore);
    restore();
    return r;
  } catch (e) {
    restore();
    throw e;
  }
}

(async () => {
  /* ---------------- 1. opt-out ---------------- */
  await test("opt-out: Arabic / Urdu stop words match", () => {
    for (const w of [
      "توقف",
      "توقف من فضلك",
      "ايقاف",
      "إيقاف",
      "إلغاء الاشتراك",
      "الغاء الاشتراك",
      "لا ترسل",
      "بند کرو",
      "بند کریں",
      "بند كرو",
      "ان سبسکرائب",
      "میسج مت بھیجو",
    ]) {
      assert.ok(isOptOut(w), `should opt out: ${w}`);
    }
  });
  await test("opt-out: normal Arabic sentences do NOT match", () => {
    for (const w of [
      "توقفنا عند المشروع",
      "إلغاء الزيارة",
      "مرحبا",
      "السلام عليكم",
    ]) {
      assert.ok(!isOptOut(w), `should NOT opt out: ${w}`);
    }
  });
  await test("opt-out: purane English / Hinglish words same", () => {
    for (const w of [
      "stop",
      "STOP",
      "  stop",
      "unsubscribe",
      "block",
      "band karo",
      "band kro",
      "message mat karo",
      "mat bhejo",
      "don't message",
      "dont text",
      "remove me",
      "do not contact",
    ]) {
      assert.ok(isOptOut(w), `should opt out: ${w}`);
    }
    for (const w of [
      "hello",
      "stopping by tomorrow",
      "not interested",
      "please call me",
    ]) {
      assert.ok(!isOptOut(w), `should NOT opt out: ${w}`);
    }
  });

  await test("opt-out (new rule): whole-message keyword or clear phrase opts out", () => {
    for (const w of [
      "stop",
      "STOP",
      "Stop!",
      "unsubscribe",
      "please stop messaging me",
      "stop sending me messages",
      "don't message me again",
      "توقف",
    ]) {
      assert.ok(isOptOut(w), `should opt out: ${w}`);
    }
  });
  await test("opt-out (new rule): normal messages with block / stop inside are NOT opt-outs", () => {
    for (const w of [
      "Block A me flat hai?",
      "bus stop paas hai?",
      "hi",
      "hello",
      "block a",
      "stop by tomorrow for a site visit",
    ]) {
      assert.ok(!isOptOut(w), `should NOT opt out: ${w}`);
    }
    // bare "block" counts only as the whole message
    assert.ok(isOptOut("block"));
    assert.ok(isOptOut("Block."));
  });
  await test("START re-subscribes; hi / hello do not (START is never an opt-out)", () => {
    for (const w of ["START", "start", "Start!"]) {
      assert.ok(isResubscribe(w), `should re-subscribe: ${w}`);
      assert.ok(!isOptOut(w), `START must not opt out: ${w}`);
    }
    for (const w of ["hi", "hello", "hi start"]) {
      assert.ok(!isResubscribe(w), `should NOT re-subscribe: ${w}`);
    }
  });
  await test("webhookHandler wiring: uses isOptOut / isResubscribe, every regex it uses is defined", () => {
    const wh = liveSrc("src/services/whatsapp/webhookHandler.js");
    assert.ok(/isOptOut\(body\)/.test(wh), "isOptOut(body) not used");
    assert.ok(/isResubscribe\(body\)/.test(wh), "isResubscribe(body) not used");
    assert.ok(
      !/OPT_OUT_RE|OPT_OUT_SHORT_RE/.test(wh),
      "old opt-out regexes must be gone",
    );
    // A regex used with .test() must be defined in live (non-comment) code, else ReferenceError at runtime.
    const used = new Set(
      [...wh.matchAll(/\b([A-Z][A-Z0-9_]*_RE)\.test\(/g)].map((m) => m[1]),
    );
    for (const name of used) {
      assert.ok(
        new RegExp(`const ${name}\\s*=`).test(wh),
        `${name} is used but not defined (commented out?)`,
      );
    }
  });
  await test("opt-out reply: Arabic / Urdu message -> reply in that language (catalog)", () => {
    const lang = R("services/language");
    assert.strictEqual(lang.detectLanguage("توقف").language, "Arabic");
    assert.strictEqual(lang.detectLanguage("بند کرو").language, "Urdu");
    assert.notStrictEqual(
      lang.t("optout.ack", "Arabic"),
      lang.t("optout.ack", "English"),
    );
    assert.notStrictEqual(
      lang.t("optout.ack", "Urdu"),
      lang.t("optout.ack", "English"),
    );
    assert.ok(/[؀-ۿ]/.test(lang.t("optout.ack", "Arabic")));
  });

  /* ---------------- 2. sendWindow ---------------- */
  const sw = R("services/compliance/sendWindow");
  const AE = { phone: "971501234567" };
  const IN = { phone: "919876543210" };
  const gulf = (h, m = 0, day = 1) => Date.UTC(2026, 11, day, h - 4, m); // Gulf = UTC+4
  await test("sendWindow: AE inside window -> allowed", () =>
    withEnv({ SEND_WINDOW_AE: "09:00-18:00" }, () => {
      for (const [h, m] of [
        [9, 0],
        [12, 0],
        [17, 59],
      ])
        assert.strictEqual(
          sw.checkSend({ lead: AE, org: { country: "AE" }, now: gulf(h, m) })
            .allowed,
          true,
        );
    }));
  await test("sendWindow: AE outside window -> rescheduled to next window start (not dropped)", () =>
    withEnv({ SEND_WINDOW_AE: "09:00-18:00" }, () => {
      const early = sw.checkSend({
        lead: AE,
        org: { country: "AE" },
        now: gulf(8, 30),
      });
      assert.strictEqual(early.allowed, false);
      assert.strictEqual(
        early.nextAt.toISOString(),
        "2026-12-01T05:00:00.000Z",
      ); // 09:00 Gulf, same day
      for (const [h, m] of [
        [18, 0],
        [23, 30],
      ]) {
        const late = sw.checkSend({
          lead: AE,
          org: { country: "AE" },
          now: gulf(h, m),
        });
        assert.strictEqual(late.allowed, false);
        assert.strictEqual(
          late.nextAt.toISOString(),
          "2026-12-02T05:00:00.000Z",
        ); // next day 09:00 Gulf
      }
    }));
  await test("sendWindow: IN lead never affected (any hour, even with AE org)", () =>
    withEnv({ SEND_WINDOW_AE: "09:00-18:00" }, () => {
      for (const h of [0, 3, 8, 12, 19, 23]) {
        const r = sw.checkSend({
          lead: IN,
          org: { country: "IN" },
          now: gulf(h),
        });
        assert.deepStrictEqual(r, {
          allowed: true,
          nextAt: null,
          reason: null,
        });
      }
      assert.strictEqual(
        sw.checkSend({ lead: IN, org: { country: "AE" }, now: gulf(23) })
          .allowed,
        true,
      );
    }));
  // Default window 09:00-18:00 Gulf: used when SEND_WINDOW_AE is empty AND when it is invalid.
  const assertDefaultAeWindow = () => {
    const ae = { lead: AE, org: { country: "AE" } };
    assert.strictEqual(sw.checkSend({ ...ae, now: gulf(12) }).allowed, true);
    const early = sw.checkSend({ ...ae, now: gulf(8, 30) });
    assert.strictEqual(early.allowed, false);
    assert.strictEqual(early.nextAt.toISOString(), "2026-12-01T05:00:00.000Z"); // 09:00 Gulf, same day
    const late = sw.checkSend({ ...ae, now: gulf(23) });
    assert.strictEqual(late.allowed, false);
    assert.strictEqual(late.nextAt.toISOString(), "2026-12-02T05:00:00.000Z"); // next day 09:00 Gulf
  };
  await test("sendWindow: AE + empty SEND_WINDOW_AE -> default 09:00-18:00 Gulf", () => {
    for (const v of [undefined, "", "   "])
      withEnv({ SEND_WINDOW_AE: v }, assertDefaultAeWindow);
  });
  await test("sendWindow: AE + invalid SEND_WINDOW_AE -> falls back to default 09:00-18:00 Gulf", () => {
    for (const v of ["garbage", "18:00-09:00", "25:00-26:00", "09:00"])
      withEnv({ SEND_WINDOW_AE: v }, assertDefaultAeWindow);
  });
  await test("sendWindow: IN lead never affected by empty / invalid SEND_WINDOW_AE", () => {
    for (const v of [undefined, "", "garbage", "18:00-09:00"])
      withEnv({ SEND_WINDOW_AE: v }, () => {
        for (const h of [0, 3, 8, 12, 19, 23])
          assert.deepStrictEqual(
            sw.checkSend({ lead: IN, org: { country: "IN" }, now: gulf(h) }),
            { allowed: true, nextAt: null, reason: null },
          );
      });
  });
  await test("sendWindow: checkSend never swallows an error (the caller reschedules)", () => {
    const broken = {
      get phone() {
        throw new Error("boom");
      },
    };
    assert.throws(
      () =>
        sw.checkSend({ lead: broken, org: { country: "AE" }, now: gulf(12) }),
      /boom/,
    );
  });
  await test("bulkWorker: if the send-window check throws, an AE lead is rescheduled; others send as before", () => {
    // Source guard: processJobInTenant is not exported, so this reads the live code of its catch block.
    const bw = liveSrc("src/services/queue/bulkWorker.js");
    assert.ok(
      /require\("..\/compliance\/sendWindow"\)\.checkSend/.test(bw),
      "checkSend not called",
    );
    assert.ok(
      /for AE lead, rescheduled[\s\S]{0,300}status: "pending"[\s\S]{0,120}nextRunAt: aeRetryAt/.test(
        bw,
      ),
      "AE lead is not rescheduled to pending/nextRunAt when the check throws",
    );
    assert.ok(
      /send window check failed, sending as before/.test(bw),
      "non-AE fall-through missing",
    );
  });
  await test("sendWindow: window hours come from env (not hardcoded)", () =>
    withEnv({ SEND_WINDOW_AE: "10:00-14:00" }, () => {
      assert.strictEqual(
        sw.checkSend({ lead: AE, org: { country: "AE" }, now: gulf(9, 30) })
          .allowed,
        false,
      );
      assert.strictEqual(
        sw.checkSend({ lead: AE, org: { country: "AE" }, now: gulf(13, 59) })
          .allowed,
        true,
      );
      assert.strictEqual(
        sw.checkSend({ lead: AE, org: { country: "AE" }, now: gulf(15) })
          .allowed,
        false,
      );
    }));

  /* ---------------- 3. calling: approval + DNCR (fail closed) ---------------- */
  const policy = R("services/voice/callPolicy");
  const Lead = R("models/Lead");
  const Conversation = R("models/Conversation");
  Conversation.exists = async () => false;
  Lead.updateOne = async () => ({});
  const axios = require("axios");
  const realGet = axios.get;
  let apiCalls = 0;
  let apiReply;
  axios.get = async () => {
    apiCalls += 1;
    if (apiReply instanceof Error) throw apiReply;
    return { data: apiReply };
  };
  const aeEnv = {
    VOICE_UAE_ENABLED: "true",
    PLIVO_FROM_NUMBERS_JSON: '{"IN":"+911","AE":"+9714"}',
    VOICE_UAE_CALL_HOURS: "0-24",
    DNCR_API_URL: "https://dncr.test/check?n={phone}",
    DNCR_API_KEY: "k",
  };
  const aeLead = (extra = {}) => ({
    _id: "ae1",
    phone: "971501234567",
    ...extra,
  });
  const callAE = (lead, o = {}) =>
    policy.canCall(lead, { settings: {}, orgCountry: "AE", ...o });

  await test("UAE calling: VOICE_UAE_ENABLED off -> blocked (old behaviour)", () =>
    withEnv({ ...aeEnv, VOICE_UAE_ENABLED: "false" }, async () => {
      const r = await callAE(aeLead(), { callingApproval: true });
      assert.ok(!r.ok && /UAE/.test(r.reason));
    }));
  await test("UAE calling: org callingApproval missing/false -> blocked", () =>
    withEnv(aeEnv, async () => {
      for (const flag of [undefined, false]) {
        const r = await callAE(aeLead(), { callingApproval: flag });
        assert.ok(!r.ok);
        assert.strictEqual(r.code, "calling_not_approved");
      }
    }));
  await test("DNCR fail-closed: API not set up / API error / unknown answer -> calling blocked with clear reason", () =>
    withEnv(aeEnv, async () => {
      const noUrl = await withEnv({ DNCR_API_URL: undefined }, () =>
        callAE(aeLead(), { callingApproval: true }),
      );
      assert.ok(
        !noUrl.ok &&
          noUrl.code === "dncr_check_failed" &&
          /DNCR/.test(noUrl.reason),
      );
      apiReply = new Error("timeout");
      const err = await callAE(aeLead(), { callingApproval: true });
      assert.ok(
        !err.ok &&
          err.code === "dncr_check_failed" &&
          /timeout/.test(err.reason),
      );
      apiReply = { foo: 1 };
      const unk = await callAE(aeLead(), { callingApproval: true });
      assert.ok(!unk.ok && unk.code === "dncr_check_failed");
    }));
  await test("DNCR: listed -> blocked, clean -> allowed, result cached 7 days", () =>
    withEnv(aeEnv, async () => {
      apiReply = { dncr: true };
      const listed = await callAE(aeLead(), { callingApproval: true });
      assert.ok(!listed.ok && listed.code === "dncr");
      apiReply = { dncr: false };
      const clean = await callAE(aeLead(), { callingApproval: true });
      assert.ok(clean.ok, clean.reason);
      const before = apiCalls;
      const cached = await callAE(
        aeLead({ dncr: { status: false, checkedAt: new Date() } }),
        { callingApproval: true },
      );
      assert.ok(cached.ok);
      assert.strictEqual(apiCalls, before, "cache hit must not call the API");
      const stale = await callAE(
        aeLead({
          dncr: {
            status: false,
            checkedAt: new Date(Date.now() - 8 * 86400000),
          },
        }),
        { callingApproval: true },
      );
      assert.ok(stale.ok);
      assert.strictEqual(apiCalls, before + 1, "8 day old cache must re-check");
    }));
  await test("UAE default calling hours 9-18 (env se), India hours unchanged", () => {
    withEnv({ VOICE_UAE_CALL_HOURS: undefined }, () =>
      assert.deepStrictEqual(policy.hoursFor("AE"), { start: 9, end: 18 }),
    );
    withEnv({ VOICE_UAE_CALL_HOURS: "8-20" }, () =>
      assert.deepStrictEqual(policy.hoursFor("AE"), { start: 8, end: 20 }),
    );
    assert.deepStrictEqual(policy.hoursFor("IN", {}), { start: 10, end: 19 });
    assert.deepStrictEqual(
      policy.hoursFor("IN", {
        visitConfirm: { callStartHour: 11, callEndHour: 20 },
      }),
      { start: 11, end: 20 },
    );
  });

  /* ---------------- 4. India unchanged ---------------- */
  const inLead = (extra = {}) => ({
    _id: "in1",
    phone: "919800000000",
    ...extra,
  });
  await test("India calling: no approval flag, no DNCR, DND still works", async () => {
    const before = apiCalls;
    const ok = await policy.canCall(inLead(), {
      settings: {},
      checkHours: false,
    });
    assert.ok(ok.ok);
    assert.strictEqual(
      apiCalls,
      before,
      "India call must not hit DNCR / any API when DND is not set up",
    );
    apiReply = { status: "DND - Fully Blocked" };
    const dnd = await policy.canCall(inLead(), {
      settings: {
        calling: {
          dnd: { enabled: true, apiUrl: "https://d/check?n={phone}" },
        },
      },
      checkHours: false,
    });
    assert.ok(!dnd.ok && dnd.code === "dnd");
    apiReply = new Error("down");
    const failed = await policy.canCall(inLead({ _id: "in2" }), {
      settings: {
        calling: {
          dnd: { enabled: true, apiUrl: "https://d/check?n={phone}" },
        },
      },
      checkHours: false,
    });
    assert.ok(!failed.ok && failed.code === "dnd_check_failed");
  });
  await test("India calling: opted-out lead is never called", async () => {
    const r = await policy.canCall(inLead({ optedOut: true }), {
      settings: {},
      checkHours: false,
    });
    assert.ok(!r.ok && r.code === "opted_out");
  });

  axios.get = realGet;
  console.log(
    `\n${passed} passed${process.exitCode ? " (with failures)" : ""}`,
  );
  process.exit(process.exitCode || 0);
})();
