const asyncHandler = require("../utils/asyncHandler");
const ApiError = require("../utils/ApiError");
const ApiResponse = require("../utils/ApiResponse");
const PropertySite = require("../models/PropertySite");
const Property = require("../models/Property");
const { uploadBufferToCloudinary } = require("../services/cloudinaryUpload");
const { upsertSite, keyFor } = require("../services/sites/siteBrochure");
const cloudinary = require("../config/cloudinary");
const logger = require("../utils/logger");

const MAX_VIDEOS_PER_SITE = 10;

/** Best-effort removal of a Cloudinary file (never throws). */
async function destroyQuietly(publicId, resourceType) {
  if (!publicId) return;
  try {
    await cloudinary.uploader.destroy(publicId, {
      resource_type: resourceType,
    });
  } catch (err) {
    logger.warn("[sites] Cloudinary cleanup failed", {
      publicId,
      error: err.message,
    });
  }
}
function imagePublicId(url) {
  // https://res.cloudinary.com/<cloud>/image/upload/v123/properties/images/abc.jpg → properties/images/abc
  const m = String(url || "").match(/\/upload\/(?:v\d+\/)?(.+?)\.[a-z0-9]+$/i);
  return m ? m[1] : null;
}

function scopeOwnerId(req) {
  if (req.user.role === "admin" && req.query.ownerId) return req.query.ownerId;
  return req.user.id;
}

/**
 * GET /api/sites — every site with its brochures plus unit counts from the
 * Properties sheet. Projects that exist only as sheet rows are listed too,
 * so a brochure can be added to them in one click.
 */
const listSites = asyncHandler(async (req, res) => {
  const ownerId = scopeOwnerId(req);
  const [sites, units] = await Promise.all([
    PropertySite.find({ ownerId }).sort({ name: 1 }).lean(),
    Property.find({ ownerId })
      .select("projectName city location availability brochureUrl brochureName")
      .lean(),
  ]);
  const byKey = new Map(
    sites.map((site) => [
      site.nameKey,
      { ...site, units: 0, available: 0, legacyBrochure: null },
    ]),
  );
  for (const unit of units) {
    const key = keyFor(unit.projectName);
    if (!key) continue;
    if (!byKey.has(key))
      byKey.set(key, {
        _id: null,
        name: unit.projectName,
        nameKey: key,
        city: unit.city || "",
        location: unit.location || "",
        brochures: [],
        images: [],
        videos: [],
        units: 0,
        available: 0,
        legacyBrochure: null,
      });
    const site = byKey.get(key);
    site.units += 1;
    if (!["booked", "sold"].includes(unit.availability)) site.available += 1;
    if (!site.city && unit.city) site.city = unit.city;
    if (!site.location && unit.location) site.location = unit.location;
    // Brochure saved on a unit row before sites existed: show it so it is not lost.
    if (unit.brochureUrl && !site.legacyBrochure)
      site.legacyBrochure = {
        url: unit.brochureUrl,
        name: unit.brochureName || "brochure.pdf",
      };
  }
  const list = [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name));
  return new ApiResponse(200, { sites: list }).send(res);
});

/** POST /api/sites/brochure — multipart: siteName, label?, city?, location?, brochure (PDF), images[] */
const uploadSiteBrochure = asyncHandler(async (req, res) => {
  const ownerId = scopeOwnerId(req);
  const siteName = String(req.body.siteName || "").trim();
  if (!siteName) throw ApiError.badRequest("Enter a site / project name.");
  const brochureFile = req.files?.brochure?.[0];
  const imageFiles = req.files?.images || [];
  if (!brochureFile && !imageFiles.length)
    throw ApiError.badRequest("Choose a brochure PDF or photos.");

  let brochure = null;
  if (brochureFile) {
    const result = await uploadBufferToCloudinary(brochureFile.buffer, {
      folder: "properties/brochures",
      resourceType: "raw",
    });
    brochure = {
      url: result.secure_url,
      publicId: result.public_id,
      name: brochureFile.originalname,
      label: String(req.body.label || "")
        .trim()
        .slice(0, 80),
    };
  }
  const images = [];
  for (const file of imageFiles) {
    const result = await uploadBufferToCloudinary(file.buffer, {
      folder: "properties/images",
      resourceType: "image",
    });
    images.push(result.secure_url);
  }
  const site = await upsertSite({
    ownerId,
    name: siteName,
    city: String(req.body.city || "").trim(),
    location: String(req.body.location || "").trim(),
    brochure,
    images,
  });
  return new ApiResponse(
    201,
    { site },
    `${brochure ? "Brochure" : "Photos"} saved for ${site.name}`,
  ).send(res);
});

