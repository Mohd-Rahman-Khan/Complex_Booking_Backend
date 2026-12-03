const mongoose = require("mongoose");

const ObjectId = mongoose.Schema.Types.ObjectId;

const amountField = () => ({
  type: Number,
  default: 0,
  min: 0,
});

const agencySettlementSchema = new mongoose.Schema(
  {
    settlementNumber: {
      type: String,
      required: true,
      unique: true,
    },

    agencyId: {
      type: ObjectId,
      ref: "Agency",
      required: true,
      index: true,
    },

    assignmentId: {
      type: ObjectId,
      ref: "AgencyAssignment",
      required: true,
      index: true,
    },

    ownerId: {
      type: ObjectId,
      ref: "User",
      required: true,
    },

    complexId: {
      type: ObjectId,
      ref: "Complex",
      required: true,
    },

    fromDate: {
      type: Date,
      required: true,
    },

    toDate: {
      type: Date,
      required: true,
    },

    revenueModel: {
      type: String,
      enum: ["revenue_share", "fixed_fee", "lease", "hybrid"],
      required: true,
    },

    bookingIds: {
      type: [
        {
          type: ObjectId,
          ref: "Booking",
        },
      ],
      default: [],
    },

    totalBookings: amountField(),

    totalBaseAmount: amountField(),

    totalDiscountAmount: amountField(),

    totalGroundRevenue: amountField(),

    totalCoachAmount: amountField(),

    totalGstAmount: amountField(),

    totalRefundAmount: amountField(),

    agencyCommission: amountField(),

    ownerBookingShare: amountField(),

    fixedManagementFee: amountField(),

    leaseRent: amountField(),

    gatewayCharges: amountField(),

    // Actual amount to transfer after reconciliation
    payableAmount: amountField(),

    paymentDirection: {
      type: String,
      enum: ["owner_to_agency", "agency_to_owner", "none"],
      default: "none",
    },

    currency: {
      type: String,
      enum: ["INR"],
      default: "INR",
    },

    status: {
      type: String,
      enum: [
        "draft",
        "pending",
        "approved",
        "processing",
        "settled",
        "failed",
        "cancelled",
      ],
      default: "draft",
      index: true,
    },

    paymentMethod: {
      type: String,
      default: "",
    },

    transactionId: {
      type: String,
      default: "",
    },

    approvedBy: {
      type: ObjectId,
      ref: "User",
      default: null,
    },

    approvedAt: {
      type: Date,
      default: null,
    },

    settledAt: {
      type: Date,
      default: null,
    },

    notes: {
      type: String,
      default: "",
    },
  },
  {
    timestamps: true,
  },
);

agencySettlementSchema.pre("validate", function () {
  if (this.fromDate && this.toDate && this.toDate <= this.fromDate) {
    this.invalidate("toDate", "Invalid settlement period");
  }
});

agencySettlementSchema.index(
  {
    assignmentId: 1,
    fromDate: 1,
    toDate: 1,
  },
  {
    unique: true,
  },
);

agencySettlementSchema.index({
  agencyId: 1,
  status: 1,
});

module.exports = mongoose.model("AgencySettlement", agencySettlementSchema);
