// const { Parser: CsvParser } = require("json2csv");
// const asyncHandler = require("../utils/asyncHandler");
// const ApiError = require("../utils/ApiError");
// const ApiResponse = require("../utils/ApiResponse");
// const Property = require("../models/Property");
// const AuditLog = require("../models/AuditLog");
// const {
//   parseCsvBuffer,
//   analyzeRows,
// } = require("../services/csv/propertyImporter");
// const { uploadBufferToCloudinary } = require("../services/cloudinaryUpload");
// const {
//   extractPropertyDataWithAI,
// } = require("../services/brochureAiExtractor");
// const { upsertSite } = require("../services/sites/siteBrochure");
// const cloudinary = require("../config/cloudinary");
// const { normaliseExtracted } = require("../services/brochureValidation");
// const {
//   isAeOrg,
//   stripAeFields,
//   pickAeFields,
// } = require("../services/compliance/aeFields");

// /**
//  * Scoping: builders only see/manage their own inventory. Admins can pass
//  * ?ownerId= to inspect a specific builder's listings. Brokers get read-only
//  * access across all active properties (needed later for AI property matching)
//  * — enforced per-route below, not here.
//  */
// function scopeToOwner(req) {
//   if (req.user.role === "admin" && req.query.ownerId) {
//     return { ownerId: req.query.ownerId };
//   }
//   return { ownerId: req.user.id };
// }

// /**
//  * POST /api/properties/import/preview
//  */
// const previewImport = asyncHandler(async (req, res) => {
//   if (!req.file)
//     throw ApiError.badRequest('CSV file is required (field name: "file")');

//   let rows;
//   try {
//     rows = parseCsvBuffer(req.file.buffer, { isAe: isAeOrg(req.org) });
//   } catch (err) {
//     throw ApiError.badRequest(err.message);
//   }

//   const { rows: analyzed, summary } = await analyzeRows(req.user.id, rows);
//   return new ApiResponse(200, { rows: analyzed, summary }, "CSV parsed").send(
//     res,
//   );
// });

// /**
//  * POST /api/properties/import/confirm
//  */
// const confirmImport = asyncHandler(async (req, res) => {
//   const { rows } = req.body;
//   const ownerId = req.user.id;

//   const docs = rows.map((r) => ({
//     ownerId,
//     projectName: r.projectName,
//     builderName: r.builderName || undefined,
//     propertyType: r.propertyType || undefined,
//     bhk: r.bhk || undefined,
//     location: r.location || undefined,
//     city: r.city || undefined,
//     budgetMin: r.budgetMin ?? null,
//     budgetMax: r.budgetMax ?? null,
//     sizeSqft: r.sizeSqft ?? null,
//     amenities: r.amenities || [],
//     parking: !!r.parking,
//     reraNumber: r.reraNumber || undefined,
//     nearbyMetro: r.nearbyMetro || undefined,
//     nearbySchool: r.nearbySchool || undefined,
//     nearbyHospital: r.nearbyHospital || undefined,
//     mapsLink: r.mapsLink || undefined,
//     description: r.description || undefined,
//     images: r.images || [],
//     availability: r.availability || "available",
//     floor: r.floor || "",
//     possession: r.possession || "",
//     ...pickAeFields(r, req.org), // sirf AE org
//   }));

//   const inserted = await Property.insertMany(docs, { ordered: false });

//   await AuditLog.create({
//     userId: req.user.id,
//     action: "property.import",
//     entityType: "Property",
//     meta: { insertedCount: inserted.length },
//     ip: req.ip,
//   });

//   return new ApiResponse(
//     201,
//     { insertedCount: inserted.length },
//     `Imported ${inserted.length} properties`,
//   ).send(res);
// });

// /**
//  * Shared by the brochure endpoints: create the Property and mirror the
//  * brochure + photos onto the project's site (best effort, like before).
//  */
// async function createBrochureProperty(ownerId, fields, brochure, images) {
//   const property = await Property.create({
//     ownerId,
//     ...fields,
//     images,
//     brochureUrl: brochure.url,
//     brochureName: brochure.originalName,
//     dataSource: "brochure",
//     brochureExtractionStatus: "completed",
//     brochureExtractedAt: new Date(),
//   });

//   // Keep the brochure and photos on the project's own site too, so every
//   // unit row of this project (and the AI) uses this site's brochure.
//   try {
//     await upsertSite({
//       ownerId,
//       name: property.projectName,
//       city: property.city || "",
//       location: property.location || "",
//       brochure: {
//         url: brochure.url,
//         name: brochure.originalName,
//         publicId: brochure.publicId,
//       },
//       images,
//     });
//   } catch (err) {
//     console.error(
//       "[brochure-ai] Could not save brochure on site:",
//       err.message,
//     );
//   }
//   return property;
// }

