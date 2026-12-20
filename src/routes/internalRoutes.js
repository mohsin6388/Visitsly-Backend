const express = require("express");
const router = express.Router();

const verifyInternalSignature = require("../middlewares/verifyInternalSignature");
const ctrl = require("../controllers/internalBulkAutopilotController");

// Server-to-server only. Every route is HMAC-signed with
// BULKAUTOPILOT_REGISTRY_SECRET (404 when that variable is not set).
// Keep this prefix off the public internet at the reverse proxy if possible and
// call it over loopback / a private network.
router.post("/bulkautopilot/routes", verifyInternalSignature, ctrl.register);
router.post(
  "/bulkautopilot/routes/remove",
  verifyInternalSignature,
  ctrl.unregister,
);
router.get("/bulkautopilot/routes", verifyInternalSignature, ctrl.lookup);
router.get(
  "/bulkautopilot/forward-stats",
  verifyInternalSignature,
  ctrl.forwardStats,
);

module.exports = router;
