// Market profiles (IN + AE). Org.country se market chunta hai.
// Unknown / missing country -> hamesha IN (purana behavior).

const MARKETS = {
  IN: {
    code: "IN",
    currency: "INR",
    timezone: "Asia/Kolkata",
    locale: "en-IN",
    taxLabel: "GST",
    taxIdLabel: "GSTIN",
    complianceLabel: "RERA",
    dndLabel: "DND",
    portals: ["99acres", "magicbricks", "housing"],
  },
  AE: {
    code: "AE",
    currency: "AED",
    timezone: "Asia/Dubai",
    locale: "en-AE",
    taxLabel: "VAT",
    taxIdLabel: "TRN",
    complianceLabel: "Trakheesi",
    dndLabel: "DNCR",
    portals: ["propertyfinder", "bayut", "dubizzle"],
  },
};

const DEFAULT_MARKET = "IN";

// country: "IN" / "ae" / undefined / "US" -> koi bhi unknown => IN
function getMarket(country) {
  const code = String(country || "")
    .trim()
    .toUpperCase();
  return MARKETS[code] || MARKETS[DEFAULT_MARKET];
}

module.exports = { MARKETS, DEFAULT_MARKET, getMarket };