// /** Best-effort removal of Cloudinary files (never throws). */
// async function cleanupCloudinary({ brochurePublicId, imageUrls = [] }) {
//   try {
//     if (brochurePublicId)
//       await cloudinary.uploader.destroy(brochurePublicId, {
//         resource_type: "raw",
//       });
//     for (const url of imageUrls) {
//       // https://res.cloudinary.com/<cloud>/image/upload/v123/properties/images/abc.jpg → properties/images/abc
//       const m = String(url).match(/\/upload\/(?:v\d+\/)?(.+?)\.[a-z0-9]+$/i);
//       if (m)
//         await cloudinary.uploader.destroy(m[1], { resource_type: "image" });
//     }
//   } catch (err) {
//     console.error("[brochure-ai] Cloudinary cleanup failed:", err.message);
//   }
// }

// /** Uploads the brochure + photos; on any failure removes what was already uploaded. */
// async function uploadBrochureFiles(brochureFile, imageFiles) {
//   const brochureResult = await uploadBufferToCloudinary(brochureFile.buffer, {
//     folder: "properties/brochures",
//     resourceType: "raw",
//   });
//   const brochure = {
//     url: brochureResult.secure_url,
//     publicId: brochureResult.public_id,
//     originalName: brochureFile.originalname,
//   };
//   const images = [];
//   try {
//     for (const imageFile of imageFiles) {
//       const result = await uploadBufferToCloudinary(imageFile.buffer, {
//         folder: "properties/images",
//         resourceType: "image",
//       });
//       images.push(result.secure_url);
//     }
//   } catch (err) {
//     await cleanupCloudinary({
//       brochurePublicId: brochure.publicId,
//       imageUrls: images,
//     });
//     throw err;
//   }
//   return { brochure, images };
// }

// /**
//  * POST /api/properties/brochure/extract
//  *
//  * Step 1 of the review flow: upload + extract + validate, but DO NOT create a
//  * property. The owner reviews/edits the fields, then calls /brochure/confirm.
//  */
// const extractBrochureForReview = asyncHandler(async (req, res) => {
//   const brochureFile = req.files?.brochure?.[0];
//   const imageFiles = req.files?.images || [];
//   if (!brochureFile) {
//     throw ApiError.badRequest(
//       "Please upload a brochure PDF. Property details will be extracted from the brochure.",
//     );
//   }

//   const { brochure, images } = await uploadBrochureFiles(
//     brochureFile,
//     imageFiles,
//   );

//   let normalised;
//   try {
//     const extractedData = await extractPropertyDataWithAI(brochure.url, {
//       isAe: isAeOrg(req.org),
//     });
//     normalised = normaliseExtracted(extractedData, {
//       currency: isAeOrg(req.org) ? "AED" : "INR",
//       isAe: isAeOrg(req.org),
//     });
//   } catch (error) {
//     console.error("[brochure-ai] Extraction failed:", error.message);
//     // Nothing is saved, so don't leave orphaned files behind.
//     await cleanupCloudinary({
//       brochurePublicId: brochure.publicId,
//       imageUrls: images,
//     });
//     if (error.code === "PROJECT_NAME_REQUIRED") {
//       throw ApiError.badRequest(
//         "Could not detect the project name from the brochure. Please upload a brochure containing clear project details.",
//       );
//     }
//     throw ApiError.badRequest(
//       "Property details could not be extracted from this brochure, and nothing was saved. Please try another PDF.",
//     );
//   }

//   return new ApiResponse(
//     200,
//     {
//       extracted: normalised.data,
//       brochure,
//       images,
//       warnings: normalised.warnings,
//     },
//     "Brochure processed. Please review the details before saving.",
//   ).send(res);
// });

// /**
//  * POST /api/properties/brochure/confirm
//  *
//  * Step 2: the (possibly edited) fields + the uploaded brochure/images →
//  * creates the Property. The body is validated by confirmBrochureSchema and
//  * normalised again server-side.
//  */
// const confirmBrochureProperty = asyncHandler(async (req, res) => {
//   const { brochure: b, images = [], ...fields } = req.body;
//   let normalised;
//   try {
//     normalised = normaliseExtracted(fields, {
//       currency: isAeOrg(req.org) ? "AED" : "INR",
//       isAe: isAeOrg(req.org),
//     });
//   } catch (err) {
//     throw ApiError.badRequest(err.message);
//   }
//   const brochure = {
//     url: b.url,
//     publicId: b.publicId || null,
//     originalName: b.originalName || "brochure.pdf",
//   };
//   const property = await createBrochureProperty(
//     req.user.id,
//     normalised.data,
//     brochure,
//     images,
//   );
//   return new ApiResponse(
//     201,
//     { property, brochure, images, warnings: normalised.warnings },
//     "Property created successfully",
//   ).send(res);
// });

// /**
//  * POST /api/properties/brochure
//  *
//  * Upload:
//  * - 1 brochure PDF
//  * - up to 10 property images
//  *
//  * Files are received by Multer and uploaded to Cloudinary.
//  */

// const uploadBrochureAndImages = asyncHandler(async (req, res) => {
//   const brochureFile = req.files?.brochure?.[0];
//   const imageFiles = req.files?.images || [];

//   if (!brochureFile) {
//     throw ApiError.badRequest(
//       "Please upload a brochure PDF. Property details will be extracted from the brochure.",
//     );
//   }

//   // ==========================================
//   // 1. Upload brochure to Cloudinary
//   // ==========================================
//   let brochure = null;

