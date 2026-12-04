const axios = require("axios");
const env = require("../../config/env");
const logger = require("../../utils/logger");

/**
 * Thin wrapper around the official Meta WhatsApp Cloud API
 * (https://developers.facebook.com/docs/whatsapp/cloud-api).
 *
 * Replaces the old Unipile integration entirely. There is no "chat_id" or
 * per-thread session concept here like Unipile had — every send just needs
 * the buyer's phone number, and Meta itself tracks the 24-hour "customer
 * service window" per phone number on their side.
 *
 * IMPORTANT — Meta's rule that shapes this whole file:
 *   - You may send a free-text (or any non-template) message to a user ONLY
 *     within 24 hours of their LAST message to you.
 *   - Outside that window (including the very first message ever, before
 *     they've messaged you at all), you MUST send an approved message
 *     TEMPLATE. A free-text send outside the window is rejected by Meta
 *     with error code 131047 ("Re-engagement message").
 *   That's why sendTemplateMessage() and sendTextMessage() are kept as two
 *   separate functions instead of one "just send whatever" helper — the
 *   caller (conversationEngine) has to know which situation it's in.
 */

const http = axios.create({ timeout: 20_000 });

// Connection-level Meta errors (expired token, locked/unregistered number,
// missing permission) mean EVERY send for this company will fail. Flag the
// company's WhatsApp status so the dashboard shows a clear "Reconnect" banner
// instead of silent failures. Throttled per company.
const CONNECTION_ERROR_CODES = new Set([
  190, 102, 10, 200, 131031, 131005, 133010, 368, 131042,
]);
const lastFlagAt = new Map();
http.interceptors.response.use(undefined, (error) => {
  try {
    const metaError = error.response?.data?.error;
    const code = Number(metaError?.code);
    const unsupportedId =
      code === 100 && Number(metaError?.error_subcode) === 33;
    if (metaError && (CONNECTION_ERROR_CODES.has(code) || unsupportedId)) {
      const org = require("../../context/tenantContext").getOrg();
      const key = org?._id ? String(org._id) : null;
      if (key && Date.now() - (lastFlagAt.get(key) || 0) > 5 * 60 * 1000) {
        lastFlagAt.set(key, Date.now());
        require("../saas/whatsappConnect")
          .flagRuntimeError(org._id, metaError)
          .catch(() => {});
      }
    }
  } catch {
    /* never let error bookkeeping mask the original error */
  }
  return Promise.reject(error);
});

function assertConfigured() {
  if (!env.metaWhatsapp.accessToken || !env.metaWhatsapp.phoneNumberId) {
    const err = new Error(
      env.saas.enabled
        ? "No WhatsApp number connected — connect one in WhatsApp → Connect number"
        : "Meta WhatsApp Cloud API is not configured — set META_WHATSAPP_ACCESS_TOKEN and META_WHATSAPP_PHONE_NUMBER_ID in the environment",
    );
    err.code = "META_NOT_CONFIGURED";
    throw err;
  }
}

function baseUrl() {
  return `https://graph.facebook.com/${env.metaWhatsapp.apiVersion}/${env.metaWhatsapp.phoneNumberId}`;
}

function headers() {
  return {
    Authorization: `Bearer ${env.metaWhatsapp.accessToken}`,
    "Content-Type": "application/json",
  };
}

/**
 * Normalizes a lead's stored phone number into the bare-digits, country-code
 * prefixed format the Cloud API's `to` field expects (e.g. "919876543210" —
 * no "+", no spaces/dashes). Same canonical shape used across the app for
 * storing phone numbers.
 */
function toWhatsAppNumber(phone) {
  if (!phone) throw new Error("Phone number is required");

  let digits = String(phone).replace(/[^\d]/g, "");

  if (!digits) {
    throw new Error(`Phone number "${phone}" has no digits`);
  }

  // If a lead was entered as a plain 10-digit Indian mobile number, make it
  // WhatsApp-ready automatically. International numbers with an explicit
  // country code are left untouched.
  // Dubai company: 05x… / 5x… / 971 0 5x… -> 971 5x… (invalid ho to purana logic)
  const aeOrg =
    String(require("../../context/tenantContext").getOrg()?.country || "")
      .trim()
      .toUpperCase() === "AE";
  if (aeOrg) {
    const r = require("../../utils/phone").normalizePhone(String(phone), {
      defaultCountry: "AE",
    });
    if (r.ok) return r.phone;
  }

  if (digits.length === 10 && env.metaWhatsapp.defaultCountryCode) {
    digits = `${env.metaWhatsapp.defaultCountryCode}${digits}`;
  }

  return digits;
}

