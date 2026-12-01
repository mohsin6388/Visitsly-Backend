const asyncHandler = require("../utils/asyncHandler");
const ApiError = require("../utils/ApiError");
const ApiResponse = require("../utils/ApiResponse");
const dataProtection = require("../services/compliance/dataProtection");
const AuditLog = require("../models/AuditLog");
const orgService = require("../services/saas/orgService");

/** GET /api/org/data-export (owner only): leads, conversations, properties JSON file. */
const exportData = asyncHandler(async (req, res) => {
  if (!req.org) throw ApiError.badRequest("No company selected");
  await AuditLog.create({
    userId: req.user.actorId,
    orgId: req.org._id,
    action: "org.data_export",
    entityType: "Organization",
    entityId: req.org._id,
    ip: req.ip,
  }).catch(() => {});
  await dataProtection.exportOrgData(req.org, res);
});

/** POST /api/org/delete-request (owner only): soft delete + audit log + purge after DELETE_GRACE_DAYS. */
const deleteRequest = asyncHandler(async (req, res) => {
  if (!req.org) throw ApiError.badRequest("No company selected");
  const r = await dataProtection.requestDeletion(req.org, {
    userId: req.user.actorId,
    ip: req.ip,
  });
  orgService.invalidate(req.org._id);
  return new ApiResponse(
    200,
    { purgeAt: r.purgeAt, alreadyRequested: r.alreadyRequested },
    r.alreadyRequested
      ? "Deletion was already requested"
      : "Deletion requested. Your account is closed and data will be permanently deleted after the grace period.",
  ).send(res);
});

module.exports = { exportData, deleteRequest };