//   const brochureResult = await uploadBufferToCloudinary(brochureFile.buffer, {
//     folder: "properties/brochures",
//     resourceType: "raw",
//   });

//   brochure = {
//     url: brochureResult.secure_url,
//     publicId: brochureResult.public_id,
//     originalName: brochureFile.originalname,
//   };

//   // ==========================================
//   // 2. Upload property images
//   // ==========================================
//   const images = [];

//   for (const imageFile of imageFiles) {
//     const result = await uploadBufferToCloudinary(imageFile.buffer, {
//       folder: "properties/images",
//       resourceType: "image",
//     });

//     images.push(result.secure_url);
//   }

//   // ==========================================
//   // 3. Extract property data using Gemini
//   // ==========================================
//   let extractedData;

//   try {
//     extractedData = await extractPropertyDataWithAI(brochure.url);

//     console.log("[brochure-ai] Extracted property data:", extractedData);
//   } catch (error) {
//     console.error("[brochure-ai] Extraction failed:", error);

//     throw ApiError.badRequest(
//       "Brochure uploaded successfully, but property details could not be extracted from the brochure. Please try another PDF.",
//     );
//   }

//   // ==========================================
//   // 4. Validate required AI extracted data
//   // ==========================================
//   if (!extractedData?.projectName) {
//     console.error(
//       "[brochure-ai] projectName missing from extraction:",
//       extractedData,
//     );

//     throw ApiError.badRequest(
//       "Could not detect the project name from the brochure. Please upload a brochure containing clear project details.",
//     );
//   }

//   // ==========================================
//   // 5. Create property AFTER AI extraction (+ keep brochure on the site)
//   // ==========================================
//   const property = await createBrochureProperty(
//     req.user.id,
//     {
//       projectName: extractedData.projectName,
//       builderName: extractedData.builderName,
//       propertyType: extractedData.propertyType,
//       bhk: extractedData.bhk,
//       location: extractedData.location,
//       city: extractedData.city,
//       budgetMin: extractedData.budgetMin,
//       budgetMax: extractedData.budgetMax,
//       sizeSqft: extractedData.sizeSqft,
//       amenities: Array.isArray(extractedData.amenities)
//         ? extractedData.amenities
//         : [],
//       parking: Boolean(extractedData.parking),
//       reraNumber: extractedData.reraNumber,
//       nearbyMetro: extractedData.nearbyMetro,
//       nearbySchool: extractedData.nearbySchool,
//       nearbyHospital: extractedData.nearbyHospital,
//       mapsLink: extractedData.mapsLink,
//       description: extractedData.description,
//     },
//     brochure,
//     images,
//   );

//   // ==========================================
//   // 7. Return response
//   // ==========================================
//   return new ApiResponse(
//     201,
//     {
//       property,
//       brochure,
//       images,
//     },
//     "Brochure uploaded and property created successfully",
//   ).send(res);
// });

// /**
//  * POST /api/properties
//  */
// const createProperty = asyncHandler(async (req, res) => {
//   const property = await Property.create({
//     ...stripAeFields(req.body, req.org),
//     ownerId: req.user.id,
//   });
//   return new ApiResponse(201, { property }, "Property created").send(res);
// });

// /**
//  * GET /api/properties
//  * Brokers get read-only access to ALL active properties (across builders) so
//  * they can browse inventory for matching; builders/admins are scoped to their own.
//  */
// const listProperties = asyncHandler(async (req, res) => {
//   const {
//     page,
//     limit,
//     search,
//     city,
//     propertyType,
//     bhk,
//     minBudget,
//     maxBudget,
//     isActive,
//     availability,
//     sortBy,
//     sortOrder,
//   } = req.query;

//   const filter = {};
//   if (req.user.role === "broker") {
//     filter.isActive = true; // brokers only ever see live inventory
//   } else {
//     Object.assign(filter, scopeToOwner(req));
//     if (isActive !== undefined) filter.isActive = isActive;
//   }

//   if (city) filter.city = new RegExp(`^${city}$`, "i");
//   if (propertyType) filter.propertyType = new RegExp(`^${propertyType}$`, "i");
//   if (bhk) filter.bhk = bhk;
//   if (availability)
//     filter.availability =
//       availability === "available"
//         ? { $nin: ["booked", "sold"] }
//         : availability;
//   if (search) filter.$text = { $search: search };

//   // Budget overlap: a property matches if its range overlaps the requested range at all.
//   if (minBudget !== undefined) filter.budgetMax = { $gte: minBudget };
//   if (maxBudget !== undefined)
//     filter.budgetMin = { ...(filter.budgetMin || {}), $lte: maxBudget };

//   const sort = { [sortBy]: sortOrder === "asc" ? 1 : -1 };

//   const [properties, total] = await Promise.all([
//     Property.find(filter)
//       .sort(sort)
//       .skip((page - 1) * limit)
//       .limit(limit)
//       .lean(),
//     Property.countDocuments(filter),
//   ]);

//   return new ApiResponse(200, {
//     properties,
//     pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
//   }).send(res);
// });

