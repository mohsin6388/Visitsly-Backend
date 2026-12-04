const crypto = require("crypto");

// B6: constant-time string compare. Hash karke compare karte hain taaki length bhi leak na ho.
function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || !a || !b) return false;
  const x = crypto.createHash("sha256").update(a).digest();
  const y = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(x, y);
}

module.exports = { safeEqual };
