const asyncHandler = require("../utils/asyncHandler");
const ApiError = require("../utils/ApiError");
const ApiResponse = require("../utils/ApiResponse");
const cloudinary = require("../config/cloudinary");
const { uploadBufferToCloudinary } = require("../services/cloudinaryUpload");
const { isBuilderOrg } = require("../services/properties/builderInventory");

const isPdf = (f) =>
  f.mimetype === "application/pdf" ||
  String(f.originalname || "")
    .toLowerCase()
    .endsWith(".pdf");

/**
 * POST /api/properties/floor-plans   (multipart, field name "files", up to 10)
 * Builder only. Uploads floor plans / master plan / legal documents and returns
 * their URLs. The form then puts the URLs into configurations[].floorPlanUrls,
 * masterPlanUrl or legalDocuments[].url and saves them with the normal property API.
 */
const uploadFloorPlanFiles = asyncHandler(async (req, res) => {
  if (!isBuilderOrg(req.org)) {
    throw ApiError.forbidden(
      "Floor plan upload is available for Builder accounts only.",
    );
  }
  const files = req.files || [];
  if (!files.length)
    throw ApiError.badRequest('Attach at least one file in the "files" field.');

  const uploaded = [];
  try {
    for (const f of files) {
      const pdf = isPdf(f);
      const result = await uploadBufferToCloudinary(f.buffer, {
        folder: "properties/floor-plans",
        resourceType: pdf ? "raw" : "image",
      });
      uploaded.push({
        url: result.secure_url,
        publicId: result.public_id,
        originalName: f.originalname,
        type: pdf ? "pdf" : "image",
        resourceType: pdf ? "raw" : "image",
      });
    }
  } catch (err) {
    // all-or-nothing: remove what was already uploaded
    for (const u of uploaded) {
      await cloudinary.uploader
        .destroy(u.publicId, { resource_type: u.resourceType })
        .catch(() => {});
    }
    throw err;
  }

  return new ApiResponse(
    201,
    {
      files: uploaded.map(({ resourceType, ...rest }) => rest),
      urls: uploaded.map((u) => u.url),
    },
    `Uploaded ${uploaded.length} file${uploaded.length === 1 ? "" : "s"}`,
  ).send(res);
});

module.exports = { uploadFloorPlanFiles };