// /**
//  * GET /api/properties/:id
//  */
// const getProperty = asyncHandler(async (req, res) => {
//   const filter =
//     req.user.role === "broker"
//       ? { _id: req.params.id, isActive: true }
//       : { _id: req.params.id, ...scopeToOwner(req) };
//   const property = await Property.findOne(filter);
//   if (!property) throw ApiError.notFound("Property not found");
//   return new ApiResponse(200, { property }).send(res);
// });

// /**
//  * PATCH /api/properties/:id
//  */
// const updateProperty = asyncHandler(async (req, res) => {
//   const property = await Property.findOneAndUpdate(
//     { _id: req.params.id, ...scopeToOwner(req) },
//     { $set: stripAeFields(req.body, req.org) },
//     { new: true, runValidators: true },
//   );
//   if (!property) throw ApiError.notFound("Property not found");
//   return new ApiResponse(200, { property }, "Property updated").send(res);
// });

// /**
//  * DELETE /api/properties/:id
//  */
// const deleteProperty = asyncHandler(async (req, res) => {
//   const property = await Property.findOneAndDelete({
//     _id: req.params.id,
//     ...scopeToOwner(req),
//   });
//   if (!property) throw ApiError.notFound("Property not found");
//   return new ApiResponse(200, null, "Property deleted").send(res);
// });

// /**
//  * POST /api/properties/bulk-delete
//  */
// const bulkDeleteProperties = asyncHandler(async (req, res) => {
//   const { ids } = req.body;
//   const result = await Property.deleteMany({
//     _id: { $in: ids },
//     ...scopeToOwner(req),
//   });
//   return new ApiResponse(
//     200,
//     { deletedCount: result.deletedCount },
//     "Properties deleted",
//   ).send(res);
// });

// /**
//  * GET /api/properties/export
//  */
// const exportProperties = asyncHandler(async (req, res) => {
//   const { city, propertyType, bhk } = req.query;
//   const filter = { ...scopeToOwner(req) };
//   if (city) filter.city = new RegExp(`^${city}$`, "i");
//   if (propertyType) filter.propertyType = new RegExp(`^${propertyType}$`, "i");
//   if (bhk) filter.bhk = bhk;

//   const properties = await Property.find(filter).sort({ createdAt: -1 }).lean();

//   const fields = [
//     "projectName",
//     "builderName",
//     "propertyType",
//     "bhk",
//     "location",
//     "city",
//     "budgetMin",
//     "budgetMax",
//     "sizeSqft",
//     "amenities",
//     "parking",
//     "reraNumber",
//     "nearbyMetro",
//     "nearbySchool",
//     "nearbyHospital",
//     "mapsLink",
//     "floor",
//     "availability",
//     "possession",
//     "isActive",
//     "createdAt",
//   ];
//   const parser = new CsvParser({ fields });
//   const csv = parser.parse(
//     properties.map((p) => ({ ...p, amenities: (p.amenities || []).join("|") })),
//   );

//   res.setHeader("Content-Type", "text/csv");
//   res.setHeader(
//     "Content-Disposition",
//     `attachment; filename="properties-export-${Date.now()}.csv"`,
//   );
//   return res.send(csv);
// });

// module.exports = {
//   previewImport,
//   confirmImport,
//   createProperty,
//   uploadBrochureAndImages,
//   extractBrochureForReview,
//   confirmBrochureProperty,
//   listProperties,
//   getProperty,
//   updateProperty,
//   deleteProperty,
//   bulkDeleteProperties,
//   exportProperties,
// };

const { Parser: CsvParser } = require("json2csv");
const asyncHandler = require("../utils/asyncHandler");
const ApiError = require("../utils/ApiError");
const ApiResponse = require("../utils/ApiResponse");
const Property = require("../models/Property");
const AuditLog = require("../models/AuditLog");
const {
  parseCsvBuffer,
  analyzeRows,
} = require("../services/csv/propertyImporter");
const { uploadBufferToCloudinary } = require("../services/cloudinaryUpload");
const {
  extractPropertyDataWithAI,
} = require("../services/brochureAiExtractor");
const { upsertSite, keyFor } = require("../services/sites/siteBrochure");
const cloudinary = require("../config/cloudinary");
const { normaliseExtracted } = require("../services/brochureValidation");
const {
  isAeOrg,
  stripAeFields,
  pickAeFields,
} = require("../services/compliance/aeFields");

/**
 * Scoping: builders only see/manage their own inventory. Admins can pass
 * ?ownerId= to inspect a specific builder's listings. Brokers get read-only
 * access across all active properties (needed later for AI property matching)
 * — enforced per-route below, not here.
 */
function scopeToOwner(req) {
  if (req.user.role === "admin" && req.query.ownerId) {
    return { ownerId: req.query.ownerId };
  }
  return { ownerId: req.user.id };
}

/**
 * POST /api/properties/import/preview
 */
const previewImport = asyncHandler(async (req, res) => {
  if (!req.file)
    throw ApiError.badRequest('CSV file is required (field name: "file")');

  let rows;
  try {
    rows = parseCsvBuffer(req.file.buffer, { isAe: isAeOrg(req.org) });
  } catch (err) {
    throw ApiError.badRequest(err.message);
  }

  const { rows: analyzed, summary } = await analyzeRows(req.user.id, rows);
  return new ApiResponse(200, { rows: analyzed, summary }, "CSV parsed").send(
    res,
  );
});

