const asyncHandler = require("../utils/asyncHandler");
const WhatsAppTemplateAsset = require("../models/WhatsAppTemplateAsset");
const Organization = require("../models/Organization");
const tenantContext = require("../context/tenantContext");
const orgService = require("../services/saas/orgService");
const ApiError = require("../utils/ApiError");
const ApiResponse = require("../utils/ApiResponse");
const env = require("../config/env");
const metaWhatsappClient = require("../services/whatsapp/metaWhatsappClient");
const { handleWebhook } = require("../services/whatsapp/webhookHandler");
const settingsService = require("../services/settings/settingsService");
const logger = require("../utils/logger");
const openingTemplateService = require("../services/whatsapp/openingTemplateService");
const axios = require("axios");
const { safeEqual } = require("../utils/safeCompare"); // B6

/**
 * GET /api/whatsapp/webhook
 * One-time handshake Meta performs when you register/verify the webhook URL
 * in the Meta App Dashboard (WhatsApp -> Configuration -> Webhook).
 *
 * Meta sends:
 * hub.mode=subscribe
 * hub.verify_token=<the token entered in Meta Dashboard>
 * hub.challenge=<random string>
 *
 * If the token matches, echo hub.challenge back as plain text.
 */

const verifyWebhook = asyncHandler(async (req, res) => {
  // Parse query parameters directly from the request URL.
  // This avoids relying on Express's req.query parser.
  const queryString = (req.originalUrl || req.url).split("?")[1] || "";
  const params = new URLSearchParams(queryString);

  const mode = params.get("hub.mode")?.trim();
  const token = params.get("hub.verify_token")?.trim();
  const challenge = params.get("hub.challenge")?.trim();

  const configuredToken = env.metaWhatsapp.verifyToken;

  if (
    mode === "subscribe" &&
    configuredToken &&
    safeEqual(token, configuredToken) &&
    challenge
  ) {
    logger.info("[whatsapp] Webhook verification succeeded");

    return res.status(200).type("text/plain").send(challenge);
  }

  // Do not log the actual verify token.
  logger.warn("[whatsapp] Webhook verification failed", {
    modeReceived: mode || null,
    tokenReceived: Boolean(token),
    tokenConfigured: Boolean(configuredToken),
    challengeReceived: Boolean(challenge),
    requestUrlHasQuery: queryString.length > 0,
  });

  return res.sendStatus(403);
});

// const verifyWebhook = asyncHandler(async (req, res) => {
//   // Express may return an array when query parameters are repeated.
//   const getQueryValue = (value) => {
//     const normalizedValue = Array.isArray(value) ? value[0] : value;

//     return typeof normalizedValue === "string"
//       ? normalizedValue.trim()
//       : normalizedValue;
//   };

//   const mode = getQueryValue(req.query["hub.mode"]);
//   const token = getQueryValue(req.query["hub.verify_token"]);
//   const challenge = getQueryValue(req.query["hub.challenge"]);

//   const configuredToken = env.metaWhatsapp.verifyToken;

//   if (
//     mode === "subscribe" &&
//     configuredToken &&
//     token === configuredToken &&
//     challenge
//   ) {
//     logger.info("[whatsapp] Webhook verification succeeded");
//     return res.status(200).type("text/plain").send(challenge);
//   }

//   // Never log the actual verify token.
//   logger.warn("[whatsapp] Webhook verification failed", {
//     modeReceived: mode,
//     tokenReceived: Boolean(token),
//     tokenConfigured: Boolean(configuredToken),
//     challengeReceived: Boolean(challenge),
//     tokenType: Array.isArray(req.query["hub.verify_token"])
//       ? "array"
//       : typeof req.query["hub.verify_token"],
//   });

//   return res.sendStatus(403);
// });

/**
 * POST /api/whatsapp/webhook
 * Public endpoint (no auth) — this is the URL you register in the Meta App
 * Dashboard under WhatsApp -> Configuration -> Webhook, subscribed to the
 * "messages" field.
 *
 * Always responds 200 quickly; Meta retries on anything else.
 */
