const OPT_OUT_KEYWORDS = new Set([
  "stop",
  "unsubscribe",
  "block",
  "band karo",
  "band kro",
  "message mat karo",
  "message mat bhejo",
  "message mat kro",
  "mat bhejo",
  "remove me",
  "توقف",
  "ايقاف",
]);

const OPT_OUT_PHRASES = [
  "stop messaging",
  "stop sending",
  "stop texting",
  "stop contacting",
  "stop calling",
  "please stop",
  "stop please",
  "unsubscribe",
  "remove me",
  "message mat karo",
  "message mat bhejo",
  "message mat kro",
  "mat bhejo",
  "dont message",
  "dont msg",
  "dont text",
  "dont contact",
  "do not message",
  "do not msg",
  "do not text",
  "do not contact",
  "توقف من فضلك",
  "من فضلك توقف",
  "الغاء الاشتراك",
  "لا ترسل",
  "لا تراسلني",
  "لا تتصل",
  "بند کرو",
  "بند کریں",
  "بند کردو",
  "بند کر دو",
  "ان سبسکرائب",
  "انسبسکرائب",
  "ان سبسکرايب",
  "میسج مت بھیجو",
  "میسج مت بھیجیں",
  "میسج نہ بھیجو",
  "میسج نہ بھیجیں",
];

const START_KEYWORDS = new Set(["start"]);

function normalize(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/['’‘`´]/g, "")
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[إأآ]/g, "ا")
    .replace(/ك/g, "ک")
    .replace(/[يى]/g, "ی")
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const NORMALIZED_PHRASES = OPT_OUT_PHRASES.map(normalize);
const NORMALIZED_KEYWORDS = new Set([...OPT_OUT_KEYWORDS].map(normalize));

function isOptOut(text) {
  const n = normalize(text);
  if (!n) return false;
  if (NORMALIZED_KEYWORDS.has(n)) return true;
  const padded = ` ${n} `;
  return NORMALIZED_PHRASES.some((p) => padded.includes(` ${p} `));
}

function isResubscribe(text) {
  return START_KEYWORDS.has(normalize(text));
}

module.exports = { isOptOut, isResubscribe, normalize };