/**
 * POST /api/properties/import/confirm
 */
const confirmImport = asyncHandler(async (req, res) => {
  const { rows } = req.body;
  const ownerId = req.user.id;

  const docs = rows.map((r) => ({
    ownerId,
    projectName: r.projectName,
    builderName: r.builderName || undefined,
    propertyType: r.propertyType || undefined,
    bhk: r.bhk || undefined,
    location: r.location || undefined,
    city: r.city || undefined,
    budgetMin: r.budgetMin ?? null,
    budgetMax: r.budgetMax ?? null,
    sizeSqft: r.sizeSqft ?? null,
    amenities: r.amenities || [],
    parking: !!r.parking,
    reraNumber: r.reraNumber || undefined,
    nearbyMetro: r.nearbyMetro || undefined,
    nearbySchool: r.nearbySchool || undefined,
    nearbyHospital: r.nearbyHospital || undefined,
    mapsLink: r.mapsLink || undefined,
    description: r.description || undefined,
    images: r.images || [],
    availability: r.availability || "available",
    floor: r.floor || "",
    possession: r.possession || "",
    ...pickAeFields(r, req.org), // sirf AE org
  }));

  const inserted = await Property.insertMany(docs, { ordered: false });

  await AuditLog.create({
    userId: req.user.id,
    action: "property.import",
    entityType: "Property",
    meta: { insertedCount: inserted.length },
    ip: req.ip,
  });

  return new ApiResponse(
    201,
    { insertedCount: inserted.length },
    `Imported ${inserted.length} properties`,
  ).send(res);
});

/**
 * Shared by the brochure endpoints: create the Property and mirror the
 * brochure + photos onto the project's site (best effort, like before).
 */
async function createBrochureProperty(ownerId, fields, brochure, images) {
  // Same project already in the sheet? Update that row with the brochure's details instead of
  // creating a duplicate. Empty brochure values never wipe what is already filled in.
  let property = null;
  let wasUpdated = false;
  const nameKey = keyFor(fields.projectName);
  if (nameKey) {
    const rows = await Property.find({ ownerId })
      .select("_id projectName createdAt")
      .sort({ createdAt: 1 })
      .lean();
    const hit = rows.find((r) => keyFor(r.projectName) === nameKey);
    if (hit) {
      const existing = await Property.findById(hit._id);
      const KEEP = new Set([
        "ownerId",
        "assignedTo",
        "isActive",
        "images",
        "_id",
      ]);
      for (const [k, v] of Object.entries(fields)) {
        if (KEEP.has(k)) continue;
        const empty =
          v === undefined ||
          v === null ||
          v === "" ||
          (Array.isArray(v) && v.length === 0);
        if (!empty) existing.set(k, v);
      }
      existing.images = Array.from(
        new Set([...(existing.images || []), ...images]),
      );
      existing.brochureUrl = brochure.url;
      existing.brochureName = brochure.originalName;
      existing.brochureExtractionStatus = "completed";
      existing.brochureExtractedAt = new Date();
      await existing.save();
      property = existing;
      wasUpdated = true;
    }
  }
  if (!property) {
    property = await Property.create({
      ownerId,
      ...fields,
      images,
      brochureUrl: brochure.url,
      brochureName: brochure.originalName,
      dataSource: "brochure",
      brochureExtractionStatus: "completed",
      brochureExtractedAt: new Date(),
    });
  }
  Object.defineProperty(property, "wasUpdated", {
    value: wasUpdated,
    enumerable: false,
  });

  // Keep the brochure and photos on the project's own site too, so every
  // unit row of this project (and the AI) uses this site's brochure.
  try {
    await upsertSite({
      ownerId,
      name: property.projectName,
      city: property.city || "",
      location: property.location || "",
      brochure: {
        url: brochure.url,
        name: brochure.originalName,
        publicId: brochure.publicId,
      },
      images,
    });
  } catch (err) {
    console.error(
      "[brochure-ai] Could not save brochure on site:",
      err.message,
    );
  }
  return property;
}

/** Best-effort removal of Cloudinary files (never throws). */
async function cleanupCloudinary({ brochurePublicId, imageUrls = [] }) {
  try {
    if (brochurePublicId)
      await cloudinary.uploader.destroy(brochurePublicId, {
        resource_type: "raw",
      });
    for (const url of imageUrls) {
      // https://res.cloudinary.com/<cloud>/image/upload/v123/properties/images/abc.jpg → properties/images/abc
      const m = String(url).match(/\/upload\/(?:v\d+\/)?(.+?)\.[a-z0-9]+$/i);
      if (m)
        await cloudinary.uploader.destroy(m[1], { resource_type: "image" });
    }
  } catch (err) {
    console.error("[brochure-ai] Cloudinary cleanup failed:", err.message);
  }
}