async function recordWebhookHealth(payload) {
  const entries = Array.isArray(payload?.entry) ? payload.entry : [];
  const wabaIds = [
    ...new Set(
      entries.map((entry) => String(entry?.id || "").trim()).filter(Boolean),
    ),
  ];
  if (!wabaIds.length) return;
  const now = new Date();
  const set = { "whatsapp.webhookLastReceivedAt": now };
  const hasMessage = entries.some((entry) =>
    (entry.changes || []).some(
      (change) =>
        Array.isArray(change?.value?.messages) &&
        change.value.messages.length > 0,
    ),
  );
  if (hasMessage) set["whatsapp.webhookLastMessageAt"] = now;
  const filter = {
    $or: [
      { "whatsapp.businessAccountId": { $in: wabaIds } },
      { "extraNumbers.businessAccountId": { $in: wabaIds } },
    ],
  };
  const affected = await Organization.find(filter).select("_id").lean();
  if (!affected.length) return;
  await Organization.updateMany(filter, { $set: set });
  // Per-number heartbeat for extra numbers (used by that number's setup checklist).
  const extraIds = new Set();
  for (const entry of entries)
    for (const change of entry.changes || []) {
      const pid = change?.value?.metadata?.phone_number_id;
      if (pid) extraIds.add(String(pid));
    }
  for (const pid of extraIds) {
    await Organization.updateOne(
      { "extraNumbers.phoneNumberId": pid },
      { $set: { "extraNumbers.$[n].webhookLastReceivedAt": now } },
      { arrayFilters: [{ "n.phoneNumberId": pid }] },
    ).catch(() => {});
  }
  affected.forEach((org) => orgService.invalidate(org._id));
}

const receiveWebhook = asyncHandler(async (req, res) => {
  logger.info(`[whatsapp] Webhook hit: object=${req.body?.object}`);

  // Respond immediately. AI processing may take longer than Meta's
  // expected webhook response time.
  res.status(200).json({ ok: true });

  recordWebhookHealth(req.body).catch((err) =>
    logger.warn("[whatsapp] Could not update webhook heartbeat", {
      error: err.message,
    }),
  );
  handleWebhook(req.body).catch((err) =>
    logger.error("[whatsapp] Unhandled webhook processing error", {
      error: err.message,
    }),
  );
});

/**
 * POST /api/whatsapp/webhook/forward
 *
 * Optional bridge for deployments where the SAME Meta App webhook is already
 * owned by n8n. n8n can forward the raw Meta JSON to this endpoint with
 * X-PropAI-Webhook-Secret.
 *
 * This endpoint intentionally does not require a user JWT because it is
 * machine-to-machine. Keep the secret private.
 */
const receiveForwardedWebhook = asyncHandler(async (req, res) => {
  if (!env.metaWhatsapp.forwardSecret) {
    return res.sendStatus(404);
  }

  const supplied = req.get("X-PropAI-Webhook-Secret");

  if (!supplied || !safeEqual(supplied, env.metaWhatsapp.forwardSecret)) {
    return res.sendStatus(401);
  }

  logger.info(`[whatsapp] Forwarded webhook hit: object=${req.body?.object}`);

  res.status(200).json({ ok: true });

  recordWebhookHealth(req.body).catch((err) =>
    logger.warn("[whatsapp] Could not update forwarded webhook heartbeat", {
      error: err.message,
    }),
  );
  handleWebhook(req.body).catch((err) =>
    logger.error("[whatsapp] Unhandled forwarded webhook processing error", {
      error: err.message,
    }),
  );
});

/**
 * POST /api/whatsapp/send-test
 *
 * Manual/dev utility to confirm the Meta WhatsApp Cloud API integration can
 * actually send.
 *
 * Like every free-text send, this only works within 24h of the target number
 * having messaged your WhatsApp number at least once.
 *
 * Use send-test-template below to reach a brand-new number.
 */
const sendTest = asyncHandler(async (req, res) => {
  const { phone, text } = req.body;

  if (!phone || !text) {
    throw ApiError.badRequest("phone and text are required");
  }

  const settings = await settingsService.getOrCreateSettings();

  if (settings.whatsappDisconnected) {
    throw ApiError.badRequest(
      "WhatsApp is disconnected for your account — reconnect it from Settings first",
    );
  }

  const { messageId } = await metaWhatsappClient.sendTextMessage({
    phone,
    text,
  });

  return new ApiResponse(200, { messageId }, "Message sent").send(res);
});

