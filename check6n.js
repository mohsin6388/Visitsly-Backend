const Module = require("module");
const tc = require("./src/context/tenantContext");
let captured = [];
const fakeEnv = {
  googleCalendar: {
    clientEmail: "a@b",
    privateKey: "k",
    calendarId: "primary",
    timezone: "Asia/Kolkata",
    defaultDurationMin: 45,
  },
};
const realReq = Module.prototype.require;
Module.prototype.require = function (n) {
  if (n === "googleapis")
    return {
      google: {
        auth: { JWT: function () {} },
        calendar: () => ({
          events: {
            insert: async (a) => {
              captured.push(a.requestBody);
              return { data: { id: "x" } };
            },
          },
        }),
      },
    };
  if (n.endsWith("config/env")) return fakeEnv;
  return realReq.apply(this, arguments);
};
const svc = require("./src/services/calendar/googleCalendarService");
const go = async () => {
  captured = [];
  await svc.createCalendarEvent({
    summary: "s",
    description: "d",
    date: "2026-12-31",
    time: "23:30",
  });
  return captured[0].start;
};
(async () => {
  const purana = {
    dateTime: new Date("2026-12-31T23:30:00").toISOString(),
    timeZone: "Asia/Kolkata",
  };
  const eq = (x) => JSON.stringify(x) === JSON.stringify(purana);
  console.log("IN (no ctx)      same:", eq(await go()));
  console.log(
    "IN (no timezone) same:",
    eq(await tc.run({ country: "IN" }, go)),
  );
  console.log(
    "IN (Kolkata)     same:",
    eq(await tc.run({ country: "IN", timezone: "Asia/Kolkata" }, go)),
  );
  console.log(
    "AE:",
    JSON.stringify(await tc.run({ country: "AE", timezone: "Asia/Dubai" }, go)),
  );
})();