/** Uploads the brochure + photos; on any failure removes what was already uploaded. */
async function uploadBrochureFiles(brochureFile, imageFiles) {
  const brochureResult = await uploadBufferToCloudinary(brochureFile.buffer, {
    folder: "properties/brochures",
    resourceType: "raw",
  });
  const brochure = {
    url: brochureResult.secure_url,
    publicId: brochureResult.public_id,
    originalName: brochureFile.originalname,
  };
  const images = [];
  try {
    for (const imageFile of imageFiles) {
      const result = await uploadBufferToCloudinary(imageFile.buffer, {
        folder: "properties/images",
        resourceType: "image",
      });
      images.push(result.secure_url);
    }
  } catch (err) {
    await cleanupCloudinary({
      brochurePublicId: brochure.publicId,
      imageUrls: images,
    });
    throw err;
  }
  return { brochure, images };
}

/**
 * POST /api/properties/brochure/extract
 *
 * Step 1 of the review flow: upload + extract + validate, but DO NOT create a
 * property. The owner reviews/edits the fields, then calls /brochure/confirm.
 */
const extractBrochureForReview = asyncHandler(async (req, res) => {
  const brochureFile = req.files?.brochure?.[0];
  const imageFiles = req.files?.images || [];
  if (!brochureFile) {
    throw ApiError.badRequest(
      "Please upload a brochure PDF. Property details will be extracted from the brochure.",
    );
  }

  const { brochure, images } = await uploadBrochureFiles(
    brochureFile,
    imageFiles,
  );

  let normalised;
  try {
    const extractedData = await extractPropertyDataWithAI(brochure.url, {
      isAe: isAeOrg(req.org),
    });
    normalised = normaliseExtracted(extractedData, {
      currency: isAeOrg(req.org) ? "AED" : "INR",
      isAe: isAeOrg(req.org),
    });
  } catch (error) {
    console.error("[brochure-ai] Extraction failed:", error.message);
    // Nothing is saved, so don't leave orphaned files behind.
    await cleanupCloudinary({
      brochurePublicId: brochure.publicId,
      imageUrls: images,
    });
    if (error.code === "PROJECT_NAME_REQUIRED") {
      throw ApiError.badRequest(
        "Could not detect the project name from the brochure. Please upload a brochure containing clear project details.",
      );
    }
    throw ApiError.badRequest(
      "Property details could not be extracted from this brochure, and nothing was saved. Please try another PDF.",
    );
  }

  return new ApiResponse(
    200,
    {
      extracted: normalised.data,
      brochure,
      images,
      warnings: normalised.warnings,
    },
    "Brochure processed. Please review the details before saving.",
  ).send(res);
});

/**
 * POST /api/properties/brochure/confirm
 *
 * Step 2: the (possibly edited) fields + the uploaded brochure/images →
 * creates the Property. The body is validated by confirmBrochureSchema and
 * normalised again server-side.
 */
const confirmBrochureProperty = asyncHandler(async (req, res) => {
  const { brochure: b, images = [], ...fields } = req.body;
  let normalised;
  try {
    normalised = normaliseExtracted(fields, {
      currency: isAeOrg(req.org) ? "AED" : "INR",
      isAe: isAeOrg(req.org),
    });
  } catch (err) {
    throw ApiError.badRequest(err.message);
  }
  const brochure = {
    url: b.url,
    publicId: b.publicId || null,
    originalName: b.originalName || "brochure.pdf",
  };
  const property = await createBrochureProperty(
    req.user.id,
    normalised.data,
    brochure,
    images,
  );
  return new ApiResponse(
    property.wasUpdated ? 200 : 201,
    { property, brochure, images, warnings: normalised.warnings },
    property.wasUpdated
      ? "Existing property updated from the brochure"
      : "Property created successfully",
  ).send(res);
});

/**
 * POST /api/properties/brochure
 *
 * Upload:
 * - 1 brochure PDF
 * - up to 10 property images
 *
 * Files are received by Multer and uploaded to Cloudinary.
 */

