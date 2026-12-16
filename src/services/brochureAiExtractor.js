const {
  GoogleGenAI,
  createUserContent,
  createPartFromUri,
} = require("@google/genai");

const { downloadBrochureFromCloudinary } = require("./brochureExtractor");

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
});

const { MODEL_CHAIN } = require("./ai/geminiClient");

// Sirf AE (Dubai) brochure ke liye prompt me jodta hai. IN ka prompt same rehta hai.
// Permit / escrow rules: verify with local counsel.
const AE_EXTRA_PROMPT = `

ADDITIONAL FIELDS FOR UAE (DUBAI) BROCHURES:
Also include these extra keys in the same JSON object:

  "permitNumber": null,
  "permitExpiry": null,
  "developerName": null,
  "handoverDate": null,
  "escrowAccountNote": null,
  "isFreehold": null,
  "serviceChargePerSqft": null,
  "currency": null

Rules for these extra keys:
- permitNumber: the advertising permit (Trakheesi) number exactly as printed. If it is not printed, return null. Never guess or complete a number.
- permitExpiry and handoverDate: format YYYY-MM-DD, or null if unclear.
- developerName: the developer company name exactly as printed.
- escrowAccountNote: a short note only if the brochure mentions an escrow account, else null.
- isFreehold: true or false only if clearly stated, else null.
- serviceChargePerSqft: a number (per sq ft per year) or null.
- currency: a 3-letter code such as AED if prices are shown, else null.
`;