/** PATCH /api/sites/:id — rename / city / location / description / maps link. */
const updateSite = asyncHandler(async (req, res) => {
  const ownerId = scopeOwnerId(req);
  const site = await PropertySite.findOne({ _id: req.params.id, ownerId });
  if (!site) throw ApiError.notFound("Site not found");
  const { name, city, location, description, mapsLink } = req.body;
  if (name && keyFor(name) !== site.nameKey) {
    const nameKey = keyFor(name);
    if (await PropertySite.exists({ ownerId, nameKey, _id: { $ne: site._id } }))
      throw ApiError.conflict("A site with this name already exists.");
    // Keep the sheet rows linked to the renamed site.
    await Property.updateMany(
      {
        ownerId,
        projectName: new RegExp(
          `^\\s*${site.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`,
          "i",
        ),
      },
      { $set: { projectName: name.trim() } },
    );
    site.name = name.trim();
    site.nameKey = nameKey;
  }
  if (city !== undefined) site.city = city;
  if (location !== undefined) site.location = location;
  if (description !== undefined) site.description = description;
  if (mapsLink !== undefined) site.mapsLink = mapsLink;
  await site.save();
  return new ApiResponse(200, { site }, "Site updated").send(res);
});

/** DELETE /api/sites/:id/brochures/:brochureId */
const removeBrochure = asyncHandler(async (req, res) => {
  const ownerId = scopeOwnerId(req);
  const site = await PropertySite.findOneAndUpdate(
    { _id: req.params.id, ownerId },
    { $pull: { brochures: { _id: req.params.brochureId } } },
    { new: true },
  );
  if (!site) throw ApiError.notFound("Site not found");
  return new ApiResponse(200, { site }, "Brochure removed").send(res);
});

/** DELETE /api/sites/:id/images — body { url } */
const removeImage = asyncHandler(async (req, res) => {
  const ownerId = scopeOwnerId(req);
  const site = await PropertySite.findOneAndUpdate(
    { _id: req.params.id, ownerId },
    { $pull: { images: req.body.url } },
    { new: true },
  );
  if (!site) throw ApiError.notFound("Site not found");
  return new ApiResponse(200, { site }, "Photo removed").send(res);
});

/**
 * POST /api/sites/videos — multipart: siteName, city?, location?, label?, and EITHER
 * video (MP4 / 3GP, max 16 MB = WhatsApp's limit) OR url (a link, e.g. YouTube).
 */