const uploadBrochureAndImages = asyncHandler(async (req, res) => {
  const brochureFile = req.files?.brochure?.[0];
  const imageFiles = req.files?.images || [];

  if (!brochureFile) {
    throw ApiError.badRequest(
      "Please upload a brochure PDF. Property details will be extracted from the brochure.",
    );
  }

  // ==========================================
  // 1. Upload brochure to Cloudinary
  // ==========================================
  let brochure = null;

  const brochureResult = await uploadBufferToCloudinary(brochureFile.buffer, {
    folder: "properties/brochures",
    resourceType: "raw",
  });

  brochure = {
    url: brochureResult.secure_url,
    publicId: brochureResult.public_id,
    originalName: brochureFile.originalname,
  };

  // ==========================================
  // 2. Upload property images
  // ==========================================
  const images = [];

  for (const imageFile of imageFiles) {
    const result = await uploadBufferToCloudinary(imageFile.buffer, {
      folder: "properties/images",
      resourceType: "image",
    });

    images.push(result.secure_url);
  }

  // ==========================================
  // 3. Extract property data using Gemini
  // ==========================================
  let extractedData;

  try {
    extractedData = await extractPropertyDataWithAI(brochure.url);

    console.log("[brochure-ai] Extracted property data:", extractedData);
  } catch (error) {
    console.error("[brochure-ai] Extraction failed:", error);

    throw ApiError.badRequest(
      "Brochure uploaded successfully, but property details could not be extracted from the brochure. Please try another PDF.",
    );
  }

  // ==========================================
  // 4. Validate required AI extracted data
  // ==========================================
  if (!extractedData?.projectName) {
    console.error(
      "[brochure-ai] projectName missing from extraction:",
      extractedData,
    );

    throw ApiError.badRequest(
      "Could not detect the project name from the brochure. Please upload a brochure containing clear project details.",
    );
  }

  // ==========================================
  // 5. Create property AFTER AI extraction (+ keep brochure on the site)
  // ==========================================
  const property = await createBrochureProperty(
    req.user.id,
    {
      projectName: extractedData.projectName,
      builderName: extractedData.builderName,
      propertyType: extractedData.propertyType,
      bhk: extractedData.bhk,
      location: extractedData.location,
      city: extractedData.city,
      budgetMin: extractedData.budgetMin,
      budgetMax: extractedData.budgetMax,
      sizeSqft: extractedData.sizeSqft,
      amenities: Array.isArray(extractedData.amenities)
        ? extractedData.amenities
        : [],
      parking: Boolean(extractedData.parking),
      reraNumber: extractedData.reraNumber,
      nearbyMetro: extractedData.nearbyMetro,
      nearbySchool: extractedData.nearbySchool,
      nearbyHospital: extractedData.nearbyHospital,
      mapsLink: extractedData.mapsLink,
      description: extractedData.description,
    },
    brochure,
    images,
  );

  // ==========================================
  // 7. Return response
  // ==========================================
  return new ApiResponse(
    201,
    {
      property,
      brochure,
      images,
    },
    "Brochure uploaded and property created successfully",
  ).send(res);
});

// ---------- Multi-tower helpers ----------
const TOWER_NUM_KEYS = [
  "totalFloors",
  "superBuiltUpMin",
  "superBuiltUpMax",
  "carpetMin",
  "carpetMax",
];
const BHK_RE = /(\d+(?:\.\d+)?)\s*bhk/gi;
const isPositive = (v) => typeof v === "number" && Number.isFinite(v) && v > 0;

/** Trim names/unit types; drop towers with empty name AND no other data. */
function cleanTowers(towers) {
  return towers
    .map((t) => ({
      ...t,
      name: typeof t.name === "string" ? t.name.trim() : "",
      unitTypes: Array.isArray(t.unitTypes)
        ? t.unitTypes.map((u) => String(u).trim()).filter(Boolean)
        : [],
    }))
    .filter(
      (t) =>
        t.name ||
        t.unitTypes.length > 0 ||
        TOWER_NUM_KEYS.some((k) => t[k] !== undefined && t[k] !== null),
    );
}

/**
 * towers undefined        -> body untouched (PATCH must not wipe towers)
 * towers [] (or all junk) -> allowed, no derivation (on create the key is dropped)
 * towers non-empty        -> cleaned, then bhk + sizeSqft are derived.
 * budgetMin/budgetMax and floor are never touched.
 * Returns a new object; does not mutate the input.
 */
function deriveSummaryFromTowers(body, { isCreate = false } = {}) {
  if (!body || typeof body !== "object" || !Array.isArray(body.towers)) {
    return body;
  }

  const towers = cleanTowers(body.towers);
  const out = { ...body, towers };

  if (towers.length === 0) {
    if (isCreate) delete out.towers;
    return out;
  }

  // bhk: numeric BHKs only, lowest first (matcher.normalizeBhk reads the first digits)
  const nums = [];
  for (const t of towers) {
    for (const u of t.unitTypes) {
      for (const m of u.matchAll(BHK_RE)) nums.push(parseFloat(m[1]));
    }
  }
  if (nums.length > 0) {
    const lo = Math.min(...nums);
    const hi = Math.max(...nums);
    out.bhk = lo === hi ? String(lo) : `${lo}-${hi}`;
  }

  // sizeSqft: smallest super built-up min, fallback to smallest carpet min
  const minOf = (key) => {
    const vals = towers.map((t) => t[key]).filter(isPositive);
    return vals.length ? Math.min(...vals) : null;
  };
  const size = minOf("superBuiltUpMin") ?? minOf("carpetMin");
  if (size !== null) out.sizeSqft = size;

  return out;
}

/**
 * Mongoose does not apply nested defaults on $set, so a PATCH of
 * { floorRise: { enabled: false } } would leave a half-empty object. Fill the
 * full shape so the whole sub-object is always replaced cleanly.
 */
function normalizePricingBlocks(body) {
  if (!body || typeof body !== "object") return body;
  const out = { ...body };
  if (out.floorRise) {
    out.floorRise = {
      enabled: false,
      type: "perSqft",
      value: null,
      fromFloor: null,
      ...out.floorRise,
    };
  }
  if (out.viewPlc) {
    out.viewPlc = {
      enabled: false,
      type: "perSqft",
      value: null,
      facings: [],
      ...out.viewPlc,
    };
  }
  return out;
}

/**
 * POST /api/properties
 */
