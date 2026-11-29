const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const ApiResponse = require('../utils/ApiResponse');
const SupportTicket = require('../models/SupportTicket');
const Counter = require('../models/Counter');
const User = require('../models/User');
const Notification = require('../models/Notification');
const AuditLog = require('../models/AuditLog');

const OBJECT_ID = /^[a-f\d]{24}$/i;

async function nextNumber() {
  const c = await Counter.findOneAndUpdate({ _id: 'support-ticket' }, { $inc: { seq: 1 } }, { new: true, upsert: true });
  return `TKT-${1000 + c.seq}`;
}

/** What the customer may see: no internal admin notes. */
const publicTicket = (t, { withMessages = false } = {}) => ({
  id: String(t._id),
  number: t.number,
  subject: t.subject,
  category: t.category,
  priority: t.priority,
  status: t.status,
  unread: !!t.customerUnread,
  lastReplyBy: t.lastReplyBy,
  lastMessageAt: t.lastMessageAt,
  createdAt: t.createdAt,
  resolvedAt: t.resolvedAt,
  rating: t.rating,
  ...(withMessages && {
    messages: (t.messages || []).filter((m) => !m.internal).map((m) => ({
      id: String(m._id), authorType: m.authorType, authorName: m.authorType === 'admin' ? 'Visitsly Support' : m.authorName, body: m.body, attachments: m.attachments || [], createdAt: m.createdAt,
    })),
  }),
});

/** Owner sees every ticket of the company; an agent only the ones they raised. */
function scope(req) {
  const f = { orgId: req.org._id };
  if (req.user.orgRole !== 'owner' && !req.user.impersonating) f.userId = req.user.actorId;
  return f;
}

const notBlocked = (req) => {
  if (req.user.impersonating) throw ApiError.forbidden('Use the admin panel to reply to tickets');
};

/** GET /api/support/tickets?status= */
const list = asyncHandler(async (req, res) => {
  const filter = scope(req);
  if (['open', 'in_progress', 'waiting_customer', 'resolved', 'closed'].includes(req.query.status)) filter.status = req.query.status;
  const items = await SupportTicket.find(filter).select('-messages').sort({ lastMessageAt: -1 }).limit(200).lean();
  return new ApiResponse(200, { items: items.map((t) => publicTicket(t)), unread: items.filter((t) => t.customerUnread).length }).send(res);
});

/** GET /api/support/unread — badge in the sidebar. */
const unread = asyncHandler(async (req, res) => {
  const n = await SupportTicket.countDocuments({ ...scope(req), customerUnread: true });
  return new ApiResponse(200, { unread: n }).send(res);
});

/** POST /api/support/tickets { subject, category, priority?, message } */
const create = asyncHandler(async (req, res) => {
  notBlocked(req);
  const user = await User.findById(req.user.actorId).select('name');
  const { subject, category, priority, message } = req.body;
  const ticket = await SupportTicket.create({
    number: await nextNumber(),
    orgId: req.org._id,
    userId: req.user.actorId,
    subject,
    category,
    priority: priority || 'normal',
    messages: [{ authorType: 'customer', authorId: req.user.actorId, authorName: user?.name || req.user.name, body: message }],
    lastReplyBy: 'customer',
    adminUnread: true,
    customerUnread: false,
  });
  await AuditLog.create({ userId: req.user.actorId, orgId: req.org._id, action: 'support.ticket.create', entityType: 'SupportTicket', entityId: ticket._id, meta: { number: ticket.number, category }, ip: req.ip });
  return new ApiResponse(201, { ticket: publicTicket(ticket, { withMessages: true }) }, 'Ticket raised — we will reply soon').send(res);
});

async function load(req) {
  if (!OBJECT_ID.test(String(req.params.id))) throw ApiError.notFound('Ticket not found');
  const ticket = await SupportTicket.findOne({ _id: req.params.id, ...scope(req) });
  if (!ticket) throw ApiError.notFound('Ticket not found');
  return ticket;
}

/** GET /api/support/tickets/:id — opening it marks the admin reply as read. */
const get = asyncHandler(async (req, res) => {
  const ticket = await load(req);
  if (ticket.customerUnread && !req.user.impersonating) {
    ticket.customerUnread = false;
    await ticket.save();
  }
  return new ApiResponse(200, { ticket: publicTicket(ticket, { withMessages: true }) }).send(res);
});

/** POST /api/support/tickets/:id/reply { message } — also re-opens a resolved ticket. */
const reply = asyncHandler(async (req, res) => {
  notBlocked(req);
  const ticket = await load(req);
  if (ticket.status === 'closed') throw ApiError.badRequest('This ticket is closed. Please raise a new ticket.');
  const user = await User.findById(req.user.actorId).select('name');
  ticket.messages.push({ authorType: 'customer', authorId: req.user.actorId, authorName: user?.name || req.user.name, body: req.body.message });
  ticket.status = 'open';
  ticket.resolvedAt = null;
  ticket.lastMessageAt = new Date();
  ticket.lastReplyBy = 'customer';
  ticket.adminUnread = true;
  await ticket.save();
  return new ApiResponse(200, { ticket: publicTicket(ticket, { withMessages: true }) }, 'Reply sent').send(res);
});

/** POST /api/support/tickets/:id/close { rating? } — customer marks it solved. */
const close = asyncHandler(async (req, res) => {
  notBlocked(req);
  const ticket = await load(req);
  ticket.status = 'closed';
  ticket.resolvedAt = ticket.resolvedAt || new Date();
  if (req.body.rating) ticket.rating = req.body.rating;
  ticket.adminUnread = true;
  await ticket.save();
  return new ApiResponse(200, { ticket: publicTicket(ticket, { withMessages: true }) }, 'Ticket closed').send(res);
});

/** Called by the admin side when it replies: tell the customer in-app. */
async function notifyCustomer(ticket) {
  try {
    await Notification.create({ userId: ticket.userId, type: 'support_reply', title: `Support replied: ${ticket.number}`, body: ticket.subject, link: `/help?ticket=${ticket._id}` });
  } catch { /* notification is best effort */ }
}

module.exports = { list, unread, create, get, reply, close, notifyCustomer, publicTicket };
