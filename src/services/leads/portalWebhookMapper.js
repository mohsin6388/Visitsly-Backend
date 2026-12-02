/**
 * Dubai portal webhook payload -> captureLead input.
 *
 * ASLI vendor payload (Property Finder / Bayut / Dubizzle) ka shape alag ho sakta hai.
 * Isliye saara mapping sirf is file me hai: field names ki lists (neeche) badlo,
 * baaki code ko haath lagane ki zarurat nahi.
 */
const crypto = require("crypto");

const PORTALS = ["propertyfinder", "bayut", "dubizzle"];

// Har list me pehla jo mile wahi use hota hai. Dotted path = nested field.
const KEYS = {
  type: [
    "type",
    "lead_type",
    "leadType",
    "channel",
    "enquiry_type",
    "enquiryType",
    "event_type",
    "eventType",
  ],
  id: [
    "id",
    "lead_id",
    "leadId",
    "event_id",
    "eventId",
    "enquiry_id",
    "enquiryId",
    "call_id",
    "callId",
    "message_id",
    "messageId",
    "uuid",
  ],
  name: [
    "name",
    "full_name",
    "fullName",
    "customer_name",
    "customerName",
    "caller_name",
    "callerName",
    "contact.name",
    "lead.name",
    "customer.name",
    "client.name",
    "user.name",
  ],
  firstName: [
    "first_name",
    "firstName",
    "contact.first_name",
    "customer.first_name",
  ],
  lastName: [
    "last_name",
    "lastName",
    "contact.last_name",
    "customer.last_name",
  ],
  phone: [
    "phone",
    "mobile",
    "phone_number",
    "phoneNumber",
    "mobile_number",
    "mobileNumber",
    "caller_number",
    "callerNumber",
    "caller",
    "customer_phone",
    "customerPhone",
    "whatsapp",
    "whatsapp_number",
    "whatsappNumber",
    "contact.phone",
    "contact.mobile",
    "lead.phone",
    "customer.phone",
    "client.phone",
    "user.phone",
  ],
  email: [
    "email",
    "email_address",
    "emailAddress",
    "customer_email",
    "customerEmail",
    "contact.email",
    "lead.email",
    "customer.email",
    "client.email",
    "user.email",
  ],
  message: [
    "message",
    "comments",
    "comment",
    "enquiry",
    "requirement",
    "note",
    "text",
    "body",
  ],
  listingRef: [
    "listing_reference",
    "listingReference",
    "listing_ref",
    "listingRef",
    "property_reference",
    "propertyReference",
    "reference",
    "ref",
    "listing.reference",
    "listing.ref",
    "property.reference",
    "property.ref",
  ],
  project: [
    "project",
    "project_name",
    "projectName",
    "listing_title",
    "listingTitle",
    "listing.title",
    "property.title",
    "property_title",
  ],
  agent: [
    "agent",
    "agent_name",
    "agentName",
    "listing_agent",
    "listing.agent",
    "broker",
    "assigned_agent",
  ],
  time: [
    "created_at",
    "createdAt",
    "timestamp",
    "received_at",
    "receivedAt",
    "call_time",
    "callTime",
    "date",
  ],
  callStatus: ["call_status", "callStatus", "status_call"],
  callDuration: [
    "call_duration",
    "callDuration",
    "duration",
    "duration_seconds",
  ],
};

function dig(obj, path) {
  return String(path)
    .split(".")
    .reduce((o, k) => (o && typeof o === "object" ? o[k] : undefined), obj);
}

function pick(body, keys) {
  for (const k of keys) {
    const v = dig(body, k);
    if (v === undefined || v === null || typeof v === "object") continue;
    const s = String(v).trim();
    if (s) return s;
  }
  return undefined;
}

function detectType(body, hasEmail) {
  const t = String(pick(body, KEYS.type) || "").toLowerCase();
  if (/call|phone/.test(t)) return "call";
  if (/whats\s?app|^wa$/.test(t)) return "whatsapp";
  if (/mail/.test(t)) return "email";
  if (
    pick(body, KEYS.callStatus) ||
    pick(body, KEYS.callDuration) ||
    pick(body, ["caller_number", "callerNumber"])
  )
    return "call";
  if (pick(body, ["whatsapp", "whatsapp_number", "whatsappNumber"]))
    return "whatsapp";
  return hasEmail ? "email" : "enquiry";
}

/** -> { leadType, externalId, name, phone, email, message, project, listingRef, agent } */
function mapPortalPayload(portal, body) {
  const b = body && typeof body === "object" ? body : {};
  const first = pick(b, KEYS.firstName);
  const last = pick(b, KEYS.lastName);
  const name =
    pick(b, KEYS.name) || [first, last].filter(Boolean).join(" ") || undefined;
  const phone = pick(b, KEYS.phone);
  const email = pick(b, KEYS.email);
  const leadType = detectType(b, Boolean(email));
  const listingRef = pick(b, KEYS.listingRef);
  const agent = pick(b, KEYS.agent);
  const text = pick(b, KEYS.message);

  let message = text;
  if (leadType === "call") {
    const st = pick(b, KEYS.callStatus);
    const du = pick(b, KEYS.callDuration);
    message = [
      `Call lead${st ? ` (${st})` : ""}${du ? `, duration ${du}s` : ""}`,
      text,
    ]
      .filter(Boolean)
      .join(" | ");
  } else if (leadType === "whatsapp" && !text) {
    message = "WhatsApp enquiry";
  }

  // Idempotency key: vendor ki apni id mile to wahi; nahi to (type+contact+listing+time) ka hash.
  // Time bhi na ho to null (tab phone/email dedupe hi chalega).
  const rawId = pick(b, KEYS.id);
  const at = pick(b, KEYS.time);
  let externalId = null;
  if (rawId) externalId = `${portal}:${leadType}:${rawId}`.slice(0, 160);
  else if (at) {
    const h = crypto
      .createHash("sha1")
      .update(
        [portal, leadType, phone || "", email || "", listingRef || "", at].join(
          "|",
        ),
      )
      .digest("hex");
    externalId = `${portal}:h:${h}`;
  }

  return {
    leadType,
    externalId,
    name,
    phone,
    email,
    message,
    project: pick(b, KEYS.project),
    listingRef,
    agent,
  };
}

module.exports = { PORTALS, mapPortalPayload };
