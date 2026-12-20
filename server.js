// const http = require("http");
// const app = require("./src/app");
// const connectDB = require("./src/config/db");
// const env = require("./src/config/env");
// const logger = require("./src/utils/logger");
// const { initSocket } = require("./src/sockets");
// const {
//   startDailyReportScheduler,
// } = require("./src/services/scheduler/dailyReportScheduler");
// const conversationEngine = require("./src/services/ai/conversationEngine");
// const metaWhatsappClient = require("./src/services/whatsapp/metaWhatsappClient");
// const {
//   startBulkWorker,
//   stopBulkWorker,
// } = require("./src/services/queue/bulkWorker");

// (async () => {
//   // Prices come from PRICE_* env vars; log any invalid value (falls back to defaults).
//   require("./src/config/pricing").logPricingWarnings();

//   // B1: production env checks. STRICT_PROD_ENV=true -> exit, otherwise warn only.
//   {
//     const problems = require("./src/config/prodEnvCheck").getProdEnvProblems();
//     if (problems.length) {
//       const strict = process.env.STRICT_PROD_ENV === "true";
//       console.error("==================================================");
//       console.error(
//         `[security] ${problems.length} production env problem(s) found:`,
//       );
//       for (const p of problems) {
//         console.error(`[security]   - ${p.name}: ${p.reason}`);
//       }
//       if (strict) {
//         console.error(
//           "[security] STRICT_PROD_ENV=true, refusing to start. Fix the variables above and restart.",
//         );
//         console.error("==================================================");
//         process.exit(1);
//       }
//       console.error(
//         "[security] Starting anyway because STRICT_PROD_ENV is not 'true'. Set STRICT_PROD_ENV=true after fixing these.",
//       );
//       console.error("==================================================");
//     }
//   }

//   await connectDB();

//   const server = http.createServer(app);
//   // Long-lived keep-alive behind load balancers (ALB/Nginx default 60s).
//   server.keepAliveTimeout = 65 * 1000;
//   server.headersTimeout = 66 * 1000;
//   initSocket(server);
//   // Live AI phone calls: Plivo streams call audio to /api/voice/stream/… on this server.
//   require("./src/services/voice/realtime/streamServer").attach(server);

//   require("./src/scripts/startupMigrations")
//     .runStartupMigrations()
//     .catch((err) =>
//       logger.error("[server] startup migrations failed", {
//         error: err.message,
//       }),
//     );

//   server.listen(env.port, async () => {
//     // Production safety warnings (sirf log, kuch rokta nahi)
//     if (env.nodeEnv === "production") {
//       const weak = (v) =>
//         !v || String(v).includes("change_me") || String(v).length < 32;
//       if (
//         weak(process.env.JWT_ACCESS_SECRET) ||
//         weak(process.env.JWT_REFRESH_SECRET)
//       ) {
//         console.warn(
//           "[security] JWT secrets weak/default hain. 64+ character random secrets lagao.",
//         );
//       }
//       if (!process.env.META_WHATSAPP_APP_SECRET) {
//         console.warn(
//           "[security] META_WHATSAPP_APP_SECRET khali hai: WhatsApp webhook signature check skip hoga.",
//         );
//       }
//       if (process.env.COOKIE_SECURE !== "true") {
//         console.warn(
//           "[security] COOKIE_SECURE true nahi hai (HTTPS par true hona chahiye).",
//         );
//       }
//     }
//     logger.info(`[server] Listening on port ${env.port} (${env.nodeEnv})`);

//     // Email domain authentication: light re-check of pending DNS every 30 min.
//     if (require("./src/services/email/brevoSenders").configured()) {
//       setInterval(
//         () =>
//           require("./src/services/email/emailSenderService")
//             .recheckPending()
//             .catch(() => {}),
//         30 * 60 * 1000,
//       ).unref();
//     }

//     startBulkWorker().catch((err) => {
//       logger.error("[server] Failed to start bulk worker", {
//         error: err.message,
//       });
//     });

//     // Strict tenant mode: no tenant context at startup -> reading platform creds throws.
//     // Then skip the platform sender check (do not break the catch-up sweep below).
//     let metaReady = false;
//     try {
//       metaReady = Boolean(
//         env.metaWhatsapp.accessToken && env.metaWhatsapp.phoneNumberId,
//       );
//     } catch (_) {
//       metaReady = false;
//     }

//     if (!metaReady) {
//       logger.warn(
//         "[server] Meta WhatsApp is not configured — set META_WHATSAPP_ACCESS_TOKEN and META_WHATSAPP_PHONE_NUMBER_ID.",
//       );
//     } else {
//       logger.info(
//         `[server] Meta WhatsApp configured. Phone Number ID: ${env.metaWhatsapp.phoneNumberId}`,
//       );

