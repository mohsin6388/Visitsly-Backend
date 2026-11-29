const mongoose = require('mongoose');
const { Schema } = mongoose;

const CATEGORIES = ['billing', 'whatsapp', 'ai', 'leads', 'campaigns', 'account', 'bug', 'feature', 'other'];
const STATUSES = ['open', 'in_progress', 'waiting_customer', 'resolved', 'closed'];
const PRIORITIES = ['low', 'normal', 'high', 'urgent'];

const messageSchema = new Schema(
  {
    authorType: { type: String, enum: ['customer', 'admin'], required: true },
    authorId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    authorName: { type: String, default: '' },
    body: { type: String, required: true, maxlength: 5000 },
    attachments: [{ _id: false, url: String, name: String }],
    internal: { type: Boolean, default: false }, // admin-only note, never shown to the customer
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

/**
 * Customer → Visitsly support ticket. No `ownerId` on purpose (the tenant-scope
 * plugin must not touch it); the customer API filters by `orgId` itself.
 */
const supportTicketSchema = new Schema(
  {
    number: { type: String, unique: true, index: true }, // TKT-1001
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subject: { type: String, required: true, trim: true, maxlength: 200 },
    category: { type: String, enum: CATEGORIES, default: 'other' },
    priority: { type: String, enum: PRIORITIES, default: 'normal' },
    status: { type: String, enum: STATUSES, default: 'open', index: true },
    messages: { type: [messageSchema], default: [] },
    lastMessageAt: { type: Date, default: Date.now, index: true },
    lastReplyBy: { type: String, enum: ['customer', 'admin'], default: 'customer' },
    // Unread markers: customer has not seen the latest admin reply / admin has not seen the latest customer message.
    customerUnread: { type: Boolean, default: false },
    adminUnread: { type: Boolean, default: true },
    assignedTo: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    resolvedAt: { type: Date, default: null },
    rating: { type: Number, min: 1, max: 5, default: null },
  },
  { timestamps: true },
);

supportTicketSchema.index({ orgId: 1, lastMessageAt: -1 });
supportTicketSchema.index({ status: 1, lastMessageAt: -1 });

module.exports = mongoose.model('SupportTicket', supportTicketSchema);
module.exports.CATEGORIES = CATEGORIES;
module.exports.STATUSES = STATUSES;
module.exports.PRIORITIES = PRIORITIES;
