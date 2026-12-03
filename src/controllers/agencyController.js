const User = require("../models/User");
const Agency = require("../models/Agency");
const AgencyMember = require("../models/AgencyMember");
const {
  fail,
  id,
  handle,
  memberships,
  assignedComplexes,
} = require("../utils/agencyAccessService");
const audit = require("../utils/auditLogService");
const ok = (res, data, status = 200) =>
  res.status(status).json({ success: true, data });
exports.register = handle(async (req, res) => {
  const {
    name,
    agencyName,
    phone,
    email,
    address,
    city,
    gstNumber,
    registrationNumber,
  } = req.body || {};
  if (
    ![name, agencyName, phone].every(
      (x) => typeof x === "string" && x.trim(),
    ) ||
    !/^\+?\d{10,15}$/.test(phone.trim())
  )
    fail(400, "Name, agencyName and valid phone required");
  for (const v of [email, address, city, gstNumber, registrationNumber])
    if (v !== undefined && typeof v !== "string")
      fail(400, "Invalid agency field");
  if (email?.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
    fail(400, "Invalid email");
  const user = await User.create({
    name: name.trim(),
    phone: phone.trim(),
    email: email?.trim().toLowerCase() || undefined,
    role: "agency_admin",
    isPhoneVerified: false,
  });
  let agency;
  try {
    agency = await Agency.create({
      name: agencyName.trim(),
      ownerUserId: user._id,
      phone: user.phone,
      email: user.email || "",
      address,
      city,
      gstNumber,
      registrationNumber,
    });
    await AgencyMember.create({
      agencyId: agency._id,
      userId: user._id,
      memberRole: "owner",
      createdBy: user._id,
    });
  } catch (e) {
    if (agency) await Agency.deleteOne({ _id: agency._id });
    await User.deleteOne({ _id: user._id, isPhoneVerified: false });
    throw e;
  }
  ok(
    res,
    { agency, user: { id: user._id, role: user.role, phone: user.phone } },
    201,
  );
});
exports.my = handle(async (req, res) => {
  const members = await memberships(req.user.userId);
  const agencies = await Agency.find({
    _id: { $in: members.map((m) => m.agencyId) },
  }).lean();
  ok(res, { agencies, members });
});
exports.list = handle(async (req, res) => {
  const filter =
    req.user.role === "super_admin"
      ? {}
      : { isActive: true, verificationStatus: "verified" };
  const agencies = await Agency.find(filter)
    .select("name city logo description verificationStatus isActive")
    .sort({ name: 1 })
    .lean();
  ok(res, { agencies });
});
exports.verify = handle(async (req, res) => {
  if (!id(req.params.id)) fail(400, "Invalid agency ID");
  const { verificationStatus } = req.body || {};
  if (!["verified", "rejected"].includes(verificationStatus))
    fail(400, "Invalid verification status");
  const agency = await Agency.findById(req.params.id);
  if (!agency) fail(404, "Agency not found");
  if (
    verificationStatus === "verified" &&
    !(await User.exists({
      _id: agency.ownerUserId,
      role: "agency_admin",
      isActive: true,
      isPhoneVerified: true,
    }))
  )
    fail(409, "Agency owner must verify phone first");
  agency.verificationStatus = verificationStatus;
  await agency.save();
  await audit(req, "agency.verify", "Agency", {
    agencyId: agency._id,
    resourceId: String(agency._id),
    updatedData: { verificationStatus },
  });
  ok(res, { agency });
});
exports.complexes = handle(async (req, res) =>
  ok(res, { complexes: await assignedComplexes(req.user.userId) }),
);
exports.dashboard = handle(async (req, res) => {
  const complexes = await assignedComplexes(req.user.userId);
  ok(res, {
    complexes,
    stats: {
      totalComplexes: complexes.length,
      totalSports: complexes.reduce(
        (n, c) => n + c.sports.filter((s) => s.isActive).length,
        0,
      ),
    },
  });
});