/**
 * POST /api/whatsapp/send-test-template
 *
 * Dev utility to send the configured opening TEMPLATE to any number,
 * bypassing the 24h window rule.
 *
 * Useful to confirm the approved template works before wiring it into the
 * real lead-creation flow.
 */
const sendTestTemplate = asyncHandler(async (req, res) => {
  const {
    phone,
    templateName: requestedTemplateName,
    languageCode: requestedLanguage,
    headerSampleValues = [],
    bodySampleValues = [],
    confirmRecipient,
    headerMediaUrl,
  } = req.body || {};

  if (!phone)
    throw ApiError.badRequest("Test recipient phone number is required");
  const phoneDigits = String(phone).replace(/\D/g, "");
  if (phoneDigits.length < 7 || phoneDigits.length > 15) {
    throw ApiError.badRequest(
      "Enter a valid international phone number, including country code.",
    );
  }
  if (confirmRecipient !== true) {
    throw ApiError.badRequest(
      "Confirm that this is your own number or a recipient who has agreed to receive this test message.",
    );
  }

  const settings = await settingsService.getOrCreateSettings();
  if (settings.whatsappDisconnected) {
    throw ApiError.badRequest(
      "WhatsApp messaging is paused for this workspace. Resume messaging before sending a test.",
    );
  }

  const orgWa = tenantContext.getOrg()?.whatsapp || {};
  const fallbackName =
    orgWa.openingTemplateName || settings.openingTemplate?.name;
  const fallbackLanguage =
    orgWa.openingTemplateLanguage || settings.openingTemplate?.language;
  const templateName = String(
    requestedTemplateName || fallbackName || "",
  ).trim();
  const templateLanguage = String(
    requestedLanguage || fallbackLanguage || "en_US",
  ).trim();
  if (!templateName)
    throw ApiError.badRequest(
      "No approved WhatsApp template is configured. Select an approved template first.",
    );

  const templates = await fetchMetaTemplates();
  const template = templates.find(
    (item) =>
      item.name === templateName &&
      item.language === templateLanguage &&
      String(item.status).toUpperCase() === "APPROVED",
  );
  if (!template)
    throw ApiError.badRequest(
      "This template is not approved for the connected WhatsApp Business Account. Refresh the template list and try again.",
    );

  if (
    !Array.isArray(headerSampleValues) ||
    headerSampleValues.length > 20 ||
    !Array.isArray(bodySampleValues) ||
    bodySampleValues.length > 20
  ) {
    throw ApiError.badRequest(
      "Template test accepts up to 20 sample values per component.",
    );
  }
  if (
    [...headerSampleValues, ...bodySampleValues].some(
      (value) => String(value ?? "").length > 1024,
    )
  ) {
    throw ApiError.badRequest(
      "Each template sample value must be 1,024 characters or fewer.",
    );
  }

  const components = [];
  const supplied = {
    HEADER: Array.isArray(headerSampleValues)
      ? headerSampleValues.map((v) => String(v ?? "").trim())
      : [],
    BODY: Array.isArray(bodySampleValues)
      ? bodySampleValues.map((v) => String(v ?? "").trim())
      : [],
  };
  for (const component of template.components || []) {
    const type = String(component.type || "").toUpperCase();
    if (!["HEADER", "BODY"].includes(type)) continue;
    const format = String(component.format || "").toUpperCase();
    if (type === "HEADER" && format && format !== "TEXT") {
      // Media header (image / video / document): use the URL given, else the
      // image saved with the template, else Meta's own sample file.
      if (!["IMAGE", "VIDEO", "DOCUMENT"].includes(format)) {
        throw ApiError.badRequest(
          "This template's header type can't be sent as a test. Choose another template.",
        );
      }
      let link = String(headerMediaUrl || "").trim();
      if (!link) {
        const asset = await WhatsAppTemplateAsset.findOne({
          ownerId: req.user.id,
          name: templateName,
          language: templateLanguage,
        }).lean();
        link = asset?.imageUrl || component.example?.header_handle?.[0] || "";
      }
      if (!/^https:\/\//i.test(link)) {
        throw ApiError.badRequest(
          `This template has a ${format.toLowerCase()} header. Add a public HTTPS ${format.toLowerCase()} link to send the test.`,
        );
      }
      const key = format.toLowerCase();
      components.push({
        type: "header",
        parameters: [{ type: key, [key]: { link } }],
      });
      continue;
    }
    const text = String(component.text || "");
    const indexes = [
      ...new Set(
        [...text.matchAll(/\{\{(\d+)\}\}/g)].map((match) => Number(match[1])),
      ),
    ].sort((a, b) => a - b);
    if (!indexes.length) continue;
    const values = supplied[type];
    const required = Math.max(...indexes);
    if (
      values.length < required ||
      indexes.some((index) => !values[index - 1])
    ) {
      throw ApiError.badRequest(
        `Template ${type.toLowerCase()} needs ${required} non-empty sample value(s).`,
      );
    }
    const parameters = indexes.map((index) => ({
      type: "text",
      text: values[index - 1],
    }));
    components.push({ type: type.toLowerCase(), parameters });
  }

  const { messageId } = await metaWhatsappClient.sendTemplateMessage({
    // Meta's `to` field should be a normalized country-code-prefixed number.
    phone: phoneDigits,
    templateName,
    languageCode: templateLanguage,
    components,
  });

  // The first-message onboarding milestone is server-owned and ticks only
  // after Meta accepts a real template message for this tenant.
  const org = tenantContext.getOrg();
  if (messageId && org?._id) {
    try {
      await Organization.updateOne(
        { _id: org._id },
        { $set: { "onboarding.firstMessageDone": true } },
      );
      orgService.invalidate(org._id);
    } catch (milestoneError) {
      // A persistence hiccup must not turn a Meta-accepted send into a reported
      // send failure; the customer should not accidentally send a duplicate.
      logger.error(
        "[whatsapp] Test message accepted but onboarding milestone did not persist",
        {
          organizationId: String(org._id),
          messageId,
          error: milestoneError.message,
        },
      );
    }
  }
  return new ApiResponse(
    200,
    {
      messageId,
      templateName,
      languageCode: templateLanguage,
      acceptedByMeta: true,
    },
    "Meta accepted the test message. Delivery status will arrive through the webhook.",
  ).send(res);
});