function extractMessageId(data) {
  return data?.messages?.[0]?.id || null;
}

function isWithin24HourWindow(lastInboundAt, now = Date.now()) {
  if (!lastInboundAt) return false;

  const inbound = new Date(lastInboundAt).getTime();

  if (!Number.isFinite(inbound)) return false;

  const elapsed = now - inbound;

  return elapsed >= 0 && elapsed < 24 * 60 * 60 * 1000;
}

/**
 * Sends an approved message TEMPLATE.
 *
 * This is the ONLY legal way to send the very first, business-initiated
 * message to a lead, or to re-open a conversation that has gone stale
 * past the 24-hour window.
 */
async function sendTemplateMessage({
  phone,
  templateName,
  languageCode,
  components = [],
}) {
  assertConfigured();

  if (!languageCode) {
    throw new Error("WhatsApp template language is required");
  }

  if (!templateName) {
    throw new Error("No WhatsApp template name provided for this send");
  }

  const payload = {
    messaging_product: "whatsapp",
    to: toWhatsAppNumber(phone),
    type: "template",
    template: {
      name: templateName,
      language: {
        code: languageCode,
      },
      ...(components.length ? { components } : {}),
    },
  };

  try {
    const { data } = await http.post(`${baseUrl()}/messages`, payload, {
      headers: headers(),
    });

    return {
      messageId: extractMessageId(data),
      raw: data,
    };
  } catch (err) {
    const metaError = err.response?.data?.error;

    const message =
      metaError?.message || err.message || "Meta WhatsApp template send failed";

    const apiError = new Error(message);

    apiError.code = metaError?.code || "META_TEMPLATE_SEND_FAILED";

    apiError.metaError = metaError || null;
    apiError.response = err.response;

    throw apiError;
  }
}

/**
 * Sends a plain free-text message.
 *
 * Only valid within the 24h customer service window.
 */
async function sendTextMessage({ phone, text }) {
  assertConfigured();

  const payload = {
    messaging_product: "whatsapp",
    to: toWhatsAppNumber(phone),
    type: "text",
    text: {
      body: text,
      preview_url: false,
    },
  };

  try {
    const { data } = await http.post(`${baseUrl()}/messages`, payload, {
      headers: headers(),
    });

    return {
      messageId: extractMessageId(data),
      raw: data,
    };
  } catch (err) {
    const metaError = err.response?.data?.error;

    // 131047 = "Message failed to send because more than 24 hours have
    // passed since the customer last replied" — surface this distinctly so
    // callers can decide whether to fall back to a template instead of just
    // logging a generic axios error.
    if (metaError?.code === 131047) {
      const windowErr = new Error(
        "WHATSAPP_24H_WINDOW_CLOSED: " +
          (metaError.message || "Re-engagement message"),
      );

      windowErr.code = "WHATSAPP_24H_WINDOW_CLOSED";
      windowErr.metaError = metaError;

      throw windowErr;
    }

    const apiError = new Error(
      metaError?.message || err.message || "Meta WhatsApp message send failed",
    );

    apiError.code = metaError?.code || "META_WHATSAPP_SEND_FAILED";

    apiError.metaError = metaError || null;
    apiError.response = err.response;

    throw apiError;
  }
}

/**
 * Reply-button message (max 3 buttons, title ≤ 20 chars). Only valid inside
 * the 24h window. The customer's tap arrives as an "interactive" message
 * whose text is the button title. Falls back to plain text if Meta rejects
 * the interactive payload for any reason other than the 24h window.
 */
async function sendButtonsMessage({ phone, text, buttons = [] }) {
  assertConfigured();
  const list = buttons.slice(0, 3).map((b, i) => ({
    type: "reply",
    reply: {
      id: String(b.id || `btn_${i + 1}`).slice(0, 256),
      title: String(b.title || "").slice(0, 20),
    },
  }));
  const payload = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: toWhatsAppNumber(phone),
    type: "interactive",
    interactive: {
      type: "button",
      body: { text: String(text).slice(0, 1024) },
      action: { buttons: list },
    },
  };
  try {
    const { data } = await http.post(`${baseUrl()}/messages`, payload, {
      headers: headers(),
    });
    return { messageId: extractMessageId(data), raw: data, interactive: true };
  } catch (err) {
    const metaError = err.response?.data?.error;
    if (metaError?.code === 131047) {
      const windowErr = new Error(
        "WHATSAPP_24H_WINDOW_CLOSED: " +
          (metaError.message || "Re-engagement message"),
      );
      windowErr.code = "WHATSAPP_24H_WINDOW_CLOSED";
      windowErr.metaError = metaError;
      throw windowErr;
    }
    // Interactive not accepted → same message as plain text.
    return sendTextMessage({ phone, text });
  }
}

