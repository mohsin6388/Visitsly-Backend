const bcrypt = require("bcryptjs");

// B6: per-email login lockout (in-memory) + constant-time dummy compare.
const MAX_FAILS = 10;
const WINDOW_MS = 15 * 60 * 1000;
const MAX_KEYS = 10000; // memory cap: random emails bhej ke koi map bhar na de

const attempts = new Map(); // email -> { count, first }

function key(email) {
  return String(email || "")
    .trim()
    .toLowerCase();
}

function fresh(entry, now) {
  return entry && now - entry.first < WINDOW_MS;
}

/** Seconds to wait if this email is locked, else 0. */
function lockedFor(email) {
  const now = Date.now();
  const entry = attempts.get(key(email));
  if (!fresh(entry, now)) return 0;
  if (entry.count < MAX_FAILS) return 0;
  return Math.max(1, Math.ceil((entry.first + WINDOW_MS - now) / 1000));
}

function recordFailure(email) {
  const now = Date.now();
  const k = key(email);
  const entry = attempts.get(k);
  if (fresh(entry, now)) {
    entry.count += 1;
    return;
  }
  if (attempts.size >= MAX_KEYS) {
    // sabse purani entry hata do (Map insertion order)
    attempts.delete(attempts.keys().next().value);
  }
  attempts.set(k, { count: 1, first: now });
}

function reset(email) {
  attempts.delete(key(email));
}

// Expired entries saaf karo. unref() taaki yeh timer process band hone se na roke.
setInterval(
  () => {
    const now = Date.now();
    for (const [k, v] of attempts) if (!fresh(v, now)) attempts.delete(k);
  },
  5 * 60 * 1000,
).unref();

// Unknown user par bhi bcrypt ka same kharcha (cost 12, User.js jaisa), taaki
// response time se pata na chale ki email registered hai ya nahi.
let dummyHash;
async function dummyCompare(password) {
  if (!dummyHash) dummyHash = bcrypt.hash("b6-dummy-password", 12);
  await bcrypt.compare(String(password || ""), await dummyHash);
}

module.exports = { lockedFor, recordFailure, reset, dummyCompare };
