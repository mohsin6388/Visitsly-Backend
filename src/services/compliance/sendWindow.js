/**
 * Send window (sirf AE-region leads ke liye).
 *
 * UAE leads ko marketing / bulk WhatsApp aur email sirf env wali window me jaana chahiye:
 *   SEND_WINDOW_AE=09:00-18:00   (Gulf time, 24h, HH:mm-HH:mm)
 *
 * Window ke bahar ho to message DROP nahi hota. checkSend() agli window ka time (nextAt) deta hai
 * aur caller usi time par reschedule karta hai.
 *
 * India (IN) leads par koi asar nahi: hamesha { allowed: true }.
 * Env khali ho to default 09:00-18:00 Gulf lagta hai. Env galat format me ho to allowed: true (window band).
 *
 * Legal wali logic hai: verify with local counsel.
 * Sirf marketing / bulk / opening outreach par lagao. Customer ke reply, visit confirmation jaise
 * transactional messages par nahi.
 */
const { getMarket } = require("../../config/markets");
const orgTime = require("../../utils/time");

/** "09:00-18:00" -> { startMin, endMin } ya null (khali / galat / end <= start). */
function parseWindow(raw) {
  const m = String(raw || "")
    .trim()
    .match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const startMin = Number(m[1]) * 60 + Number(m[2]);
  const endMin = Number(m[3]) * 60 + Number(m[4]);
  if (
    Number(m[1]) > 24 ||
    Number(m[3]) > 24 ||
    Number(m[2]) > 59 ||
    Number(m[4]) > 59
  )
    return null;
  if (endMin <= startMin) return null;
  return { startMin, endMin };
}

/** Voice callPolicy.regionForPhone jaisa rule: +971 => AE, India shape => IN, warna org country. */
function isAeLead(lead, org) {
  const d = String((lead && lead.phone) || "").replace(/\D/g, "");
  if (d.startsWith("971")) return true;
  if (d.length === 10 || (d.startsWith("91") && d.length === 12)) return false;
  return (
    String((org && org.country) || "")
      .trim()
      .toUpperCase() === "AE"
  );
}

const hhmm = (min) =>
  `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/**
 * checkSend({ lead, org, now? }) -> { allowed, nextAt, reason }
 *   allowed true  -> abhi bhejo (nextAt null)
 *   allowed false -> nextAt (Date, UTC) par bhejo, drop mat karo
 */
function checkSend({ lead, org, now = Date.now() } = {}) {
  if (!isAeLead(lead, org))
    return { allowed: true, nextAt: null, reason: null };
  // Empty OR invalid SEND_WINDOW_AE -> default 09:00-18:00 Gulf (never "window off").
  const win =
    parseWindow(String(process.env.SEND_WINDOW_AE || "").trim()) ||
    parseWindow("09:00-18:00");

  const tz = getMarket("AE").timezone; // Gulf time, market config se
  const t = orgTime.shifted(tz, now);
  const minutes = t.getUTCHours() * 60 + t.getUTCMinutes();

  if (minutes >= win.startMin && minutes < win.endMin) {
    return { allowed: true, nextAt: null, reason: null };
  }

  const dayOffset = minutes >= win.endMin ? 1 : 0; // aaj ki window nikal gayi => kal
  const nextAt = orgTime.atLocal(
    tz,
    orgTime.dateKey(tz, dayOffset, now),
    hhmm(win.startMin),
  );
  return {
    allowed: false,
    nextAt,
    reason: `AE send window ${hhmm(win.startMin)}-${hhmm(win.endMin)} (Gulf time)`,
  };
}

module.exports = { checkSend, isAeLead, parseWindow };
