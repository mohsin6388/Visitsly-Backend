const express = require("express");
const rateLimit = require("express-rate-limit");
const router = express.Router();
const c = require("../controllers/inboundController");

// Public lead capture — keep bots from flooding a company's CRM.
const limiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
});

router.get("/form/:key", c.formInfo);
router.post("/leads/:key", limiter, c.submitLead);
router.post("/google-ads/:key", c.googleAds);

// Dubai portals (AE only). Secret header se verify hota hai; portals kam IPs se aate hain, isliye limit zyada.
const portalLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: Number(process.env.PORTAL_WEBHOOK_RATE_MAX) || 600,
  standardHeaders: true,
  legacyHeaders: false,
});
router.post(
  "/portal/:key/:portal",
  portalLimiter,
  require("../controllers/portalWebhookController").receive,
);

module.exports = router;