/**
 * GET /api/whatsapp/diagnostics
 *
 * Verifies the configured sender and WABA mapping.
 */
const diagnostics = asyncHandler(async (req, res) => {
  const configured = Boolean(
    env.metaWhatsapp.accessToken &&
    env.metaWhatsapp.phoneNumberId &&
    env.metaWhatsapp.businessAccountId,
  );

  if (!configured) {
    throw ApiError.badRequest("Meta WhatsApp credentials are incomplete");
  }

  try {
    const result = await metaWhatsappClient.verifyConfiguration();
    let webhookSubscription = {
      status: "unknown",
      subscribed: null,
      message: "Subscription state could not be checked.",
    };
    try {
      const subscriptions = await metaWhatsappClient.getWabaSubscriptions();
      const rows = Array.isArray(subscriptions?.data) ? subscriptions.data : [];
      const currentAppId = String(env.metaWhatsapp.appId || "");
      const isSubscribed = rows.some((row) => {
        const app = row?.whatsapp_business_api_data || row;
        return (
          currentAppId && String(app?.id || row?.id || "") === currentAppId
        );
      });
      webhookSubscription = {
        status: isSubscribed ? "subscribed" : "not_subscribed",
        subscribed: isSubscribed,
        message: isSubscribed
          ? "Meta app subscription is active for this WhatsApp Business Account."
          : "Meta app is not listed as subscribed to this WhatsApp Business Account.",
      };
    } catch (subscriptionErr) {
      webhookSubscription = {
        status: "unknown",
        subscribed: null,
        message:
          subscriptionErr.message || "Could not check Meta subscription.",
      };
    }
    const org = tenantContext.getOrg();

    return new ApiResponse(
      200,
      {
        provider: "meta_cloud_api",
        apiVersion: env.metaWhatsapp.apiVersion,
        phoneNumberId: env.metaWhatsapp.phoneNumberId,
        businessAccountId: env.metaWhatsapp.businessAccountId,
        phoneNumberBelongsToWaba: result.phoneNumberBelongsToWaba,
        sender: result.account,
        wabaPhoneNumbers: result.wabaPhoneNumbers,
        webhookSubscription,
        webhookLastReceivedAt: org?.whatsapp?.webhookLastReceivedAt || null,
        webhookLastMessageAt: org?.whatsapp?.webhookLastMessageAt || null,
      },
      "Meta WhatsApp configuration verified",
    ).send(res);
  } catch (err) {
    return new ApiResponse(
      502,
      {
        provider: "meta_cloud_api",
        phoneNumberId: env.metaWhatsapp.phoneNumberId,
        businessAccountId: env.metaWhatsapp.businessAccountId,
        ok: false,
        metaError: err.metaError ||
          err.response?.data?.error || {
            message: err.message,
            code: err.code,
          },
      },
      "Meta WhatsApp configuration verification failed",
    ).send(res);
  }
});

