const fs = require("fs");
const orgTime = require("./src/utils/time");
const src = fs.readFileSync("./src/services/budget/budgetService.js", "utf8");
const body = src.slice(src.indexOf("const IST"), src.indexOf("const round"));
const { periodFor, istDate } = new Function(
  "orgTime",
  body + "\nreturn { periodFor, istDate };",
)(orgTime);

// IN: purane formula se compare
const custom = {
  period: "custom",
  startDate: "2026-02-01",
  endDate: "2026-02-28",
};
const p = periodFor(custom);
console.log(
  "IN custom ok :",
  p.start.getTime() === new Date("2026-02-01T00:00:00+05:30").getTime() &&
    p.end.getTime() === new Date("2026-02-28T23:59:59+05:30").getTime(),
);
const IST = 330 * 60000;
const today = new Date(Date.now() + IST).toISOString().slice(0, 10);
const [y, m] = today.split("-").map(Number);
const mp = periodFor({});
console.log(
  "IN month ok  :",
  mp.start.getTime() === Date.UTC(y, m - 1, 1) - IST &&
    mp.end.getTime() === Date.UTC(y, m, 1) - IST - 1000,
);

// AE: Dubai +04:00
const ae = periodFor(custom, "Asia/Dubai");
console.log("AE custom    :", ae.start.toISOString(), ae.end.toISOString());
