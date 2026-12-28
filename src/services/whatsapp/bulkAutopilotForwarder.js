const crypto = require("crypto");
const axios = require("axios");
const mongoose = require("mongoose");
const env = require("../../config/env");
const logger = require("../../utils/logger");
const WebhookForward = require("../../models/WebhookForward");
const WebhookRoute = require("../../models/WebhookRoute");

/**
 * Secure, durable server-to-server forwarding of Meta webhook events to the
 * BulkAutopilot backend.
 *
 * Delivery model: at-least-once.
 *   1. enqueue()  - each event is written to the Mongo outbox BEFORE Meta gets
 *                   its 200, so a crash or a BulkAutopilot outage never loses it.
 *   2. deliverSoon() - an immediate best-effort attempt (not awaited by the webhook).
 *   3. worker     - retries due jobs with exponential backoff until delivered
 *                   or `maxAttempts` is reached (then status "dead", body kept).
 *
 * Authentication (BulkAutopilot verifies, see "Receiver contract" in the notes):
 *   X-Visitsly-Timestamp : unix seconds, fresh on EVERY attempt
 *   X-Visitsly-Event-Id  : stable per event (dedupe key; same across retries)
 *   X-Visitsly-Signature : "sha256=" + HMAC_SHA256(secret, `${ts}.${eventId}.${body}`)
 *   X-Internal-Timestamp / X-Internal-Event-Id / X-Internal-Signature
 *                          (signature over `${ts}.${body}`; this is what BulkAutopilot checks)
 *
 * The secret only lives in the server environment. It is never logged, never
 * put in a response, and the payload (customer phone numbers / message text)
 * is never written to the logs.
 */

const LOCK_STALE_MS = 90 * 1000; // a "sending" job older than this was abandoned by a crashed process
const BACKOFF_MS = [
  5e3,
  15e3,
  60e3,
  5 * 60e3,
  15 * 60e3,
  30 * 60e3,
  60 * 60e3,
  2 * 3600e3,
  3 * 3600e3,
];
const PERMANENT_HTTP = new Set([400, 410, 413, 422]); // receiver says "this payload will never work"
const MAX_INFLIGHT = 20; // immediate attempts running at once; the rest wait for the worker
const WORKER_CONCURRENCY = 5;
const BREAKER_THRESHOLD = 5;
const BREAKER_OPEN_MS = 30 * 1000;

const cfg = () => env.bulkAutopilot;

let timer = null;
let running = false;
let inflight = 0;
let consecutiveFailures = 0;
let breakerOpenUntil = 0;

/**
 * Production runs Mongoose with autoIndex=false (see config/db.js), so the
 * unique eventKey index (duplicate protection), the TTL index and the route
 * registry's unique index must be created explicitly. Call once after connecting.
 */
async function ensureIndexes() {
  await WebhookForward.createIndexes();
  await WebhookRoute.createIndexes();
}

function validUrl(u) {
  try {
    const p = new URL(u);
    return p.protocol === "http:" || p.protocol === "https:";
  } catch (_) {
    return false;
  }
}

/** Returns a human-readable reason forwarding cannot work, or null when ready. */
function configProblem() {
  const c = cfg();
  if (!c.enabled) return "BULKAUTOPILOT_ENABLED is not 'true'";
  if (!validUrl(c.webhookUrl))
    return "BULKAUTOPILOT_WEBHOOK_URL is missing or not a valid http(s) URL";
  if (!c.forwardSecret || String(c.forwardSecret).length < 32)
    return "BULKAUTOPILOT_FORWARD_SECRET is missing or shorter than 32 characters";
  return null;
}

function sign(secret, timestamp, eventId, body) {
  return (
    "sha256=" +
    crypto
      .createHmac("sha256", secret)
      .update(`${timestamp}.${eventId}.${body}`)
      .digest("hex")
  );
}

/** Signature format expected by BulkAutopilot's internal webhook. */
function signInternal(secret, timestamp, body) {
  return (
    "sha256=" +
    crypto
      .createHmac("sha256", secret)
      .update(`${timestamp}.${body}`)
      .digest("hex")
  );
}

function backoffMs(attempt) {
  const base =
    BACKOFF_MS[Math.min(Math.max(attempt, 1), BACKOFF_MS.length) - 1];
  return Math.round(base * (0.85 + Math.random() * 0.3)); // +-15% jitter
}