/**
 * GET /api/whatsapp/status
 *
 * Reports whether Meta WhatsApp Cloud API is configured, the connected
 * number (best-effort, straight from Meta), and whether this org has hit
 * "Disconnect" on the Settings page.
 */
const getStatus = asyncHandler(async (req, res) => {
  const configured = Boolean(
    env.metaWhatsapp.accessToken && env.metaWhatsapp.phoneNumberId,
  );

  const settings = await settingsService.getOrCreateSettings();

  let phoneNumber = null;
  let verifiedName = null;
  let liveStatus = null;
  let qualityRating = null;

  if (configured) {
    try {
      const info = await metaWhatsappClient.getAccountInfo();

      phoneNumber = info.phoneNumber;
      verifiedName = info.verifiedName;
      liveStatus = info.status;
      qualityRating = info.qualityRating;
    } catch (err) {
      logger.warn(
        "[whatsapp] Could not fetch Meta account info for status page",
        {
          error: err.response?.data || err.message,
        },
      );
    }
  }

  return new ApiResponse(200, {
    provider: "meta_cloud_api",
    configured,
    phoneNumberId: configured ? env.metaWhatsapp.phoneNumberId : null,
    businessAccountId: env.metaWhatsapp.businessAccountId,
    apiVersion: env.metaWhatsapp.apiVersion,
    phoneNumber,
    verifiedName,
    liveStatus,
    qualityRating,
    openingTemplateConfigured: Boolean(
      tenantContext.getOrg()?.whatsapp?.openingTemplateName ||
      settings.openingTemplate?.name,
    ),
    openingTemplateName:
      tenantContext.getOrg()?.whatsapp?.openingTemplateName ||
      settings.openingTemplate?.name ||
      null,
    openingTemplateLanguage:
      tenantContext.getOrg()?.whatsapp?.openingTemplateLanguage ||
      settings.openingTemplate?.language ||
      null,
    disconnected: settings.whatsappDisconnected,
    webhookLastReceivedAt:
      tenantContext.getOrg()?.whatsapp?.webhookLastReceivedAt || null,
    webhookLastMessageAt:
      tenantContext.getOrg()?.whatsapp?.webhookLastMessageAt || null,
  }).send(res);
});

/**
 * POST /api/whatsapp/disconnect
 *
 * Stops AI auto-replies and manual/test sends for this org.
 * Does NOT touch the underlying Meta WhatsApp number.
 */
const disconnect = asyncHandler(async (req, res) => {
  const settings = await settingsService.updateSettings({
    whatsappDisconnected: true,
  });

  return new ApiResponse(200, { settings }, "WhatsApp disconnected").send(res);
});

/**
 * POST /api/whatsapp/repair-subscription — re-subscribe the current tenant's WABA.
 */
const repairSubscription = asyncHandler(async (req, res) => {
  if (
    !env.metaWhatsapp.accessToken ||
    !env.metaWhatsapp.phoneNumberId ||
    !env.metaWhatsapp.businessAccountId
  ) {
    throw ApiError.badRequest(
      "Connect a WhatsApp Business number before repairing its webhook subscription.",
    );
  }
  try {
    await metaWhatsappClient.ensureWabaSubscription();
    return new ApiResponse(
      200,
      { repaired: true },
      "Meta app re-subscribed to this WhatsApp Business Account.",
    ).send(res);
  } catch (err) {
    const metaError = err.metaError || err.response?.data?.error;
    throw new ApiError(
      502,
      metaError?.message ||
        err.message ||
        "Could not repair Meta webhook subscription. Reconnect with Facebook and retry.",
      { code: err.code || "WEBHOOK_SUBSCRIPTION_REPAIR_FAILED" },
    );
  }
});

