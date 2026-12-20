const mongoose = require("mongoose");

/**
 * Routing registry for the shared Meta webhook.
 *
 * Visitsly's own numbers are NOT stored here: they are resolved from the
 * Organization collection exactly as before. This collection only lists the
 * phone numbers / WhatsApp Business Accounts that belong to ANOTHER product
 * (today: BulkAutopilot) so the webhook dispatcher knows where to send them.
 *
 * Deliberately has no `ownerId` field: it is platform-level data, so the
 * tenant-scope plugin never touches it.
 */
const webhookRouteSchema = new mongoose.Schema(
  {
    product: {
      type: String,
      enum: ["bulkautopilot"],
      default: "bulkautopilot",
      index: true,
    },
    kind: {
      type: String,
      enum: ["phone_number_id", "waba_id"],
      required: true,
    },
    externalId: { type: String, required: true, trim: true },
    label: { type: String, default: null, maxlength: 120 },
    status: { type: String, enum: ["active", "disabled"], default: "active" },
  },
  { timestamps: true, collection: "webhook_routes" },
);

// One Meta asset can belong to only one product.
webhookRouteSchema.index({ kind: 1, externalId: 1 }, { unique: true });

module.exports =
  mongoose.models.WebhookRoute ||
  mongoose.model("WebhookRoute", webhookRouteSchema);
