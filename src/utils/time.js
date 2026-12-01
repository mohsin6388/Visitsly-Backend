// Org timezone helpers. IN / missing timezone => purane +330*60000 logic jaisa hi output.
const { getMarket } = require("../config/markets");

const DEFAULT_TZ = "Asia/Kolkata";

function isValidTz(tz) {
  if (!tz || typeof tz !== "string") return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Org ka timezone: org.timezone -> market default (IN/missing => Asia/Kolkata). */
function tzOf(org) {
  if (org && isValidTz(org.timezone)) return org.timezone;
  return getMarket(org && org.country).timezone || DEFAULT_TZ;
}

/** Locale for toLocaleString etc. (IN => en-IN). */
function localeOf(org) {
  return getMarket(org && org.country).locale;
}

/** UTC se kitne minute aage (Kolkata = 330, fixed, purane code jaisa). */
function offsetMinutes(tz = DEFAULT_TZ, at = Date.now()) {
  if (tz === DEFAULT_TZ) return 330;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(at));
  const g = (t) => Number(parts.find((p) => p.type === t).value);
  const asUtc = Date.UTC(
    g("year"),
    g("month") - 1,
    g("day"),
    g("hour"),
    g("minute"),
    g("second"),
  );
  return Math.round((asUtc - Math.floor(at / 1000) * 1000) / 60000);
}

/** "+05:30" / "+04:00" */
function offsetString(tz = DEFAULT_TZ, at = Date.now()) {
  const m = offsetMinutes(tz, at);
  const sign = m < 0 ? "-" : "+";
  const a = Math.abs(m);
  return `${sign}${String(Math.floor(a / 60)).padStart(2, "0")}:${String(a % 60).padStart(2, "0")}`;
}

/** Purane `new Date(Date.now() + 330*60000)` ka replacement (UTC getters use karo). */
function shifted(tz = DEFAULT_TZ, at = Date.now()) {
  return new Date(at + offsetMinutes(tz, at) * 60000);
}

/** Local date 'YYYY-MM-DD', offsetDays din aage/peeche. */
function dateKey(tz = DEFAULT_TZ, offsetDays = 0, at = Date.now()) {
  return new Date(at + offsetMinutes(tz, at) * 60000 + offsetDays * 86400000)
    .toISOString()
    .slice(0, 10);
}

/** Local month 'YYYY-MM' (kisi bhi timestamp ka). */
function monthKey(tz = DEFAULT_TZ, at = Date.now()) {
  return new Date(
    new Date(at).getTime() + offsetMinutes(tz, new Date(at).getTime()) * 60000,
  )
    .toISOString()
    .slice(0, 7);
}

/** Local weekday 0-6 (Sun=0). */
function weekday(tz = DEFAULT_TZ, at = Date.now()) {
  return shifted(tz, at).getUTCDay();
}

/** Local hour 0-23. */
function hour(tz = DEFAULT_TZ, at = Date.now()) {
  return shifted(tz, at).getUTCHours();
}

/** Local aaj ka 00:00 (UTC Date). */
function dayStart(tz = DEFAULT_TZ, at = Date.now()) {
  return new Date(`${dateKey(tz, 0, at)}T00:00:00${offsetString(tz, at)}`);
}

/** Local 'YYYY-MM-DD' + 'HH:mm' -> UTC Date. */
function atLocal(tz = DEFAULT_TZ, ymd, hhmm = "00:00") {
  return new Date(
    `${ymd}T${hhmm}:00${offsetString(tz, Date.parse(`${ymd}T${hhmm}:00Z`) || Date.now())}`,
  );
}

module.exports = {
  DEFAULT_TZ,
  isValidTz,
  tzOf,
  localeOf,
  offsetMinutes,
  offsetString,
  shifted,
  dateKey,
  monthKey,
  weekday,
  hour,
  dayStart,
  atLocal,
};