// Builder accounts: full structured extraction (Project -> Phases -> Towers -> Configurations).
// Same JSON shape the Property model / manual form use, so review + save need no mapping.
const BUILDER_PROMPT = `
You are an expert real estate brochure data extraction assistant for BUILDERS / DEVELOPERS.
Analyze the COMPLETE attached brochure: every page, and read text, tables, floor-plan images, unit plans and diagrams.

RULES
1. Return ONLY valid JSON. No markdown, no explanations.
2. NEVER invent or estimate a value. Missing value => null (or [] for lists). Do not copy values from other projects.
3. Each apartment configuration (Type A, Type B, Type C ...) is its OWN object. NEVER merge two configurations just because the BHK is the same; if their floor plan, rooms or areas differ they stay separate.
4. Keep the EXACT configuration names and room names used in the brochure ("Utility with Toilet", "Puja Room", "Entrance Foyer", "Dress Area" ...). Do not rename.
5. rooms = ONLY the extra/additional rooms that really exist in that configuration (study, servant room, utility, utility with toilet, puja room, family room, lounge, store room, store room with toilet, entrance foyer, dress area, dining, living, kitchen, custom ...), each as {"type": "...", "count": n}. Do not list rooms that are not shown.
6. bhk is a number (3, 4, 2.5; studio = 0). bedroomCount, toiletCount, attachedToilets, commonToilets, balconyCount are whole numbers or null.
7. Areas: keep every area the brochure gives, as plain numbers with the unit as printed: "sqft", "sqm", "sqyd", "acre", "hectare" or "other". Do not convert units.
8. Prices: plain numbers (no symbols or commas). Convert lakh / crore to full numbers (1.25 Cr = 12500000). Keep price per configuration.
9. RERA / registration numbers: copy EXACTLY as printed (letters, slashes, spacing). Each phase has its own number if the brochure shows several.
10. Dates: "YYYY-MM-DD" only when a full date is printed. If only month + year is printed use "YYYY-MM-01" and add a warning that the day is not stated.
11. Link configurations to towers and phases by NAME (towerNames, phaseNames) only when the brochure states it.
12. Individual units ("units") ONLY if the brochure lists specific unit numbers. Otherwise [].
13. For every configuration, phase and tower add "source": {"pages": [page numbers, 1-based], "evidence": "short exact text or table row you used (max 200 chars)", "confidence": 0 to 1, "needsReview": true/false}.
14. If a value is uncertain, unclear, or two pages disagree: set needsReview=true and add an entry to "warnings" ({"field": "...", "message": "...", "pages": []}). Do not pick silently.
15. If the same configuration name has different areas in different towers, keep them as separate objects, name them "<name> (<tower>)" and add a warning.

Return exactly this JSON structure:

{
  "projectName": null, "builderName": null, "propertyType": null, "projectType": null,
  "description": null, "location": null, "city": null, "state": null, "country": null, "pinCode": null,
  "mapsLink": null, "website": null, "projectStatus": null,
  "launchDate": null, "possessionDate": null,
  "totalLandArea": {"value": null, "unit": "acre"},
  "totalTowers": null, "totalFloors": null, "totalUnits": null,
  "amenities": [], "parking": false,
  "nearby": {"metro": [], "schools": [], "hospitals": [], "shopping": [], "roads": [], "airports": []},
  "reraNumber": null, "reraAuthority": null, "reraWebsite": null,
  "phases": [
    {"name": null, "reraNumber": null, "reraAuthority": null, "reraWebsite": null, "registrationDate": null, "proposedCompletionDate": null, "status": null, "towerNames": [], "source": {}}
  ],
  "towers": [
    {"name": null, "number": null, "totalFloors": null, "status": null, "phaseName": null, "configurationNames": [], "amenities": [], "specifications": [], "source": {}}
  ],
  "configurations": [
    {
      "name": null, "label": null, "apartmentType": null, "bhk": null,
      "bedroomCount": null, "toiletCount": null, "attachedToilets": null, "commonToilets": null, "balconyCount": null,
      "rooms": [{"type": null, "count": 1}],
      "areas": {"superBuiltUpArea": null, "builtUpArea": null, "carpetArea": null, "balconyArea": null, "otherAreas": [{"label": null, "value": null}], "unit": "sqft"},
      "pricing": {"startingPrice": null, "maxPrice": null, "baseRatePerSqft": null, "plc": null, "floorRise": null, "otherCharges": [], "notes": null},
      "towerNames": [], "phaseNames": [], "notes": null, "source": {}
    }
  ],
  "specifications": [{"category": "Structure|Flooring|Kitchen|Bathroom|Doors and Windows|Electrical|Plumbing|Air Conditioning|Security|Fire Safety|Other", "label": null, "value": null}],
  "charges": {
    "basePrice": null, "priceMin": null, "priceMax": null, "ratePerSqft": null, "plc": null,
    "clubCharges": null, "parkingCharges": null, "maintenanceCharges": null, "maintenanceBasis": null,
    "gstPercent": null, "registrationCharges": null, "otherCharges": [{"label": null, "amount": null, "basis": "fixed", "note": null}],
    "paymentPlans": [{"name": null, "milestones": [{"label": null, "percent": null}], "notes": null}], "notes": null
  },
  "legalDocuments": [{"category": "legal|approval|permit|other", "name": null, "number": null, "issuedBy": null, "phaseName": null}],
  "units": [],
  "pageCount": null,
  "warnings": []
}

Also fill the simple summary fields if clearly stated: budgetMin, budgetMax (numbers), sizeSqft (smallest area, number), bhk (text like "3, 4"), nearbyMetro, nearbySchool, nearbyHospital (short text). Use null when unknown.
`;