async function sendImageMessage({ phone, imageUrl, caption }) {
  assertConfigured();

  if (!imageUrl) {
    throw new Error("Image URL is required");
  }

  const payload = {
    messaging_product: "whatsapp",
    to: toWhatsAppNumber(phone),
    type: "image",
    image: {
      link: imageUrl,
      ...(caption ? { caption } : {}),
    },
  };

  try {
    const { data } = await http.post(`${baseUrl()}/messages`, payload, {
      headers: headers(),
    });

    return {
      messageId: extractMessageId(data),
      raw: data,
    };
  } catch (err) {
    const metaError = err.response?.data?.error;

    const message =
      metaError?.message || err.message || "Meta WhatsApp image send failed";

    const apiError = new Error(message);

    apiError.code = metaError?.code || "META_WHATSAPP_IMAGE_SEND_FAILED";

    apiError.metaError = metaError || null;
    apiError.response = err.response;

    throw apiError;
  }
}

async function sendDocumentMessage({ phone, documentUrl, filename, caption }) {
  assertConfigured();

  if (!documentUrl) {
    throw new Error("Document URL is required");
  }

  const payload = {
    messaging_product: "whatsapp",
    to: toWhatsAppNumber(phone),
    type: "document",
    document: {
      link: documentUrl,
      ...(filename ? { filename } : {}),
      ...(caption ? { caption } : {}),
    },
  };

  try {
    const { data } = await http.post(`${baseUrl()}/messages`, payload, {
      headers: headers(),
    });

    return {
      messageId: extractMessageId(data),
      raw: data,
    };
  } catch (err) {
    const metaError = err.response?.data?.error;

    const message =
      metaError?.message || err.message || "Meta WhatsApp document send failed";

    const apiError = new Error(message);

    apiError.code = metaError?.code || "META_WHATSAPP_DOCUMENT_SEND_FAILED";

    apiError.metaError = metaError || null;
    apiError.response = err.response;

    throw apiError;
  }
}

/**
 * Single entry point for an ongoing conversation reply.
 *
 * It intentionally sends plain text only.
 */
async function sendToLead({ phone, text }) {
  const { messageId, raw } = await sendTextMessage({
    phone,
    text,
  });

  return {
    messageId,
    raw,
  };
}

/**
 * Marks an inbound message as "read" (blue ticks).
 */
async function markAsRead(whatsappMessageId) {
  if (!whatsappMessageId) return;

  assertConfigured();

  try {
    await http.post(
      `${baseUrl()}/messages`,
      {
        messaging_product: "whatsapp",
        status: "read",
        message_id: whatsappMessageId,
      },
      {
        headers: headers(),
      },
    );
  } catch (err) {
    logger.warn("[meta-whatsapp] Failed to mark message as read (non-fatal)", {
      error: err.response?.data || err.message,
    });
  }
}

/**
 * Shows the WhatsApp typing indicator for the incoming message.
 *
 * IMPORTANT:
 * - Uses the existing env.metaWhatsapp.phoneNumberId.
 * - Uses the existing baseUrl() and headers().
 * - Failure is non-fatal and will NEVER stop the AI reply.
 */
async function sendTypingIndicator(messageId) {
  if (!messageId) return;

  assertConfigured();

  try {
    await http.post(
      `${baseUrl()}/messages`,
      {
        messaging_product: "whatsapp",
        status: "read",
        message_id: messageId,
        typing_indicator: {
          type: "text",
        },
      },
      {
        headers: headers(),
      },
    );

    logger.info("[whatsapp] Typing indicator sent", {
      messageId,
    });
  } catch (err) {
    logger.warn("[whatsapp] Failed to send typing indicator", {
      messageId,
      error: err.message,
      response: err.response?.data,
    });
  }
}

/**
 * GET /{phone_number_id}
 *
 * Used by the Settings page's "WhatsApp Settings" panel.
 */
