const logger = require("../../utils/logger");
const gemini = require("./geminiClient");
const openai = require("./openaiClient");
const groq = require("./groqClient");

/**
 * Which AI answers the WhatsApp chatbot. ONLY the chatbot uses this
 * (conversationEngine). Voice calls, lead scoring, brochure extraction, translation
 * etc. keep calling Gemini directly and are not affected.
 *
 * .env switches
 *   CHATBOT_USE_OPENAI=true   -> OpenAI answers (Gemini is NOT used for the chatbot, even if it is also true)
 *   CHATBOT_USE_GEMINI=true   -> Gemini answers (default when nothing is set, so nothing changes today)
 *   Both explicitly false     -> chatbot AI is off (replies are skipped with a clear reason)
 *
 * To switch: set CHATBOT_USE_OPENAI=true and CHATBOT_USE_GEMINI=false, restart the backend.
 * To go back: CHATBOT_USE_OPENAI=false and CHATBOT_USE_GEMINI=true, restart.
 */
const isOn = (v) => /^(1|true|yes|on)$/i.test(String(v ?? "").trim());
const isOff = (v) => /^(0|false|no|off)$/i.test(String(v ?? "").trim());

let warnedBoth = false;
function activeProvider() {
  const o = process.env.CHATBOT_USE_OPENAI;
  const g = process.env.CHATBOT_USE_GEMINI;
  if (isOn(o)) {
    if (isOn(g) && !warnedBoth) {
      warnedBoth = true;
      logger.warn(
        "[chatbot] CHATBOT_USE_OPENAI and CHATBOT_USE_GEMINI are both true: using OpenAI. Set CHATBOT_USE_GEMINI=false.",
      );
    }
    return "openai";
  }
  if (isOff(g) && !isOn(g)) return "none"; // Gemini explicitly off and OpenAI not on
  return "gemini"; // default: unchanged behaviour
}

/**
 * The key the chatbot needs, or null.
 * OpenAI: the platform OPENAI_API_KEY (companies do not enter one).
 * Gemini: the company's own key from Settings, else GEMINI_API_KEY (as before).
 */
async function resolveKey(settingsService) {
  const p = activeProvider();
  if (p === "openai")
    return openai.isConfigured() ? process.env.OPENAI_API_KEY.trim() : null;
  if (p === "gemini") return settingsService.getGeminiKey();
  return null;
}

function notReadyReason() {
  const p = activeProvider();
  if (p === "none") return "The AI chatbot is switched off on this server.";
  return "The AI is not set up for this account. Contact Visitsly support.";
}

/** Same signature and return ({ parsed, raw, model }) as geminiClient.generateStructured. */
async function generateStructured({
  apiKey,
  systemInstruction,
  history,
  responseSchema,
  temperature,
  ...fast
}) {
  if (activeProvider() !== "openai") {
    return gemini.generateStructured({
      apiKey,
      systemInstruction,
      history,
      responseSchema,
      temperature,
      ...fast,
    });
  }
  const { text, raw, model } = await openai.chat({
    systemInstruction,
    history,
    responseSchema,
    temperature: typeof temperature === "number" ? temperature : 0.7,
    maxTokens: fast.maxOutputTokens || undefined,
    validateText: (t) => groq.extractJson(t),
  });
  return { parsed: groq.extractJson(text), raw, model };
}

module.exports = {
  activeProvider,
  resolveKey,
  notReadyReason,
  generateStructured,
};