/**
 * Writes events to the outbox. Returns ids of NEW jobs; events already stored
 * (Meta retry / duplicate) are skipped, which is what prevents double processing.
 */
async function enqueue(items) {
  const c = cfg();
  const now = new Date();
  const expiresAt = new Date(
    now.getTime() + c.retentionDays * 24 * 3600 * 1000,
  );
  const created = [];
  let duplicates = 0;
  for (const it of items) {
    try {
      const doc = await WebhookForward.create({
        eventKey: it.eventKey,
        body: it.body,
        meta: it.meta || {},
        status: "pending",
        attempts: 0,
        nextAttemptAt: now,
        expiresAt,
      });
      created.push(String(doc._id));
    } catch (err) {
      if (err && err.code === 11000) {
        duplicates += 1;
        continue;
      }
      throw err;
    }
  }
  return { created, duplicates };
}

function dueFilter(now) {
  return {
    $or: [
      { status: "pending", nextAttemptAt: { $lte: now } },
      {
        status: "sending",
        lockedAt: { $lt: new Date(now.getTime() - LOCK_STALE_MS) },
      },
    ],
  };
}

/** Atomically takes one due job (optionally a specific one) so no two processes send it. */
function claim(extra = {}) {
  const now = new Date();
  return WebhookForward.findOneAndUpdate(
    { ...extra, ...dueFilter(now) },
    { $set: { status: "sending", lockedAt: now }, $inc: { attempts: 1 } },
    { new: true, sort: { nextAttemptAt: 1 } },
  ).lean();
}

/** One HTTP attempt. Never throws; never logs the payload or the secret. */
async function send(job) {
  const c = cfg();
  const timestamp = Math.floor(Date.now() / 1000);
  try {
    const res = await axios.post(c.webhookUrl, job.body, {
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "Visitsly-Webhook-Router/1.0",
        "X-Visitsly-Source": "visitsly-webhook-router",
        "X-Visitsly-Event-Id": job.eventKey,
        "X-Visitsly-Timestamp": String(timestamp),
        "X-Visitsly-Delivery-Attempt": String(job.attempts || 1),
        // Headers the BulkAutopilot receiver actually verifies
        // (verifyInternalWebhook): HMAC over `${timestamp}.${body}`.
        "X-Internal-Event-Id": job.eventKey,
        "X-Internal-Timestamp": String(timestamp),
        "X-Internal-Signature": signInternal(c.forwardSecret, timestamp, job.body),
        "X-Visitsly-Signature": sign(
          c.forwardSecret,
          timestamp,
          job.eventKey,
          job.body,
        ),
      },
      timeout: c.timeoutMs,
      signal: AbortSignal.timeout(c.timeoutMs + 1000), // hard stop even if the socket stalls
      maxRedirects: 0, // never follow a redirect with a signed body
      validateStatus: () => true,
      transformRequest: [(data) => data], // send the exact signed string
      maxContentLength: 1024 * 1024,
      maxBodyLength: 6 * 1024 * 1024,
    });
    if (res.status >= 200 && res.status < 300)
      return { ok: true, status: res.status };
    return {
      ok: false,
      status: res.status,
      retryable: !PERMANENT_HTTP.has(res.status),
      error: `HTTP ${res.status}`,
    };
  } catch (err) {
    // Only code/message: axios error objects also carry request headers (the signature).
    return {
      ok: false,
      status: null,
      retryable: true,
      error: String(
        err.code || err.name || err.message || "request failed",
      ).slice(0, 120),
    };
  }
}