//       // Validate the sender asset at startup. This catches the most common
//       // Meta mistakes (wrong token, WABA, or Phone Number ID) before a lead
//       // is created and a message mysteriously fails in the background.
//       try {
//         const info = await metaWhatsappClient.getAccountInfo();
//         logger.info("[server] Meta sender verified.", {
//           phoneNumber: info.phoneNumber,
//           verifiedName: info.verifiedName,
//           qualityRating: info.qualityRating,
//         });
//       } catch (err) {
//         logger.error(
//           "[server] Meta sender verification failed. Outbound WhatsApp will not work until the token/Phone Number ID are corrected.",
//           {
//             error: err.metaError || err.response?.data || err.message,
//             code: err.code,
//           },
//         );
//       }

//       // Make sure Meta has this app subscribed to the WABA so inbound messages
//       // and delivery/read status events can reach this backend. If another app
//       // (for example n8n) owns the same Meta App webhook, set
//       // META_WHATSAPP_AUTO_SUBSCRIBE=false and use the forwarding setup in
//       // WHATSAPP_SETUP.md instead of replacing that callback URL blindly.
//       if (
//         env.metaWhatsapp.businessAccountId &&
//         env.metaWhatsapp.autoSubscribe
//       ) {
//         try {
//           await metaWhatsappClient.ensureWabaSubscription();
//           logger.info(
//             "[server] Meta WABA webhook subscription request succeeded.",
//           );
//         } catch (err) {
//           logger.error(
//             "[server] Could not subscribe this app to the Meta WABA. Inbound webhooks may not arrive.",
//             {
//               error: err.metaError || err.response?.data || err.message,
//               code: err.code,
//             },
//           );
//         }
//       } else if (!env.metaWhatsapp.businessAccountId) {
//         logger.warn(
//           "[server] META_WHATSAPP_BUSINESS_ACCOUNT_ID is missing — cannot configure WABA webhook subscription.",
//         );
//       }
//     }

//     // Retry any lead whose opening template failed while the server was down
//     // or Meta was temporarily unavailable. startConversation() is idempotent.
//     try {
//       const User = require("./src/models/User");
//       const Organization = require("./src/models/Organization");
//       const orgService = require("./src/services/saas/orgService");
//       // SaaS: one sweep per company workspace (its owner id), inside that
//       // company's tenant context so its own WhatsApp number is used.
//       const owners = env.saas.enabled
//         ? (
//             await Organization.find({
//               status: { $in: ["trialing", "active", "past_due"] },
//             })
//               .select("ownerUserId")
//               .lean()
//           ).map((o) => ({ _id: o.ownerUserId }))
//         : await User.find({
//             role: { $in: ["broker", "admin"] },
//             isActive: true,
//           })
//             .select("_id")
//             .lean();
//       for (const owner of owners) {
//         orgService
//           .runForOwner(owner._id, () =>
//             conversationEngine.catchUpPendingConversations(owner._id),
//           )
//           .catch((err) =>
//             logger.error(
//               `[server] Pending WhatsApp auto-start failed for owner ${owner._id}`,
//               { error: err.message },
//             ),
//           );
//       }
//     } catch (err) {
//       logger.warn("[server] Could not run pending WhatsApp auto-start sweep", {
//         error: err.message,
//       });
//     }
//   });

//   startDailyReportScheduler();
//   require("./src/services/scheduler/dailyReportScheduler").startWeeklyReportScheduler();
//   require("./src/services/visits/visitConfirmation").startVisitConfirmationScheduler();
//   require("./src/services/followups/followUpAutomation").startFollowUpScheduler();
//   require("./src/services/voice/voiceService").startAutoCallScheduler();
//   require("./src/services/budget/budgetService").startBudgetScheduler();
//   require("./src/services/compliance/dataProtection").startPurgeScheduler();

//   // Graceful shutdown
//   const shutdown = (signal) => {
//     logger.info(`[server] Received ${signal}, shutting down gracefully...`);
//     stopBulkWorker();
//     server.close(() => {
//       logger.info("[server] Closed remaining connections.");
//       process.exit(0);
//     });
//     setTimeout(() => process.exit(1), 10000).unref();
//   };

//   process.on("SIGTERM", () => shutdown("SIGTERM"));
//   process.on("SIGINT", () => shutdown("SIGINT"));

//   process.on("unhandledRejection", (reason) => {
//     logger.error("[server] Unhandled promise rejection:", reason);
//   });
// })();

