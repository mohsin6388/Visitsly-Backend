const logger = require("../../utils/logger");

/**
 * OpenAI (Chat Completions) — used ONLY by the WhatsApp AI chatbot, and only when
 * CHATBOT_USE_OPENAI=true (see chatProvider.js). Voice calls, lead scoring, brochure
 * extraction etc. keep using Gemini.
 *
 * .env
 *   OPENAI_API_KEY=sk-...                      (platform key; required when OpenAI is on)
 *   OPENAI_MODELS=gpt-4o-mini,gpt-4.1-mini     (fallback order; or OPENAI_MODEL=one-model)
 *   OPENAI_BASE_URL=https://api.openai.com/v1  (optional)
 *   OPENAI_TIMEOUT_MS=25000                    (optional)
 */
const DEFAULT_MODELS = ["gpt-4o-mini"];
const cooldown = new Map(); // model -> until (ms)

const apiKey = () => String(process.env.OPENAI_API_KEY || "").trim() || null;
const isConfigured = () => Boolean(apiKey());
const baseUrl = () =>
  String(process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(
    /\/+$/,
    "",
  );

function models() {
  const fromEnv = String(
    process.env.OPENAI_MODELS || process.env.OPENAI_MODEL || "",
  )
    .split(/[,\s]+/)
    .map((m) => m.trim())
    .filter(Boolean);
  const all = [...new Set([...fromEnv, ...DEFAULT_MODELS])];
  const now = Date.now();
  return [
    ...all.filter((m) => !(cooldown.get(m) > now)),
    ...all.filter((m) => cooldown.get(m) > now),
  ];
}

// Reasoning models (gpt-5.x, o-series) only accept the default temperature.
const fixedTemperature = (model) => /^(gpt-5|o\d)/i.test(model);

/**
 * history: [{ role: "user" | "model" | "assistant", text }]   (same shape as the Gemini / Groq clients)
 * json: true -> response_format json_object (the system prompt must mention JSON; chat() adds the schema).
 * Returns { text, model, raw }. Throws when every model failed.
 */
async function chat({
  systemInstruction = "",
  history = [],
  responseSchema,
  temperature = 0.7,
  maxTokens = 2048,
  timeoutMs = Number(process.env.OPENAI_TIMEOUT_MS || 25000),
  maxModels = 3,
  validateText,
} = {}) {
  const key = apiKey();
  if (!key) throw new Error("OPENAI_API_KEY not configured");

  const schemaHint = responseSchema
    ? `\n\nReply with ONLY one valid JSON object (no markdown, no text outside it) that follows this JSON schema:\n${JSON.stringify(responseSchema)}`
    : "";
  const messages = [];
  const system = `${systemInstruction || ""}${schemaHint}`.trim();
  if (system) messages.push({ role: "system", content: system });
  for (const t of history) {
    if (!t || typeof t.text !== "string" || !t.text.trim()) continue;
    messages.push({
      role: t.role === "model" || t.role === "assistant" ? "assistant" : "user",
      content: t.text,
    });
  }
  if (!messages.some((m) => m.role === "user"))
    messages.push({ role: "user", content: "Continue." });

  const failures = [];
  for (const model of models().slice(0, Math.max(1, maxModels))) {
    const startedAt = Date.now();
    let withTemperature = !fixedTemperature(model);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const res = await fetch(`${baseUrl()}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${key}`,
          },
          body: JSON.stringify({
            model,
            messages,
            max_completion_tokens: maxTokens,
            ...(withTemperature
              ? { temperature: Math.min(Math.max(temperature, 0), 1.5) }
              : {}),
            ...(responseSchema
              ? { response_format: { type: "json_object" } }
              : {}),
          }),
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!res.ok) {
          const body = await res.text().catch(() => "");
          // some models reject a custom temperature: retry the same model once without it
          if (
            res.status === 400 &&
            withTemperature &&
            /temperature/i.test(body)
          ) {
            withTemperature = false;
            continue;
          }
          failures.push(`${model}:${res.status}`);
          logger.warn("[openai] API error", {
            model,
            status: res.status,
            body: body.slice(0, 300),
          });
          if (res.status === 401 || res.status === 403)
            throw Object.assign(new Error("OpenAI key rejected"), {
              fatal: true,
            });
          if (res.status === 429) cooldown.set(model, Date.now() + 30000);
          if (res.status === 404 || (res.status === 400 && /model/i.test(body)))
            cooldown.set(model, Date.now() + 10 * 60000);
          break; // next model
        }
        const data = await res.json();
        const choice = data?.choices?.[0];
        const text = String(choice?.message?.content || "").trim();
        if (!text) {
          failures.push(`${model}:empty`);
          break;
        }
        if (validateText) {
          try {
            validateText(text);
          } catch {
            failures.push(`${model}:invalid`);
            break;
          }
        }
        logger.info("[openai] Generation completed", {
          model,
          duration: `${Date.now() - startedAt}ms`,
        });
        return {
          text,
          model: `openai:${model}`,
          raw: {
            provider: "openai",
            id: data.id,
            model: data.model,
            finishReason: choice?.finish_reason,
            usage: data.usage,
          },
        };
      } catch (err) {
        if (err.fatal) throw err;
        failures.push(
          `${model}:${err.name === "TimeoutError" ? "timeout" : "network"}`,
        );
        logger.warn("[openai] Request failed", { model, error: err.message });
        break;
      }
    }
  }
  const err = new Error(`OpenAI unavailable (${failures.join(", ")})`);
  err.openaiFailures = failures;
  throw err;
}

module.exports = { chat, isConfigured };