async function settle(job, result) {
  const c = cfg();
  const id = { _id: job._id };
  if (result.ok) {
    consecutiveFailures = 0;
    breakerOpenUntil = 0;
    await WebhookForward.updateOne(id, {
      $set: {
        status: "delivered",
        deliveredAt: new Date(),
        lockedAt: null,
        body: null, // payload no longer needed; the row stays for dedupe until TTL
        lastError: null,
        lastStatusCode: result.status,
      },
    });
    if (job.attempts > 1) {
      logger.info(
        "[webhook-router] BulkAutopilot event delivered after retry",
        {
          eventKey: job.eventKey,
          attempts: job.attempts,
        },
      );
    }
    return;
  }

  if (result.retryable) {
    consecutiveFailures += 1;
    if (consecutiveFailures >= BREAKER_THRESHOLD)
      breakerOpenUntil = Date.now() + BREAKER_OPEN_MS;
  }

  const dead = !result.retryable || job.attempts >= c.maxAttempts;
  await WebhookForward.updateOne(
    id,
    dead
      ? {
          $set: {
            status: "dead",
            lockedAt: null,
            lastError: result.error,
            lastStatusCode: result.status,
          },
        }
      : {
          $set: {
            status: "pending",
            lockedAt: null,
            nextAttemptAt: new Date(Date.now() + backoffMs(job.attempts)),
            lastError: result.error,
            lastStatusCode: result.status,
          },
        },
  );
  const log = dead ? logger.error : logger.warn;
  log.call(
    logger,
    dead
      ? "[webhook-router] BulkAutopilot event could not be delivered (marked dead, payload kept for replay)"
      : "[webhook-router] BulkAutopilot delivery failed, will retry",
    {
      eventKey: job.eventKey,
      attempts: job.attempts,
      error: result.error,
      status: result.status,
    },
  );
}

async function processClaimed(job) {
  try {
    if (job.attempts > cfg().maxAttempts || !job.body) {
      await settle(job, {
        ok: false,
        retryable: false,
        error: "attempts exhausted or empty body",
        status: null,
      });
      return;
    }
    await settle(job, await send(job));
  } catch (err) {
    logger.error("[webhook-router] Forward job crashed", {
      eventKey: job.eventKey,
      error: err.message,
    });
  }
}

/** Immediate best-effort delivery for freshly stored jobs. Not awaited by the webhook. */
function deliverSoon(ids) {
  if (!ids || !ids.length || configProblem()) return;
  if (Date.now() < breakerOpenUntil) return; // BulkAutopilot looks down: let the worker retry later
  for (const id of ids) {
    if (inflight >= MAX_INFLIGHT) return; // the worker picks up the rest
    inflight += 1;
    claim({ _id: id })
      .then((job) => (job ? processClaimed(job) : null))
      .catch((err) =>
        logger.warn("[webhook-router] Immediate forward failed", {
          error: err.message,
        }),
      )
      .finally(() => {
        inflight -= 1;
      });
  }
}

async function tick() {
  if (running || mongoose.connection.readyState !== 1) return;
  running = true;
  try {
    for (let round = 0; round < 10; round += 1) {
      const batch = [];
      for (let i = 0; i < WORKER_CONCURRENCY; i += 1) {
        const job = await claim();
        if (!job) break;
        batch.push(job);
      }
      if (!batch.length) break;
      await Promise.all(batch.map(processClaimed));
    }
  } catch (err) {
    logger.warn("[webhook-router] Forward worker tick failed", {
      error: err.message,
    });
  } finally {
    running = false;
  }
}

function startForwardWorker() {
  if (timer) return;
  const c = cfg();
  if (!c.enabled) {
    logger.info(
      "[webhook-router] BulkAutopilot forwarding is disabled (BULKAUTOPILOT_ENABLED != true)",
    );
    return;
  }
  const problem = configProblem();
  if (problem) {
    logger.error(
      `[webhook-router] BulkAutopilot forwarding is enabled but not usable: ${problem}`,
    );
    return;
  }
  const host = new URL(c.webhookUrl);
  const privateHost = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(
    host.hostname,
  );
  if (
    host.protocol === "http:" &&
    !privateHost &&
    env.nodeEnv === "production"
  ) {
    logger.warn(
      "[webhook-router] BULKAUTOPILOT_WEBHOOK_URL is plain http to a non-loopback host; use https or a private network",
    );
  }
  logger.info("[webhook-router] BulkAutopilot forwarding active", {
    target: `${host.protocol}//${host.host}`,
  });
  timer = setInterval(tick, c.workerIntervalMs);
  timer.unref();
  setTimeout(tick, 3000).unref();
}

function stopForwardWorker() {
  if (timer) clearInterval(timer);
  timer = null;
}

async function stats() {
  const rows = await WebhookForward.aggregate([
    { $group: { _id: "$status", n: { $sum: 1 } } },
  ]);
  const out = { pending: 0, sending: 0, delivered: 0, dead: 0 };
  for (const r of rows) out[r._id] = r.n;
  return out;
}

module.exports = {
  ensureIndexes,
  configProblem,
  enqueue,
  deliverSoon,
  startForwardWorker,
  stopForwardWorker,
  stats,
  // exported for tests
  _internals: { send, sign, signInternal, backoffMs, tick },
};
