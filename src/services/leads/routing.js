const Organization = require("../../models/Organization");
const User = require("../../models/User");
const Lead = require("../../models/Lead");
const Conversation = require("../../models/Conversation");
const Notification = require("../../models/Notification");
const Property = require("../../models/Property");
const logger = require("../../utils/logger");

/**
 * Round-robin lead assignment. Eligible = the agent list chosen in
 * Settings → Lead routing, or every active agent of the company.
 */
async function eligibleUsers(org) {
  const ids = (org.routing?.agentIds || []).map(String);
  if (ids.length) {
    const users = await User.find({
      _id: { $in: ids },
      orgId: org._id,
      isActive: true,
    })
      .select("_id name")
      .lean();
    return ids
      .map((id) => users.find((u) => String(u._id) === id))
      .filter(Boolean);
  }
  // Legacy 'manager' users are treated as agents.
  return User.find({
    orgId: org._id,
    isActive: true,
    orgRole: { $in: ["agent", "manager"] },
  })
    .sort({ createdAt: 1 })
    .select("_id name")
    .lean();
}

async function assignLead(
  lead,
  user,
  { notify = true, source = "manual" } = {},
) {
  await Lead.updateOne(
    { _id: lead._id },
    {
      $set: {
        assignedTo: user ? user._id : null,
        assignedAt: user ? new Date() : null,
        assignSource: user ? source : null,
      },
    },
  );
  await Conversation.updateOne(
    { leadId: lead._id },
    { $set: { assignedTo: user ? user._id : null } },
  );
  if (user && notify) {
    await Notification.create({
      userId: lead.ownerId,
      type: "lead_assigned",
      title: `${lead.name} → ${user.name}`,
      body: `New lead assigned to ${user.name}${lead.source ? ` (${lead.source})` : ""}.`,
      link: `/whatsapp/conversations?lead=${lead._id}`,
    }).catch(() => {});
  }
}

/** Assigns using the company's routing rule. Returns the user or null. */
async function autoAssign(orgSnap, lead) {
  if (!orgSnap || orgSnap.routing?.mode !== "round_robin" || lead.assignedTo)
    return null;
  // Team Lead Assignment is a Growth+ feature (enforced server-side).
  if (!require("../saas/subscription").hasFeature(orgSnap, "teamRouting"))
    return null;
  const users = await eligibleUsers(orgSnap);
  if (!users.length) return null;
  await Organization.updateOne(
    { _id: orgSnap._id },
    { $inc: { "routing.lastIndex": 1 } },
  );
  const updated = await Organization.findById(orgSnap._id)
    .select("routing.lastIndex")
    .lean();
  const idx =
    (((updated?.routing?.lastIndex || 0) % users.length) + users.length) %
    users.length;
  const user = users[idx];
  try {
    await assignLead(lead, user, { source: "round_robin" });
  } catch (err) {
    logger.warn("[routing] assign failed", { error: err.message });
    return null;
  }
  return user;
}

/**
 * Property-based routing: each property can have a team member (Property.assignedTo).
 * When a lead is tied to such a property, the lead goes to that member.
 *  - unassigned lead → assigned.
 *  - lead only auto-assigned by round robin (and `replaceRoundRobin`) → moved to the property's member.
 *  - an owner's manual assignment is never overridden.
 * Returns the user, or null when nothing changed (no member set, feature off, etc.).
 */
async function assignFromProperty(
  orgSnap,
  lead,
  propertyId,
  { replaceRoundRobin = false } = {},
) {
  if (!orgSnap || !lead || !propertyId) return null;
  if (!require("../saas/subscription").hasFeature(orgSnap, "teamRouting"))
    return null;
  const prop = await Property.findOne({
    _id: propertyId,
    ownerId: lead.ownerId,
  })
    .select("assignedTo projectName")
    .lean();
  if (!prop) return null;
  // A project can have many unit rows with the same name: if this row has no member, use the
  // member set on another unit of the same project.
  let assignee = prop.assignedTo;
  if (!assignee && prop.projectName) {
    const esc = String(prop.projectName)
      .trim()
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const sibling = await Property.findOne({
      ownerId: lead.ownerId,
      assignedTo: { $ne: null },
      projectName: new RegExp("^" + esc + "$", "i"),
    })
      .select("assignedTo")
      .lean();
    assignee = sibling?.assignedTo || null;
  }
  if (!assignee) return null;
  const current = lead.assignedTo ? String(lead.assignedTo) : null;
  if (current) {
    if (!(replaceRoundRobin && lead.assignSource === "round_robin"))
      return null;
    if (current === String(assignee)) return null;
  }
  const user = await User.findOne({
    _id: assignee,
    orgId: orgSnap._id,
    isActive: true,
  })
    .select("_id name")
    .lean();
  if (!user) return null;
  await assignLead(lead, user, { source: "property" });
  lead.assignedTo = user._id; // keep the in-memory lead in step
  lead.assignSource = "property";
  return user;
}

/** Finds the property a form / portal / ad enquiry is about (by id, or by project name). */
async function findPropertyForEnquiry(ownerId, { propertyId, project } = {}) {
  if (propertyId) {
    const byId = await Property.findOne({ _id: propertyId, ownerId })
      .select("_id")
      .lean();
    if (byId) return byId._id;
  }
  const name = String(project || "")
    .trim()
    .toLowerCase();
  if (!name) return null;
  const props = await Property.find({ ownerId, isActive: { $ne: false } })
    .select("_id projectName")
    .limit(500)
    .lean();
  const exact = props.find(
    (p) =>
      String(p.projectName || "")
        .trim()
        .toLowerCase() === name,
  );
  if (exact) return exact._id;
  const partial = props.find((p) => {
    const pn = String(p.projectName || "")
      .trim()
      .toLowerCase();
    return pn.length >= 3 && (name.includes(pn) || pn.includes(name));
  });
  return partial ? partial._id : null;
}

module.exports = {
  autoAssign,
  assignLead,
  eligibleUsers,
  assignFromProperty,
  findPropertyForEnquiry,
};
