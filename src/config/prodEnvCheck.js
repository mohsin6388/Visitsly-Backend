/**
 * Production env checks (B1).
 * Only active when NODE_ENV=production.
 * Returns a list of { name, reason }. It NEVER returns a value, only the
 * variable name and a short reason, so it is safe to log.
 */
const SECRET_VARS = [
  "JWT_ACCESS_SECRET",
  "JWT_REFRESH_SECRET",
  "ADMIN_JWT_ACCESS_SECRET",
  "ADMIN_JWT_REFRESH_SECRET",
  "ENCRYPTION_KEY",
];

const REQUIRED_VARS = [
  {
    name: "RAZORPAY_KEY_ID",
    reason: "is missing (payments cannot be created)",
  },
  {
    name: "RAZORPAY_KEY_SECRET",
    reason: "is missing (payments cannot be created)",
  },
  {
    name: "RAZORPAY_WEBHOOK_SECRET",
    reason: "is missing (Razorpay webhook signature check cannot work)",
  },
  { name: "BREVO_API_KEY", reason: "is missing (emails cannot be sent)" },
  {
    name: "BREVO_WEBHOOK_SECRET",
    reason: "is missing (Brevo webhooks would be rejected)",
  },
];

const LOCAL_HOSTS = new Set([
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "::1",
  "[::1]",
]);

function mongoHosts(uri) {
  const rest = String(uri)
    .trim()
    .replace(/^mongodb(\+srv)?:\/\//i, "");
  const authority = rest.split(/[/?]/)[0];
  const hostPart = authority.slice(authority.lastIndexOf("@") + 1);
  return hostPart
    .split(",")
    .map((h) => h.trim().toLowerCase().replace(/:\d+$/, ""))
    .filter(Boolean);
}

function getProdEnvProblems(env = process.env) {
  if (env.NODE_ENV !== "production") return [];
  const problems = [];

  for (const name of SECRET_VARS) {
    const v = String(env[name] || "");
    if (!v.trim()) problems.push({ name, reason: "is missing" });
    else if (v.length < 32)
      problems.push({ name, reason: "is shorter than 32 characters" });
    else if (/change_me/i.test(v))
      problems.push({ name, reason: 'contains "change_me" (default value)' });
  }

  const mongo = String(env.MONGO_URI || "");
  if (!mongo.trim()) {
    problems.push({
      name: "MONGO_URI",
      reason: "is missing (falls back to the local default)",
    });
  } else if (mongoHosts(mongo).some((h) => LOCAL_HOSTS.has(h))) {
    problems.push({ name: "MONGO_URI", reason: "points to localhost" });
  }

  if (!String(env.META_WHATSAPP_APP_SECRET || "").trim()) {
    problems.push({
      name: "META_WHATSAPP_APP_SECRET",
      reason: "is empty (webhook signature check cannot work)",
    });
  }

  for (const { name, reason } of REQUIRED_VARS) {
    if (!String(env[name] || "").trim()) problems.push({ name, reason });
  }

  if (env.COOKIE_SECURE !== "true") {
    problems.push({ name: "COOKIE_SECURE", reason: 'must be "true" (HTTPS)' });
  }

  return problems;
}

module.exports = { getProdEnvProblems };
