const mongoose = require("mongoose");

/**
 * Durable outbox for webhook events forwarded to another product.
 *
 * One document per Meta `change`. `eventKey` is unique, which gives us:
 *   - idempotency: Meta re-delivering the same webhook never creates a second job,
 *   - a stable id (sent as X-Visitsly-Event-Id) the receiver can dedupe on.
 *
 * The raw event body is kept until delivered (then cleared) or until the TTL
 * removes the document. Dead jobs keep their body so they can be replayed.
 * No `ownerId` field: platform-level data, outside tenant scoping.
 */
const webhookForwardSchema = new mongoose.Schema(
  {
    eventKey: { type: String, required: true, unique: true },
    product: { type: String, default: "bulkautopilot" },
    body: { type: String, default: null },
    status: {
      type: String,
      enum: ["pending", "sending", "delivered", "dead"],
      default: "pending",
    },
    attempts: { type: Number, default: 0 },
    nextAttemptAt: { type: Date, default: Date.now },
    lockedAt: { type: Date, default: null },
    lastError: { type: String, default: null },
    lastStatusCode: { type: Number, default: null },
    deliveredAt: { type: Date, default: null },
    // Non-sensitive routing info, for support/debugging only.
    meta: {
      phoneNumberId: { type: String, default: null },
      wabaId: { type: String, default: null },
      field: { type: String, default: null },
    },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true, collection: "webhook_forwards" },
);

webhookForwardSchema.index({ status: 1, nextAttemptAt: 1 });
webhookForwardSchema.index({ status: 1, lockedAt: 1 });
webhookForwardSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports =
  mongoose.models.WebhookForward ||
  mongoose.model("WebhookForward", webhookForwardSchema);
