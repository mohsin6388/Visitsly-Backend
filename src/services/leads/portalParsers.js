/**
 * Parses lead-notification emails from Indian property portals and turns
 * them into { name, phone, email, project, source, message }.
 *
 * Portals change their templates often, so this is deliberately tolerant:
 * it looks for labelled fields first ("Name:", "Mobile:", "Email:",
 * "Project:"), then falls back to the first Indian mobile / email found.
 */
const PORTALS = [
  { source: "99acres", test: /99acres/i },
  { source: "magicbricks", test: /magicbricks/i },
  {
    source: "housing",
    test: /housing\.com|housing\s+(?:demand|leads?)|proptiger/i,
  },
  { source: "nobroker", test: /nobroker/i },
  { source: "commonfloor", test: /commonfloor/i },
  { source: "squareyards", test: /square\s?yards/i },
  // UAE portals (kept last so India matching is unchanged).
  { source: "propertyfinder", test: /property\s?finder/i },
  { source: "bayut", test: /bayut/i },
  { source: "dubizzle", test: /dubizzle/i },
];

function stripHtml(html = "") {
  return String(html)
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<(br|\/p|\/div|\/tr|\/li|\/h\d)\s*\/?>/gi, "\n")
    .replace(/<\/t[dh]>/gi, " : ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s+/g, "\n");
}

function labelled(text, labels) {
  for (const label of labels) {
    const m = text.match(
      new RegExp(`(?:^|\\n|\\s)${label}\\s*[:\\-]+\\s*([^\\n]{1,120})`, "i"),
    );
    if (m) {
      const value = m[1].replace(/\s*:\s*$/, "").trim();
      if (value) return value;
    }
  }
  return null;
}

const MOBILE = /(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}/;
// UAE mobile: +971 5X XXX XXXX, 00971…, 971…, or local 05X XXX XXXX (prefixes 50 52 54 55 56 58).
const MOBILE_AE = /(?:(?:\+|00)?971[\s-]?0?|0)5[024568][\s-]?\d{3}[\s-]?\d{4}/;
const AE_PORTALS = ["propertyfinder", "bayut", "dubizzle"];

// UAE portals: listing reference + agent (India portals ko nahi chhua, unka output same rehta hai).
function aeExtras(body) {
  const refRaw = labelled(body, [
    "Listing Reference",
    "Listing Ref",
    "Property Reference",
    "Property Ref",
    "Reference No\\.?",
    "Reference Number",
    "Reference",
    "Ref No\\.?",
    "Ref",
  ]);
  const m = refRaw && String(refRaw).match(/[A-Za-z0-9][A-Za-z0-9._\/-]{1,39}/);
  const agent = labelled(body, [
    "Listing Agent",
    "Agent Name",
    "Assigned Agent",
    "Agent",
    "Broker",
  ]);
  return {
    listingRef: m ? m[0].replace(/[.\-\/]+$/, "") : null,
    agent: agent
      ? agent
          .replace(/\s{2,}/g, " ")
          .trim()
          .slice(0, 100)
      : null,
  };
}
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const PORTAL_EMAIL =
  /@(99acres|magicbricks|housing|proptiger|nobroker|commonfloor|squareyards|naukri|infoedge|propertyfinder|bayut|dubizzle)\./i;

// Gmail "forwarding confirmation" mail (forwarding set karte waqt Google bhejta hai) lead nahi hai.
function isForwardingConfirmation({ from = "", subject = "", body = "" }) {
  if (/forwarding-noreply@google\.com/i.test(from)) return true;
  if (/gmail\s+forwarding\s+confirmation/i.test(subject)) return true;
  return (
    /@(?:[a-z0-9-]+\.)*google\.com/i.test(from) &&
    /mail-settings\.google\.com\/mail\/vf-/i.test(body)
  );
}

function parsePortalEmail({ from = "", subject = "", text = "", html = "" }) {
  const body = `${text || ""}\n${stripHtml(html)}`;
  if (isForwardingConfirmation({ from, subject, body })) {
    return { source: "gmail_forwarding", forwardingConfirmation: true };
  }
  const all = `${from}\n${subject}\n${body}`;
  const portal = PORTALS.find((p) => p.test.test(all));
  const source = portal ? portal.source : "email_lead";

  const name = labelled(body, [
    "Name",
    "Buyer Name",
    "Customer Name",
    "Contact Person",
    "Sender Name",
    "Lead Name",
  ]);
  let phone = labelled(body, [
    "Mobile",
    "Mobile No\\.?",
    "Mobile Number",
    "Phone",
    "Phone No\\.?",
    "Contact No\\.?",
    "Contact Number",
    "Contact",
  ]);
  // UAE portals: try the UAE pattern first (the India pattern would clip a +971 number). Others: India only, as before.
  const mobileRes = AE_PORTALS.includes(source)
    ? [MOBILE_AE, MOBILE]
    : [MOBILE];
  const pickMobile = (t) => {
    for (const re of mobileRes) {
      const m = String(t).match(re);
      if (m) return m[0];
    }
    return null;
  };
  if (phone) phone = pickMobile(phone);
  if (!phone) phone = pickMobile(body);
  // UAE portals: number ko utils/phone.js se WhatsApp format (971...) me badlo. Na bane to jaisa mila waisa.
  if (phone && AE_PORTALS.includes(source)) {
    const n = require("../../utils/phone").normalizePhone(phone, {
      defaultCountry: "AE",
    });
    if (n.ok) phone = n.phone;
  }

  let email = labelled(body, ["Email", "Email ID", "E-mail", "Email Address"]);
  if (email) email = (email.match(EMAIL) || [null])[0];
  if (!email) {
    const candidates = body.match(new RegExp(EMAIL.source, "gi")) || [];
    email = candidates.find((e) => !PORTAL_EMAIL.test(e)) || null;
  }

  const project = labelled(body, [
    "Project",
    "Project Name",
    "Property",
    "Property Name",
    "Listing",
    "Society",
    "Interested In",
  ]);
  const message = labelled(body, [
    "Message",
    "Query",
    "Requirement",
    "Comments?",
  ]);
  const city = labelled(body, ["City", "Location"]);

  return {
    source,
    name: name && !EMAIL.test(name) ? name.replace(/\s{2,}/g, " ") : null,
    phone,
    email,
    project,
    city,
    message,
    sourceDetail: subject ? String(subject).slice(0, 150) : null,
    ...(AE_PORTALS.includes(source) ? aeExtras(body) : {}),
  };
}

module.exports = { parsePortalEmail, stripHtml };
