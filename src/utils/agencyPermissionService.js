const mongoose = require("mongoose");

const User = require("../models/User");
const Complex = require("../models/Complex");

const { assignedComplexes } = require("./agencyAccessService");

const createError = (message, statusCode = 403) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);

const sameId = (a, b) => String(a) === String(b);

// ==========================================
// GET ACTIVE LOGGED-IN USER
// ==========================================

const getActiveUser = async (user) => {
  if (!user?.userId || !isValidId(user.userId)) {
    throw createError("Authentication required", 401);
  }

  const account = await User.findOne({
    _id: user.userId,
    role: user.role,
    isActive: true,
    isPhoneVerified: true,
  });

  if (!account) {
    throw createError("Account is inactive or invalid");
  }

  return account;
};

// ==========================================
// GET ACCESSIBLE COMPLEXES
// ==========================================

const getAccessibleComplexes = async (user, permissions = []) => {
  const account = await getActiveUser(user);

  if (account.role === "complex_admin") {
    return Complex.find({
      adminId: account._id,
    }).lean();
  }

  if (account.role === "agency_admin") {
    const complexes = await assignedComplexes(account._id);

    return complexes.filter((complex) =>
      permissions.every(
        (permission) => complex.permissions?.[permission] === true,
      ),
    );
  }

  throw createError("Management access required");
};

// ==========================================
// CHECK COMPLEX ACCESS
// ==========================================

const requireComplexAccess = async ({ user, complexId, permissions = [] }) => {
  if (!isValidId(complexId)) {
    throw createError("Invalid complex ID", 400);
  }

  const complexes = await getAccessibleComplexes(user, permissions);

  const complex = complexes.find((item) => sameId(item._id, complexId));

  if (!complex) {
    throw createError("Complex not found or permission denied", 403);
  }

  return {
    complexId: complex._id,
    ownerId: complex.adminId,
    agencyId: complex.agencyId || null,
    assignmentId: complex.assignmentId || null,
    permissions: complex.permissions || {},
    isAgency: user.role === "agency_admin",
  };
};

// ==========================================
// CHECK EMBEDDED SPORT ACCESS
// ==========================================

const requireSportAccess = async ({ user, sportId, permissions = [] }) => {
  if (!isValidId(sportId)) {
    throw createError("Invalid sport ID", 400);
  }

  const complex = await Complex.findOne({
    "sports._id": sportId,
  }).select("_id");

  if (!complex) {
    throw createError("Sport not found", 404);
  }

  const access = await requireComplexAccess({
    user,
    complexId: complex._id,
    permissions,
  });

  return {
    ...access,
    sportId,
  };
};

module.exports = {
  createError,
  getActiveUser,
  getAccessibleComplexes,
  requireComplexAccess,
  requireSportAccess,
};