const createProperty = asyncHandler(async (req, res) => {
  const body = deriveSummaryFromTowers(
    normalizePricingBlocks(stripAeFields(req.body, req.org)),
    { isCreate: true },
  );
  const property = await Property.create({
    ...body,
    ownerId: req.user.id,
  });
  return new ApiResponse(201, { property }, "Property created").send(res);
});

/**
 * GET /api/properties
 * Brokers get read-only access to ALL active properties (across builders) so
 * they can browse inventory for matching; builders/admins are scoped to their own.
 */
const listProperties = asyncHandler(async (req, res) => {
  const {
    page,
    limit,
    search,
    city,
    propertyType,
    bhk,
    minBudget,
    maxBudget,
    isActive,
    availability,
    sortBy,
    sortOrder,
  } = req.query;

  const filter = {};
  if (req.user.role === "broker") {
    filter.isActive = true; // brokers only ever see live inventory
  } else {
    Object.assign(filter, scopeToOwner(req));
    if (isActive !== undefined) filter.isActive = isActive;
  }

  if (city) filter.city = new RegExp(`^${city}$`, "i");
  if (propertyType) filter.propertyType = new RegExp(`^${propertyType}$`, "i");
  if (bhk) filter.bhk = bhk;
  if (availability)
    filter.availability =
      availability === "available"
        ? { $nin: ["booked", "sold"] }
        : availability;
  if (search) filter.$text = { $search: search };

  // Budget overlap: a property matches if its range overlaps the requested range at all.
  if (minBudget !== undefined) filter.budgetMax = { $gte: minBudget };
  if (maxBudget !== undefined)
    filter.budgetMin = { ...(filter.budgetMin || {}), $lte: maxBudget };

  const sort = { [sortBy]: sortOrder === "asc" ? 1 : -1 };

  const [properties, total] = await Promise.all([
    Property.find(filter)
      .sort(sort)
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Property.countDocuments(filter),
  ]);

  return new ApiResponse(200, {
    properties,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  }).send(res);
});

/**
 * GET /api/properties/:id
 */
const getProperty = asyncHandler(async (req, res) => {
  const filter =
    req.user.role === "broker"
      ? { _id: req.params.id, isActive: true }
      : { _id: req.params.id, ...scopeToOwner(req) };
  const property = await Property.findOne(filter);
  if (!property) throw ApiError.notFound("Property not found");
  return new ApiResponse(200, { property }).send(res);
});

/**
 * PATCH /api/properties/:id
 */
const updateProperty = asyncHandler(async (req, res) => {
  const body = deriveSummaryFromTowers(
    normalizePricingBlocks(stripAeFields(req.body, req.org)),
  );
  const property = await Property.findOneAndUpdate(
    { _id: req.params.id, ...scopeToOwner(req) },
    { $set: body },
    { new: true, runValidators: true },
  );
  if (!property) throw ApiError.notFound("Property not found");
  return new ApiResponse(200, { property }, "Property updated").send(res);
});

/**
 * DELETE /api/properties/:id
 */
const deleteProperty = asyncHandler(async (req, res) => {
  const property = await Property.findOneAndDelete({
    _id: req.params.id,
    ...scopeToOwner(req),
  });
  if (!property) throw ApiError.notFound("Property not found");
  return new ApiResponse(200, null, "Property deleted").send(res);
});

/**
 * POST /api/properties/bulk-delete
 */
const bulkDeleteProperties = asyncHandler(async (req, res) => {
  const { ids } = req.body;
  const result = await Property.deleteMany({
    _id: { $in: ids },
    ...scopeToOwner(req),
  });
  return new ApiResponse(
    200,
    { deletedCount: result.deletedCount },
    "Properties deleted",
  ).send(res);
});

/**
 * GET /api/properties/export
 */
const exportProperties = asyncHandler(async (req, res) => {
  const { city, propertyType, bhk } = req.query;
  const filter = { ...scopeToOwner(req) };
  if (city) filter.city = new RegExp(`^${city}$`, "i");
  if (propertyType) filter.propertyType = new RegExp(`^${propertyType}$`, "i");
  if (bhk) filter.bhk = bhk;

  const properties = await Property.find(filter).sort({ createdAt: -1 }).lean();

  const fields = [
    "projectName",
    "builderName",
    "propertyType",
    "bhk",
    "location",
    "city",
    "budgetMin",
    "budgetMax",
    "sizeSqft",
    "amenities",
    "parking",
    "reraNumber",
    "nearbyMetro",
    "nearbySchool",
    "nearbyHospital",
    "mapsLink",
    "floor",
    "availability",
    "possession",
    "isActive",
    "createdAt",
  ];
  const parser = new CsvParser({ fields });
  const csv = parser.parse(
    properties.map((p) => ({ ...p, amenities: (p.amenities || []).join("|") })),
  );

  res.setHeader("Content-Type", "text/csv");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="properties-export-${Date.now()}.csv"`,
  );
  return res.send(csv);
});

module.exports = {
  previewImport,
  confirmImport,
  createProperty,
  uploadBrochureAndImages,
  extractBrochureForReview,
  confirmBrochureProperty,
  listProperties,
  getProperty,
  updateProperty,
  deleteProperty,
  bulkDeleteProperties,
  exportProperties,
};
