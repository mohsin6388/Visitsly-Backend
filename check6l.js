const t = require("./src/utils/time");
const at = new Date("2026-12-31T18:30:00Z");
for (const org of [{ country: "IN" }, {}, null, { country: "AE" }]) {
  const nayi = at.toLocaleString(t.localeOf(org), { timeZone: t.tzOf(org) });
  const purani = at.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
  console.log(JSON.stringify(org), "| nayi:", nayi, "| purani:", purani);
}