const uploadSiteVideo = asyncHandler(async (req, res) => {
  const ownerId = scopeOwnerId(req);
  const siteName = String(req.body.siteName || "").trim();
  if (!siteName) throw ApiError.badRequest("Enter a site / project name.");
  const file = req.file;
  const link = String(req.body.url || "").trim();
  const label = String(req.body.label || "")
    .trim()
    .slice(0, 80);
  if (!file && !link)
    throw ApiError.badRequest("Choose a video file or paste a video link.");

  const existing = await PropertySite.findOne({
    ownerId,
    nameKey: keyFor(siteName),
  })
    .select("videos")
    .lean();
  if ((existing?.videos?.length || 0) >= MAX_VIDEOS_PER_SITE) {
    throw ApiError.badRequest(
      `A project can have up to ${MAX_VIDEOS_PER_SITE} videos. Remove one first.`,
    );
  }

  let video;
  if (file) {
    const result = await uploadBufferToCloudinary(file.buffer, {
      folder: "properties/videos",
      resourceType: "video",
    });
    video = {
      kind: "file",
      url: result.secure_url,
      publicId: result.public_id,
      name: file.originalname,
      label,
      sizeBytes: file.size,
    };
  } else {
    let parsed;
    try {
      parsed = new URL(link);
    } catch {
      throw ApiError.badRequest(
        "Enter a valid video link starting with https://",
      );
    }
    if (!["http:", "https:"].includes(parsed.protocol))
      throw ApiError.badRequest(
        "Enter a valid video link starting with https://",
      );
    video = {
      kind: "link",
      url: parsed.toString(),
      name: label || parsed.hostname.replace(/^www\./, ""),
      label,
    };
  }

  await upsertSite({
    ownerId,
    name: siteName,
    city: String(req.body.city || "").trim(),
    location: String(req.body.location || "").trim(),
  });
  const site = await PropertySite.findOneAndUpdate(
    { ownerId, nameKey: keyFor(siteName) },
    { $push: { videos: video } },
    { new: true },
  );
  return new ApiResponse(
    201,
    { site },
    file ? `Video saved for ${site.name}` : `Video link saved for ${site.name}`,
  ).send(res);
});

/** DELETE /api/sites/:id/videos/:videoId */
const removeVideo = asyncHandler(async (req, res) => {
  const ownerId = scopeOwnerId(req);
  const before = await PropertySite.findOne({ _id: req.params.id, ownerId })
    .select("videos")
    .lean();
  if (!before) throw ApiError.notFound("Site not found");
  const video = (before.videos || []).find(
    (v) => String(v._id) === req.params.videoId,
  );
  const site = await PropertySite.findOneAndUpdate(
    { _id: req.params.id, ownerId },
    { $pull: { videos: { _id: req.params.videoId } } },
    { new: true },
  );
  if (video?.kind === "file") await destroyQuietly(video.publicId, "video");
  return new ApiResponse(200, { site }, "Video removed").send(res);
});

/**
 * POST /api/sites/delete-project — body { name }.
 * Deletes the whole project: its site (brochures, photos, videos) and every unit row of it
 * in the Properties sheet. Works for sheet-only projects (no site yet) too.
 */
const deleteProject = asyncHandler(async (req, res) => {
  const ownerId = scopeOwnerId(req);
  const nameKey = keyFor(req.body.name);
  if (!nameKey) throw ApiError.badRequest("Project name is required.");

  const site = await PropertySite.findOneAndDelete({ ownerId, nameKey });
  const units = await Property.find({ ownerId }).select("projectName").lean();
  const unitIds = units
    .filter((u) => keyFor(u.projectName) === nameKey)
    .map((u) => u._id);
  if (unitIds.length)
    await Property.deleteMany({ _id: { $in: unitIds }, ownerId });
  if (!site && !unitIds.length) throw ApiError.notFound("Project not found");

  // Files are cleaned up in the background; a failure here never blocks the delete.
  if (site) {
    (async () => {
      for (const b of site.brochures || [])
        await destroyQuietly(b.publicId, "raw");
      for (const v of site.videos || [])
        if (v.kind === "file") await destroyQuietly(v.publicId, "video");
      for (const url of site.images || [])
        await destroyQuietly(imagePublicId(url), "image");
    })();
  }
  return new ApiResponse(
    200,
    { deletedUnits: unitIds.length },
    "Project deleted",
  ).send(res);
});

module.exports = {
  listSites,
  uploadSiteBrochure,
  updateSite,
  removeBrochure,
  removeImage,
  uploadSiteVideo,
  removeVideo,
  deleteProject,
};