const http = require("http");
const app = require("./src/app");
const connectDB = require("./src/config/db");
const env = require("./src/config/env");
const logger = require("./src/utils/logger");
const { initSocket } = require("./src/sockets");
const {
  startDailyReportScheduler,
} = require("./src/services/scheduler/dailyReportScheduler");
const conversationEngine = require("./src/services/ai/conversationEngine");
const metaWhatsappClient = require("./src/services/whatsapp/metaWhatsappClient");
const {
  startBulkWorker,
  stopBulkWorker,
} = require("./src/services/queue/bulkWorker");

(async () => {
  // Prices come from PRICE_* env vars; log any invalid value (falls back to defaults).
  require("./src/config/pricing").logPricingWarnings();

  // B1: production env checks. STRICT_PROD_ENV=true -> exit, otherwise warn only.
  {
    const problems = require("./src/config/prodEnvCheck").getProdEnvProblems();
    if (problems.length) {
      const strict = process.env.STRICT_PROD_ENV === "true";
      console.error("==================================================");
      console.error(
        `[security] ${problems.length} production env problem(s) found:`,
      );
      for (const p of problems) {
        console.error(`[security]   - ${p.name}: ${p.reason}`);
      }
      if (strict) {
        console.error(
          "[security] STRICT_PROD_ENV=true, refusing to start. Fix the variables above and restart.",
        );
        console.error("==================================================");
        process.exit(1);
      }
      console.error(
        "[security] Starting anyway because STRICT_PROD_ENV is not 'true'. Set STRICT_PROD_ENV=true after fixing these.",
      );
      console.error("==================================================");
    }
  }

  await connectDB();

  // Webhook router collections need explicit indexes (production autoIndex is off):
  // the unique key is what stops a retried webhook being forwarded twice.
  try {
    await require("./src/services/whatsapp/bulkAutopilotForwarder").ensureIndexes();
  } catch (err) {
    logger.error("[server] Could not create webhook router indexes", {
      error: err.message,
    });
  }

  const server = http.createServer(app);
  // Long-lived keep-alive behind load balancers (ALB/Nginx default 60s).
  server.keepAliveTimeout = 65 * 1000;
  server.headersTimeout = 66 * 1000;
  initSocket(server);
  // Live AI phone calls: Plivo streams call audio to /api/voice/stream/… on this server.
  require("./src/services/voice/realtime/streamServer").attach(server);

  require("./src/scripts/startupMigrations")
    .runStartupMigrations()
    .catch((err) =>
      logger.error("[server] startup migrations failed", {
        error: err.message,
      }),
    );

  server.listen(env.port, async () => {
    // Production safety warnings (sirf log, kuch rokta nahi)
    if (env.nodeEnv === "production") {
      const weak = (v) =>
        !v || String(v).includes("change_me") || String(v).length < 32;
      if (
        weak(process.env.JWT_ACCESS_SECRET) ||
        weak(process.env.JWT_REFRESH_SECRET)
      ) {
        console.warn(
          "[security] JWT secrets weak/default hain. 64+ character random secrets lagao.",
        );
      }
      if (!process.env.META_WHATSAPP_APP_SECRET) {
        console.warn(
          "[security] META_WHATSAPP_APP_SECRET khali hai: WhatsApp webhook signature check skip hoga.",
        );
      }
      if (process.env.COOKIE_SECURE !== "true") {
        console.warn(
          "[security] COOKIE_SECURE true nahi hai (HTTPS par true hona chahiye).",
        );
      }
    }
    logger.info(`[server] Listening on port ${env.port} (${env.nodeEnv})`);

    // Email domain authentication: light re-check of pending DNS every 30 min.
    if (require("./src/services/email/brevoSenders").configured()) {
      setInterval(
        () =>
          require("./src/services/email/emailSenderService")
            .recheckPending()
            .catch(() => {}),
        30 * 60 * 1000,
      ).unref();
    }

    startBulkWorker().catch((err) => {
      logger.error("[server] Failed to start bulk worker", {
        error: err.message,
      });
    });

    // BulkAutopilot webhook forwarding: retries undelivered events from the
    // durable outbox. No-op unless BULKAUTOPILOT_ENABLED=true.
    try {
      require("./src/services/whatsapp/bulkAutopilotForwarder").startForwardWorker();
    } catch (err) {
      logger.error("[server] Failed to start BulkAutopilot forward worker", {
        error: err.message,
      });
    }

    // Strict tenant mode: no tenant context at startup -> reading platform creds throws.
    // Then skip the platform sender check (do not break the catch-up sweep below).
    let metaReady = false;
    try {
      metaReady = Boolean(
        env.metaWhatsapp.accessToken && env.metaWhatsapp.phoneNumberId,
      );
    } catch (_) {
      metaReady = false;
    }

    if (!metaReady) {
      logger.warn(
        "[server] Meta WhatsApp is not configured — set META_WHATSAPP_ACCESS_TOKEN and META_WHATSAPP_PHONE_NUMBER_ID.",
      );
    } else {
      logger.info(
        `[server] Meta WhatsApp configured. Phone Number ID: ${env.metaWhatsapp.phoneNumberId}`,
      );

      // Validate the sender asset at startup. This catches the most common
      // Meta mistakes (wrong token, WABA, or Phone Number ID) before a lead
      // is created and a message mysteriously fails in the background.
      try {
        const info = await metaWhatsappClient.getAccountInfo();
        logger.info("[server] Meta sender verified.", {
          phoneNumber: info.phoneNumber,
          verifiedName: info.verifiedName,
          qualityRating: info.qualityRating,
        });
      } catch (err) {
        logger.error(
          "[server] Meta sender verification failed. Outbound WhatsApp will not work until the token/Phone Number ID are corrected.",
          {
            error: err.metaError || err.response?.data || err.message,
            code: err.code,
          },
        );
      }

      // Make sure Meta has this app subscribed to the WABA so inbound messages
      // and delivery/read status events can reach this backend. If another app
      // (for example n8n) owns the same Meta App webhook, set
      // META_WHATSAPP_AUTO_SUBSCRIBE=false and use the forwarding setup in
      // WHATSAPP_SETUP.md instead of replacing that callback URL blindly.
      if (
        env.metaWhatsapp.businessAccountId &&
        env.metaWhatsapp.autoSubscribe
      ) {
        try {
          await metaWhatsappClient.ensureWabaSubscription();
          logger.info(
            "[server] Meta WABA webhook subscription request succeeded.",
          );
        } catch (err) {
          logger.error(
            "[server] Could not subscribe this app to the Meta WABA. Inbound webhooks may not arrive.",
            {
              error: err.metaError || err.response?.data || err.message,
              code: err.code,
            },
          );
        }
      } else if (!env.metaWhatsapp.businessAccountId) {
        logger.warn(
          "[server] META_WHATSAPP_BUSINESS_ACCOUNT_ID is missing — cannot configure WABA webhook subscription.",
        );
      }
    }

    // Retry any lead whose opening template failed while the server was down
    // or Meta was temporarily unavailable. startConversation() is idempotent.
    try {
      const User = require("./src/models/User");
      const Organization = require("./src/models/Organization");
      const orgService = require("./src/services/saas/orgService");
      // SaaS: one sweep per company workspace (its owner id), inside that
      // company's tenant context so its own WhatsApp number is used.
      const owners = env.saas.enabled
        ? (
            await Organization.find({
              status: { $in: ["trialing", "active", "past_due"] },
            })
              .select("ownerUserId")
              .lean()
          ).map((o) => ({ _id: o.ownerUserId }))
        : await User.find({
            role: { $in: ["broker", "admin"] },
            isActive: true,
          })
            .select("_id")
            .lean();
      for (const owner of owners) {
        orgService
          .runForOwner(owner._id, () =>
            conversationEngine.catchUpPendingConversations(owner._id),
          )
          .catch((err) =>
            logger.error(
              `[server] Pending WhatsApp auto-start failed for owner ${owner._id}`,
              { error: err.message },
            ),
          );
      }
    } catch (err) {
      logger.warn("[server] Could not run pending WhatsApp auto-start sweep", {
        error: err.message,
      });
    }
  });

  startDailyReportScheduler();
  require("./src/services/scheduler/dailyReportScheduler").startWeeklyReportScheduler();
  require("./src/services/visits/visitConfirmation").startVisitConfirmationScheduler();
  require("./src/services/followups/followUpAutomation").startFollowUpScheduler();
  require("./src/services/voice/voiceService").startAutoCallScheduler();
  require("./src/services/budget/budgetService").startBudgetScheduler();
  require("./src/services/compliance/dataProtection").startPurgeScheduler();

  // Graceful shutdown
  const shutdown = (signal) => {
    logger.info(`[server] Received ${signal}, shutting down gracefully...`);
    stopBulkWorker();
    try {
      require("./src/services/whatsapp/bulkAutopilotForwarder").stopForwardWorker();
    } catch (_) {
      /* ignore */
    }
    server.close(() => {
      logger.info("[server] Closed remaining connections.");
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));

  process.on("unhandledRejection", (reason) => {
    logger.error("[server] Unhandled promise rejection:", reason);
  });
})();