/**
 * POST /api/whatsapp/reconnect
 */
const reconnect = asyncHandler(async (req, res) => {
  const settings = await settingsService.updateSettings({
    whatsappDisconnected: false,
  });

  return new ApiResponse(200, { settings }, "WhatsApp reconnected").send(res);
});

async function fetchMetaTemplates() {
  // Always the CURRENT organization's own WABA (cached per org + WABA).
  try {
    return await openingTemplateService.getTemplates({ force: true });
  } catch (err) {
    if (
      err.code === "WHATSAPP_NOT_CONNECTED" ||
      err.code === "TENANT_CONTEXT_MISSING"
    ) {
      throw ApiError.badRequest(err.message, { code: err.code });
    }
    throw err;
  }
}

async function addTemplateAssets(templates, ownerId) {
  const assets = await WhatsAppTemplateAsset.find({ ownerId }).lean();
  const byKey = new Map(
    assets.map((asset) => [`${asset.name}::${asset.language}`, asset]),
  );
  return templates.map((template) => {
    const asset = byKey.get(`${template.name}::${template.language}`);
    return {
      ...template,
      imageUrl: asset?.imageUrl || "",
      bodyText:
        asset?.bodyText ||
        (template.components || []).find(
          (part) => String(part.type).toUpperCase() === "BODY",
        )?.text ||
        "",
    };
  });
}

async function uploadTemplateImageToMeta(imageUrl) {
  if (!env.metaWhatsapp.appId)
    throw ApiError.badRequest(
      "Image-header templates need META_APP_ID configured on the server.",
    );
  let parsedUrl;
  try {
    parsedUrl = new URL(imageUrl);
  } catch {
    throw ApiError.badRequest(
      "Header image must be a valid HTTPS Cloudinary URL.",
    );
  }
  if (
    parsedUrl.protocol !== "https:" ||
    !["res.cloudinary.com", "cloudinary.com"].includes(
      parsedUrl.hostname.toLowerCase(),
    )
  ) {
    throw ApiError.badRequest(
      "WhatsApp template header image should be uploaded to this app first (Cloudinary HTTPS URL required).",
    );
  }
  const imageResponse = await axios.get(imageUrl, {
    responseType: "arraybuffer",
    timeout: 20000,
    maxContentLength: 8 * 1024 * 1024,
  });
  const buffer = Buffer.from(imageResponse.data);
  const mime = String(
    imageResponse.headers["content-type"] || "image/jpeg",
  ).split(";")[0];
  if (!mime.startsWith("image/"))
    throw ApiError.badRequest("No valid image at the template header URL.");
  if (buffer.length > 5 * 1024 * 1024)
    throw ApiError.badRequest("Template header image must be under 5 MB.");
  const init = await axios.post(
    `https://graph.facebook.com/${env.metaWhatsapp.apiVersion}/${env.metaWhatsapp.appId}/uploads`,
    null,
    {
      params: {
        file_length: buffer.length,
        file_type: mime,
        access_token: env.metaWhatsapp.accessToken,
      },
      timeout: 20000,
    },
  );
  const sessionId = init.data?.id;
  if (!sessionId)
    throw ApiError.badRequest(
      "Could not start the Meta image upload. Check META_APP_ID and token permissions.",
    );
  const uploaded = await axios.post(
    `https://graph.facebook.com/${env.metaWhatsapp.apiVersion}/${sessionId}`,
    buffer,
    {
      headers: {
        Authorization: `OAuth ${env.metaWhatsapp.accessToken}`,
        "Content-Type": "application/octet-stream",
        file_offset: "0",
      },
      timeout: 30000,
      maxBodyLength: 8 * 1024 * 1024,
    },
  );
  const handle = uploaded.data?.h;
  if (!handle)
    throw ApiError.badRequest("Meta did not return an image handle.");
  return handle;
}

