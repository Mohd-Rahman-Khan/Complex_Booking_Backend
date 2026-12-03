const mongoose = require("mongoose");

const User = require("../models/User");
const Complex = require("../models/Complex");
const Agency = require("../models/Agency");
const AgencyMember = require("../models/AgencyMember");
const AgencyAssignment = require("../models/AgencyAssignment");

const AGENCY_PERMISSIONS = [
  "manageComplex",
  "manageSports",
  "manageSlots",
  "managePricing",
  "manageDiscounts",
  "manageSubadmins",
  "manageCoaches",
  "manageBookings",
  "manageCancellation",
  "manageAvailability",
  "viewRevenue",
];

const OWNER_ONLY_PERMISSIONS = [
  "assignAgency",
  "revokeAgency",
  "manageBankDetails",
  "deleteComplex",
  "transferOwnership",
  "manageAgreement",
];

const accessError = (message, statusCode = 403) => {
  const error = new Error(message);

  error.statusCode = statusCode;

  return error;
};

// ==========================================
// GET ACTIVE AGENCY ASSIGNMENT
// ==========================================

const getActiveAgencyAssignment = async (complexId, ownerId) => {
  const now = new Date();

  return AgencyAssignment.findOne({
    complexId,
    ownerId,
    status: "active",

    startDate: {
      $lte: now,
    },

    endDate: {
      $gt: now,
    },

    acceptedAt: {
      $ne: null,
    },

    acceptedBy: {
      $ne: null,
    },
  }).lean();
};

// ==========================================
// CHECK COMPLEX ACCESS
// ==========================================

const checkComplexAccess = async ({ userId, complexId, permission }) => {
  if (
    !mongoose.Types.ObjectId.isValid(userId) ||
    !mongoose.Types.ObjectId.isValid(complexId)
  ) {
    throw accessError("Invalid user or complex ID", 400);
  }

  if (
    !AGENCY_PERMISSIONS.includes(permission) &&
    !OWNER_ONLY_PERMISSIONS.includes(permission)
  ) {
    throw accessError("Unknown permission", 400);
  }

  const user = await User.findOne({
    _id: userId,
    isActive: true,
    isPhoneVerified: true,
  }).select("_id role");

  if (!user) {
    throw accessError("User is inactive or unavailable", 401);
  }

  const complex = await Complex.findById(complexId);

  if (!complex) {
    throw accessError("Complex not found", 404);
  }

  // ======================================
  // ORIGINAL OWNER ACCESS
  // ======================================

  if (
    user.role === "complex_admin" &&
    String(complex.adminId) === String(userId)
  ) {
    return {
      allowed: true,
      accessType: "owner",

      complex,

      ownerId: complex.adminId,

      actorId: user._id,

      agencyId: null,

      assignmentId: null,
    };
  }

  // ======================================
  // OWNER-ONLY OPERATIONS
  // ======================================

  if (OWNER_ONLY_PERMISSIONS.includes(permission)) {
    throw accessError("Only the complex owner can perform this operation");
  }

  // ======================================
  // AGENCY ROLE CHECK
  // ======================================

  if (user.role !== "agency_admin") {
    throw accessError("You do not have access to this complex");
  }

  if (!complex.isActive) {
    throw accessError("Complex is inactive");
  }

  if (complex.managementType !== "agency") {
    throw accessError("Complex is not agency managed");
  }

  // ======================================
  // CHECK AGREEMENT
  // ======================================

  const assignment = await getActiveAgencyAssignment(
    complex._id,
    complex.adminId,
  );

  if (
    !assignment ||
    String(complex.activeAgencyAssignmentId) !== String(assignment._id)
  ) {
    throw accessError("No valid agency agreement found");
  }

  // ======================================
  // CHECK ACTIVE AGENCY
  // ======================================

  const agency = await Agency.findOne({
    _id: assignment.agencyId,
    isActive: true,
    verificationStatus: "verified",
  }).lean();

  if (!agency) {
    throw accessError("Agency is inactive or unverified");
  }

  // ======================================
  // CHECK AGREEMENT PERMISSIONS
  // ======================================

  if (assignment.permissions?.[permission] !== true) {
    throw accessError(`Agency does not have ${permission} permission`);
  }

  // ======================================
  // CHECK AGENCY MEMBERSHIP
  // ======================================

  const member = await AgencyMember.findOne({
    agencyId: agency._id,
    userId: user._id,
    isActive: true,
  }).lean();

  if (!member) {
    throw accessError("You are not an active member of this agency");
  }

  const isAgencyOwner =
    member.memberRole === "owner" &&
    String(agency.ownerUserId) === String(user._id);

  // Non-owner employees require explicit permission
  if (!isAgencyOwner && !member.permissions.includes(permission)) {
    throw accessError("Your agency account does not have this permission");
  }

  return {
    allowed: true,

    accessType: "agency",

    complex,

    ownerId: complex.adminId,

    actorId: user._id,

    agencyId: agency._id,

    assignmentId: assignment._id,

    agency,

    assignment,

    member,
  };
};

module.exports = {
  AGENCY_PERMISSIONS,
  OWNER_ONLY_PERMISSIONS,
  checkComplexAccess,
  getActiveAgencyAssignment,
};
