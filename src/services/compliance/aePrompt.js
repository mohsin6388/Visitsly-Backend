/**
 * AE (Dubai / UAE) ke liye AI prompt ka ALAG section. Sirf APPEND hota hai, purana prompt nahi badalta.
 *
 * India (IN) ya country missing => "" (prompt bilkul pehle jaisa).
 * Yeh file koi asli permit / BRN / ORN / escrow number banati ya store nahi karti.
 * Permit number sirf property ke data se aata hai (Property.permitNumber).
 *
 * Rules legal hain: verify with local counsel.
 */
const { isAeOrg } = require("./aeFields");

// Prompt me daalne se pehle saaf karo (newline / lambi value hata do).
function clean(v, max = 60) {
  return String(v || "")
    .replace(/[\r\n\t]+/g, " ")
    .trim()
    .slice(0, max);
}

function permitLines(properties = []) {
  const lines = [];
  for (const p of properties) {
    const permit = clean(p && p.permitNumber);
    const name = clean(p && p.projectName, 100);
    if (permit && name) lines.push(`- ${name}: ${permit}`);
  }
  return lines;
}

/**
 * aeInstruction({ org, properties }) -> string
 *   non-AE => ""
 *   AE     => "\n\n# UAE MARKET RULES ..." (system prompt ke END me jodna hai)
 */
function aeInstruction({ org, properties = [] } = {}) {
  if (!isAeOrg(org)) return "";
  const permits = permitLines(properties);
  return [
    "",
    "# UAE MARKET RULES (these apply in addition to everything above)",
    "",
    "PAYMENTS",
    "- A booking fee, deposit or any payment must NEVER go to the broker's or the company's own account, to a personal account, in cash, or by crypto.",
    "- Payment is made only into the developer's registered escrow account for that project.",
    "- Never invent or quote any bank account, IBAN or escrow details. If the customer asks how or where to pay, say one of our agents will share the official developer payment details at the booking stage.",
    "",
    "NO PROMISES ON RETURNS",
    "- Never promise or guarantee returns, rental yield, price appreciation, resale profit or any investment result. Do not call anything guaranteed or risk-free.",
    "- Share only the facts given in AVAILABLE PROPERTIES. If the customer asks about returns, say these cannot be promised and an agent can walk them through the facts.",
    "",
    "PERMIT NUMBER",
    "- Whenever you share details of a specific property, also mention its advertising permit number from the list below.",
    "- Never make up a permit number. If a property is not in the list, do not state any permit number for it.",
    permits.length
      ? `PERMIT NUMBERS (from our records):\n${permits.join("\n")}`
      : "PERMIT NUMBERS (from our records): none available right now.",
    "",
    "LANGUAGE",
    "- Customers here write in English or Arabic. Reply in the language the customer is using, and follow the conversation language rules given above.",
  ].join("\n");
}

module.exports = { aeInstruction };