async function extractPropertyDataWithAI(brochureUrl, opts = {}) {
  if (!brochureUrl) {
    throw new Error("Brochure URL is required");
  }

  // ==========================================
  // 1. Download PDF from Cloudinary
  // ==========================================
  const pdfBuffer = await downloadBrochureFromCloudinary(brochureUrl);

  if (!pdfBuffer || pdfBuffer.length === 0) {
    throw new Error("Brochure PDF is empty");
  }

  console.log(
    `[brochure-ai] PDF downloaded successfully. Size: ${pdfBuffer.length} bytes`,
  );

  // ==========================================
  // 2. Upload PDF to Gemini Files API
  // ==========================================
  const uploadedFile = await ai.files.upload({
    file: new Blob([pdfBuffer], {
      type: "application/pdf",
    }),

    config: {
      mimeType: "application/pdf",
      displayName: "real-estate-brochure.pdf",
    },
  });

  console.log("[brochure-ai] Gemini file uploaded:", {
    name: uploadedFile?.name,
    uri: uploadedFile?.uri,
    mimeType: uploadedFile?.mimeType,
    sizeBytes: uploadedFile?.sizeBytes,
  });

  if (!uploadedFile?.uri) {
    throw new Error("Gemini file upload failed");
  }

  // ==========================================
  // 3. Ask Gemini to extract property data
  // ==========================================
  const prompt = `
You are an expert real estate brochure data extraction assistant.

Analyze the complete attached real estate brochure.

Extract all available property information.

IMPORTANT RULES:

1. Return ONLY valid JSON.
2. Do not return markdown.
3. Do not return explanations.
4. Never invent information.
5. If information is unavailable, return null.
6. amenities must always be an array.
7. parking must always be boolean.
8. budgetMin and budgetMax must be numbers or null.
9. sizeSqft must be a number or null.
10. Extract the RERA number exactly as written.
11. If multiple BHK configurations exist, preserve them as a string.
12. Extract city separately from location.
13. Read information from text, tables, images and other brochure sections.
14. Preserve the original meaning of the brochure.
15. Convert prices into plain numbers when possible.
16. Do not include currency symbols inside numeric fields.

Return exactly this JSON structure:

{
  "projectName": null,
  "builderName": null,
  "propertyType": null,
  "bhk": null,
  "location": null,
  "city": null,
  "budgetMin": null,
  "budgetMax": null,
  "sizeSqft": null,
  "amenities": [],
  "parking": false,
  "reraNumber": null,
  "nearbyMetro": null,
  "nearbySchool": null,
  "nearbyHospital": null,
  "mapsLink": null,
  "description": null
}
`;

  // Ek model fail (503/429/404) ho to agla model try hota hai.
  let response;
  let lastErr;
  // Har model par 2 attempt, phir agla model.
  const ATTEMPTS_PER_MODEL = Number(process.env.GEMINI_ATTEMPTS_PER_MODEL || 2);
  for (const model of MODEL_CHAIN) {
    for (
      let attempt = 1;
      attempt <= ATTEMPTS_PER_MODEL && !response;
      attempt++
    ) {
      try {
        response = await ai.models.generateContent({
          model,

          contents: createUserContent([
            createPartFromUri(
              uploadedFile.uri,
              uploadedFile.mimeType || "application/pdf",
            ),
            (opts.isBuilder ? BUILDER_PROMPT : prompt) +
              (opts.isAe ? AE_EXTRA_PROMPT : ""),
          ]),

          config: {
            temperature: 0,
            responseMimeType: "application/json",
            // Builder output (many configurations) is long; the default limit can cut the JSON.
            ...(opts.isBuilder ? { maxOutputTokens: 32000 } : {}),
          },
        });
      } catch (err) {
        lastErr = err;
        console.error(
          `[brochure-ai] Model ${model} attempt ${attempt}/${ATTEMPTS_PER_MODEL} failed: ${err.message}`,
        );
        // 404 = model retire ho gaya, same model par dobara try karna bekaar hai
        if (/404|not found|no longer available/i.test(String(err.message)))
          break;
        if (attempt < ATTEMPTS_PER_MODEL)
          await new Promise((r) => setTimeout(r, 800));
      }
    }
    if (response) break;
  }

  if (!response) {
    throw lastErr || new Error("All Gemini models failed");
  }

  // Best effort: the PDF copy on Gemini is no longer needed.
  ai.files.delete({ name: uploadedFile.name }).catch(() => {});

  if (response.candidates?.[0]?.finishReason === "MAX_TOKENS") {
    throw new Error(
      "Brochure is too large to extract in one go (output was cut off)",
    );
  }

  const text = response.text?.trim();

  if (!text) {
    throw new Error("Gemini returned an empty response");
  }

  console.log("[brochure-ai] Gemini extraction response received");

  // ==========================================
  // 4. Parse Gemini JSON
  // ==========================================
  let extractedData;

  try {
    extractedData = JSON.parse(text);
  } catch (error) {
    console.error("[brochure-ai] Invalid Gemini JSON:", text);

    throw new Error("Gemini returned invalid JSON");
  }

  console.log(
    "[brochure-ai] Extracted:",
    opts.isBuilder
      ? {
          project: extractedData?.projectName,
          configurations: extractedData?.configurations?.length || 0,
          phases: extractedData?.phases?.length || 0,
          towers: extractedData?.towers?.length || 0,
        }
      : extractedData,
  );

  return extractedData;
}

module.exports = {
  extractPropertyDataWithAI,
};