/** DELETE /api/whatsapp/templates/:name — delete a Meta template by name. */
const deleteTemplate = asyncHandler(async (req, res) => {
  const name = String(req.params?.name || "")
    .trim()
    .toLowerCase();
  if (!/^[a-z0-9]+(?:_[a-z0-9]+)*$/.test(name)) {
    throw ApiError.badRequest("Invalid template name.");
  }
  if (!env.metaWhatsapp.accessToken || !env.metaWhatsapp.businessAccountId) {
    throw ApiError.badRequest("Connect your WhatsApp account first.");
  }

  try {
    await axios.delete(
      `https://graph.facebook.com/${env.metaWhatsapp.apiVersion}/${env.metaWhatsapp.businessAccountId}/message_templates`,
      {
        params: { name },
        headers: { Authorization: `Bearer ${env.metaWhatsapp.accessToken}` },
        timeout: 15000,
      },
    );
    await WhatsAppTemplateAsset.deleteMany({ ownerId: req.user.id, name });
    return new ApiResponse(
      200,
      { deleted: true, name },
      "WhatsApp template deleted from Meta",
    ).send(res);
  } catch (err) {
    const metaError = err.response?.data?.error;
    logger.warn("[whatsapp] Template delete failed", {
      name,
      error: metaError || err.message,
    });
    throw new ApiError(
      err.response?.status && err.response.status < 500 ? 400 : 502,
      metaError?.error_user_msg ||
        metaError?.message ||
        "Could not delete the template from Meta.",
      metaError || null,
    );
  }
});

/** GET /api/whatsapp/templates — approved templates only, used by the sender. */
const listApprovedTemplates = asyncHandler(async (req, res) => {
  try {
    const templates = await addTemplateAssets(
      (await fetchMetaTemplates()).filter(
        (item) => String(item.status).toUpperCase() === "APPROVED",
      ),
      req.user.id,
    );
    return new ApiResponse(
      200,
      { templates, configured: true },
      "Approved templates loaded",
    ).send(res);
  } catch (err) {
    if (err instanceof ApiError) throw err;
    const metaError = err.response?.data?.error;
    logger.error("[whatsapp] Could not list approved templates", {
      error: metaError || err.message,
    });
    throw new ApiError(
      502,
      metaError?.message ||
        "Meta templates could not be loaded. Check WhatsApp permissions and WABA ID.",
    );
  }
});

/** GET /api/whatsapp/templates/all — status catalogue for the Template Manager. */
const listAllTemplates = asyncHandler(async (req, res) => {
  try {
    const templates = await addTemplateAssets(
      await fetchMetaTemplates(),
      req.user.id,
    );
    return new ApiResponse(
      200,
      { templates, configured: true },
      "WhatsApp templates loaded",
    ).send(res);
  } catch (err) {
    if (err instanceof ApiError) throw err;
    const metaError = err.response?.data?.error;
    logger.error("[whatsapp] Could not load template catalogue", {
      error: metaError || err.message,
    });
    throw new ApiError(
      502,
      metaError?.message ||
        "Meta templates could not be loaded. Check whatsapp_business_management permission and WABA ID.",
    );
  }
});

