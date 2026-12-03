const Agency = require("../models/Agency");

const { getActiveAgencyAssignment } = require("./complexAccessService");

const toPaise = (value) => {
  const amount = Number(value);

  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error("Invalid revenue amount");
  }

  const paise = Math.round(amount * 100);

  if (!Number.isSafeInteger(paise)) {
    throw new Error("Revenue amount is too large");
  }

  return paise;
};

const fromPaise = (value) => value / 100;

// ==========================================
// CALCULATE AGENCY REVENUE
// ==========================================

const calculateAgencyRevenue = ({ groundPrice, revenueModel }) => {
  if (!groundPrice || !revenueModel) {
    throw new Error("Ground price and revenue model are required");
  }

  const basePaise = toPaise(groundPrice.baseAmount);

  const discountPaise = toPaise(groundPrice.discountAmount ?? 0);

  if (discountPaise > basePaise) {
    throw new Error("Invalid ground discount");
  }

  const eligiblePaise = basePaise - discountPaise;

  const percentage = Number(revenueModel.agencyPercentage ?? 0);

  if (!Number.isFinite(percentage) || percentage < 0 || percentage > 100) {
    throw new Error("Invalid agency commission percentage");
  }

  let agencyPaise = 0;
  let ownerPaise = eligiblePaise;

  switch (revenueModel.type) {
    // ====================================
    // REVENUE SHARE
    // ====================================

    case "revenue_share":

    // ====================================
    // HYBRID
    // ====================================

    case "hybrid": {
      agencyPaise = Math.round((eligiblePaise * percentage) / 100);

      ownerPaise = eligiblePaise - agencyPaise;

      break;
    }

    // ====================================
    // FIXED MONTHLY FEE
    // ====================================

    case "fixed_fee": {
      agencyPaise = 0;

      ownerPaise = eligiblePaise;

      break;
    }

    // ====================================
    // LEASE / RENTAL
    // ====================================

    case "lease": {
      agencyPaise = eligiblePaise;

      ownerPaise = 0;

      break;
    }

    default:
      throw new Error("Invalid agency revenue model");
  }

  return {
    eligibleGroundAmount: fromPaise(eligiblePaise),

    agencyAmount: fromPaise(agencyPaise),

    ownerAmount: fromPaise(ownerPaise),

    agencyPercentage: percentage,

    fixedMonthlyFee: fromPaise(toPaise(revenueModel.fixedMonthlyFee ?? 0)),

    monthlyRent: fromPaise(toPaise(revenueModel.monthlyRent ?? 0)),
  };
};

// ==========================================
// CREATE BOOKING AGENCY SNAPSHOT
// ==========================================

const buildAgencyBookingSnapshot = async ({ complex, price }) => {
  if (!complex || complex.managementType !== "agency") {
    return {
      managementType: "self",

      agencyDetails: null,

      agencySettlementStatus: "not_applicable",
    };
  }

  const assignment = await getActiveAgencyAssignment(
    complex._id,
    complex.adminId,
  );

  if (
    !assignment ||
    String(complex.activeAgencyAssignmentId) !== String(assignment._id)
  ) {
    const error = new Error("Complex agency agreement requires review");

    error.statusCode = 409;

    throw error;
  }

  const agency = await Agency.findOne({
    _id: assignment.agencyId,
    isActive: true,
    verificationStatus: "verified",
  }).lean();

  if (!agency) {
    const error = new Error("Managing agency is unavailable");

    error.statusCode = 409;

    throw error;
  }

  const revenue = calculateAgencyRevenue({
    groundPrice: price,
    revenueModel: assignment.revenueModel,
  });

  return {
    managementType: "agency",

    agencyDetails: {
      agencyId: agency._id,

      assignmentId: assignment._id,

      ownerId: complex.adminId,

      agencyName: agency.name,

      agreementNumber: assignment.agreementNumber,

      revenueModel: assignment.revenueModel.type,

      settlementCycle: assignment.revenueModel.settlementCycle,

      ...revenue,

      calculatedAt: new Date(),
    },

    agencySettlementStatus: "pending",
  };
};

module.exports = {
  calculateAgencyRevenue,
  buildAgencyBookingSnapshot,
};
