const multer = require("multer");

const ApiError = require("../utils/ApiError");

// Files memory mein rahengi.
// Controller/service inhe Cloudinary ya kisi storage par upload karega.
const storage = multer.memoryStorage();

/* =========================
   CSV UPLOAD
========================= */

const csvFileFilter = (req, file, cb) => {
  const filename = String(file.originalname || "").toLowerCase();
  const isCsv = filename.endsWith(".csv") || file.mimetype === "text/csv";
  const isXlsx =
    filename.endsWith(".xlsx") ||
    file.mimetype ===
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

  if (!isCsv && !isXlsx) {
    return cb(
      ApiError.badRequest(
        "Upload a .csv or .xlsx file. Legacy .xls files are not supported; save them as .xlsx first.",
      ),
    );
  }

  cb(null, true);
};

const uploadCsv = multer({
  storage,
  fileFilter: csvFileFilter,
  limits: {
    fileSize: 15 * 1024 * 1024, // 15MB
  },
});

/* =========================
   BROCHURE + PROPERTY IMAGES
========================= */

const brochureFileFilter = (req, file, cb) => {
  const isPdf =
    file.mimetype === "application/pdf" ||
    file.originalname.toLowerCase().endsWith(".pdf");

  const isImage = file.mimetype.startsWith("image/");

  // Brochure PDF
  if (file.fieldname === "brochure") {
    if (!isPdf) {
      return cb(ApiError.badRequest("Brochure must be a PDF file"));
    }

    return cb(null, true);
  }

  // Property images
  if (file.fieldname === "images") {
    if (!isImage) {
      return cb(
        ApiError.badRequest("Property images must be valid image files"),
      );
    }

    return cb(null, true);
  }

  return cb(
    ApiError.badRequest('Invalid upload field. Use "brochure" or "images"'),
  );
};

const uploadBrochure = multer({
  storage,
  fileFilter: brochureFileFilter,
  limits: {
    // Supports large real-estate collateral and high-resolution property images.
    fileSize: 30 * 1024 * 1024,

    // Maximum number of files
    files: 11,
  },
});

const uploadImage = multer({
  storage,
  fileFilter: (req, file, cb) => {
    const allowed = new Set([
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/gif",
      "image/avif",
    ]);
    if (!allowed.has(String(file.mimetype || "").toLowerCase())) {
      return cb(
        ApiError.badRequest("Image must be JPG, PNG, WebP, GIF or AVIF."),
      );
    }
    cb(null, true);
  },
  limits: { fileSize: 25 * 1024 * 1024, files: 1 },
});

/* =========================
   PROJECT VIDEO (one MP4 / 3GP, WhatsApp-sized)
========================= */

// WhatsApp (Meta) only accepts MP4 / 3GP videos up to 16 MB, so the same limit is enforced here:
// anything bigger could be shown on the card but never sent to a customer.
const MAX_VIDEO_MB = 16;

const videoMulter = multer({
  storage,
  fileFilter: (req, file, cb) => {
    const mime = String(file.mimetype || "").toLowerCase();
    const name = String(file.originalname || "").toLowerCase();
    const ok =
      mime === "video/mp4" ||
      mime === "video/3gpp" ||
      name.endsWith(".mp4") ||
      name.endsWith(".3gp");
    if (!ok) {
      return cb(
        ApiError.badRequest(
          "Video must be an MP4 (or 3GP) file, the formats WhatsApp can send.",
        ),
      );
    }
    cb(null, true);
  },
  limits: { fileSize: MAX_VIDEO_MB * 1024 * 1024, files: 1 },
});

const uploadVideo = {
  single: (field) => (req, res, next) =>
    videoMulter.single(field)(req, res, (err) => {
      if (err && err.code === "LIMIT_FILE_SIZE") {
        return next(
          ApiError.badRequest(
            `Video must be ${MAX_VIDEO_MB} MB or smaller (WhatsApp limit). Compress it and try again.`,
          ),
        );
      }
      return next(err);
    }),
};

/* =========================
   FLOOR PLANS / MASTER PLAN / LEGAL DOCS (Builder)
========================= */

const FLOOR_PLAN_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
  "application/pdf",
]);
const MAX_FLOOR_PLAN_MB = 25;
const MAX_FLOOR_PLAN_FILES = 10;

const floorPlanMulter = multer({
  storage,
  fileFilter: (req, file, cb) => {
    const mime = String(file.mimetype || "").toLowerCase();
    const isPdfName = String(file.originalname || "")
      .toLowerCase()
      .endsWith(".pdf");
    if (
      !FLOOR_PLAN_MIMES.has(mime) &&
      !(mime === "application/octet-stream" && isPdfName)
    ) {
      return cb(
        ApiError.badRequest(
          "Floor plans must be JPG, PNG, WebP, AVIF or PDF files.",
        ),
      );
    }
    cb(null, true);
  },
  limits: {
    fileSize: MAX_FLOOR_PLAN_MB * 1024 * 1024,
    files: MAX_FLOOR_PLAN_FILES,
  },
});

// Friendly errors for size / count limits.
const uploadFloorPlans = {
  array: (field) => (req, res, next) =>
    floorPlanMulter.array(field, MAX_FLOOR_PLAN_FILES)(req, res, (err) => {
      if (err && err.code === "LIMIT_FILE_SIZE") {
        return next(
          ApiError.badRequest(
            `Each file must be ${MAX_FLOOR_PLAN_MB} MB or smaller.`,
          ),
        );
      }
      if (
        err &&
        (err.code === "LIMIT_FILE_COUNT" ||
          err.code === "LIMIT_UNEXPECTED_FILE")
      ) {
        return next(
          ApiError.badRequest(
            `You can upload up to ${MAX_FLOOR_PLAN_FILES} files at a time.`,
          ),
        );
      }
      return next(err);
    }),
};

module.exports = {
  uploadFloorPlans,
  uploadImage,
  uploadCsv,
  uploadBrochure,
  uploadVideo,
  MAX_VIDEO_MB,
};