async function getAccountInfo() {
  assertConfigured();

  const { data } = await http.get(
    `https://graph.facebook.com/${env.metaWhatsapp.apiVersion}/${env.metaWhatsapp.phoneNumberId}`,
    {
      headers: headers(),
      params: {
        fields:
          "display_phone_number,verified_name,quality_rating,code_verification_status",
      },
    },
  );

  return {
    phoneNumber: data?.display_phone_number || null,
    verifiedName: data?.verified_name || null,
    status: data?.code_verification_status || null,
    qualityRating: data?.quality_rating || null,
    raw: data,
  };
}

/**
 * Ensures this Meta app is subscribed to the configured WABA so Meta
 * can deliver inbound messages/status webhooks to our webhook URL.
 */
async function ensureWabaSubscription() {
  assertConfigured();

  if (!env.metaWhatsapp.businessAccountId) {
    throw new Error("META_WHATSAPP_BUSINESS_ACCOUNT_ID is not configured");
  }

  try {
    const { data } = await http.post(
      `https://graph.facebook.com/${env.metaWhatsapp.apiVersion}/${env.metaWhatsapp.businessAccountId}/subscribed_apps`,
      {},
      {
        headers: headers(),
      },
    );

    return data;
  } catch (err) {
    const metaError = err.response?.data?.error;

    const apiError = new Error(
      metaError?.message ||
        err.message ||
        "Failed to subscribe Meta app to WhatsApp Business Account",
    );

    apiError.code = metaError?.code || "META_WABA_SUBSCRIBE_FAILED";

    apiError.metaError = metaError || null;
    apiError.response = err.response;

    throw apiError;
  }
}

async function getWabaPhoneNumbers() {
  assertConfigured();

  if (!env.metaWhatsapp.businessAccountId) {
    throw new Error("META_WHATSAPP_BUSINESS_ACCOUNT_ID is not configured");
  }

  try {
    const { data } = await http.get(
      `https://graph.facebook.com/${env.metaWhatsapp.apiVersion}/${env.metaWhatsapp.businessAccountId}/phone_numbers`,
      {
        headers: headers(),
      },
    );

    return data;
  } catch (err) {
    const metaError = err.response?.data?.error;

    const apiError = new Error(
      metaError?.message || err.message || "Failed to read WABA phone numbers",
    );

    apiError.code = metaError?.code || "META_WABA_PHONE_NUMBERS_FAILED";

    apiError.metaError = metaError || null;
    apiError.response = err.response;

    throw apiError;
  }
}

async function getWabaSubscriptions() {
  assertConfigured();
  if (!env.metaWhatsapp.businessAccountId) {
    throw new Error("WhatsApp Business Account ID is not configured");
  }
  try {
    const { data } = await http.get(
      `https://graph.facebook.com/${env.metaWhatsapp.apiVersion}/${env.metaWhatsapp.businessAccountId}/subscribed_apps`,
      { headers: headers() },
    );
    return data;
  } catch (err) {
    const metaError = err.response?.data?.error;
    const apiError = new Error(
      metaError?.message ||
        err.message ||
        "Could not read WABA webhook subscription",
    );
    apiError.code = metaError?.code || "META_WABA_SUBSCRIPTION_READ_FAILED";
    apiError.metaError = metaError || null;
    apiError.response = err.response;
    throw apiError;
  }
}

async function verifyConfiguration() {
  const account = await getAccountInfo();

  let wabaPhoneNumbers = null;

  if (env.metaWhatsapp.businessAccountId) {
    wabaPhoneNumbers = await getWabaPhoneNumbers();
  }

  const ids = (wabaPhoneNumbers?.data || []).map((item) => String(item.id));

  return {
    account,
    wabaPhoneNumbers,

    phoneNumberBelongsToWaba: env.metaWhatsapp.businessAccountId
      ? ids.includes(String(env.metaWhatsapp.phoneNumberId))
      : null,
  };
}

module.exports = {
  sendTemplateMessage,
  sendTextMessage,
  sendButtonsMessage,
  sendDocumentMessage,
  sendImageMessage,
  sendToLead,
  markAsRead,
  sendTypingIndicator,
  getAccountInfo,
  toWhatsAppNumber,
  isWithin24HourWindow,
  ensureWabaSubscription,
  getWabaPhoneNumbers,
  verifyConfiguration,
  getWabaSubscriptions,
};