/** POST /api/whatsapp/templates — create a template in Meta and submit it for review. */
const createTemplate = asyncHandler(async (req, res) => {
  if (!env.metaWhatsapp.accessToken || !env.metaWhatsapp.businessAccountId) {
    throw ApiError.badRequest("Connect your WhatsApp account first.");
  }
  const name = String(req.body?.name || "")
    .trim()
    .toLowerCase();
  const category = String(req.body?.category || "MARKETING")
    .trim()
    .toUpperCase();
  const language = String(req.body?.language || "en_US").trim();
  const bodyText = String(req.body?.bodyText || "").trim();
  const headerText = String(req.body?.headerText || "").trim();
  const headerImageUrl = String(req.body?.headerImageUrl || "").trim();
  const footerText = String(req.body?.footerText || "").trim();
  const rawSamples = Array.isArray(req.body?.sampleValues)
    ? req.body.sampleValues
    : [];
  if (!/^[a-z0-9]+(?:_[a-z0-9]+)*$/.test(name) || name.length > 512) {
    throw ApiError.badRequest(
      "Template names can use lowercase letters, numbers and single underscores only (e.g. property_offer_2026).",
    );
  }
  if (!["MARKETING", "UTILITY"].includes(category))
    throw ApiError.badRequest("Category must be MARKETING or UTILITY.");
  if (!/^[a-z]{2}(?:_[A-Z]{2})?$/.test(language))
    throw ApiError.badRequest("Use a language code like en_US or hi_IN.");
  if (!bodyText || bodyText.length > 1024)
    throw ApiError.badRequest(
      "Body is required and must be at most 1,024 characters.",
    );
  if (headerText.length > 60 || footerText.length > 60)
    throw ApiError.badRequest("Header and footer can be up to 60 characters.");
  const bodyIndexes = [...bodyText.matchAll(/\{\{(\d+)\}\}/g)].map((match) =>
    Number(match[1]),
  );
  if (bodyIndexes.some((value) => value < 1)) {
    throw ApiError.badRequest(
      "Template variables must look like {{1}}, {{2}}.",
    );
  }
  const uniqueIndexes = [...new Set(bodyIndexes)].sort((a, b) => a - b);
  if (uniqueIndexes.some((value, index) => value !== index + 1)) {
    throw ApiError.badRequest(
      "Template variables must be sequential: {{1}}, {{2}}, {{3}} without gaps.",
    );
  }
  const components = [];
  if (headerImageUrl) {
    if (!/^https:\/\//i.test(headerImageUrl))
      throw ApiError.badRequest("Header image URL must use HTTPS.");
    const headerHandle = await uploadTemplateImageToMeta(headerImageUrl);
    components.push({
      type: "HEADER",
      format: "IMAGE",
      example: { header_handle: [headerHandle] },
    });
  } else if (headerText) {
    components.push({ type: "HEADER", format: "TEXT", text: headerText });
  }
  const bodyComponent = { type: "BODY", text: bodyText };
  const variableCount = bodyIndexes.length ? Math.max(...bodyIndexes) : 0;
  if (variableCount > 0) {
    const samples = rawSamples.map((value) => String(value || "").trim());
    if (
      samples.length < variableCount ||
      samples.slice(0, variableCount).some((value) => !value)
    ) {
      throw ApiError.badRequest(
        `Provide ${variableCount} sample value(s) for {{1}} to {{${variableCount}}}.`,
      );
    }
    bodyComponent.example = { body_text: [samples.slice(0, variableCount)] };
  }
  components.push(bodyComponent);
  if (footerText) components.push({ type: "FOOTER", text: footerText });

  try {
    const response = await axios.post(
      `https://graph.facebook.com/${env.metaWhatsapp.apiVersion}/${env.metaWhatsapp.businessAccountId}/message_templates`,
      { name, language, category, components },
      {
        headers: {
          Authorization: `Bearer ${env.metaWhatsapp.accessToken}`,
          "Content-Type": "application/json",
        },
        timeout: 20000,
      },
    );
    const created = response.data || {};
    await WhatsAppTemplateAsset.findOneAndUpdate(
      { ownerId: req.user.id, name, language },
      { $set: { imageUrl: headerImageUrl, bodyText } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
    return new ApiResponse(
      201,
      {
        template: {
          id: created.id || null,
          name,
          language,
          category,
          status: created.status || "PENDING",
          components,
          imageUrl: headerImageUrl,
          bodyText,
        },
        meta: created,
      },
      "Template submitted to Meta for approval. Refresh later to see the status.",
    ).send(res);
  } catch (err) {
    const metaError = err.response?.data?.error;
    logger.warn("[whatsapp] Template creation failed", {
      name,
      category,
      error: metaError || err.message,
    });
    throw new ApiError(
      err.response?.status && err.response.status < 500 ? 400 : 502,
      metaError?.error_user_msg ||
        metaError?.message ||
        "Could not submit the template to Meta. Check the fields.",
      metaError || null,
    );
  }
});

module.exports = {
  verifyWebhook,
  receiveWebhook,
  receiveForwardedWebhook,
  sendTest,
  sendTestTemplate,
  getStatus,
  diagnostics,
  repairSubscription,
  disconnect,
  reconnect,
  listApprovedTemplates,
  listAllTemplates,
  createTemplate,
  deleteTemplate,
};
