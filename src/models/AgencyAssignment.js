const mongoose = require("mongoose");

const ObjectId = mongoose.Schema.Types.ObjectId;

const permissionsSchema = new mongoose.Schema(
  {
    manageComplex: {
      type: Boolean,
      default: true,
    },

    manageSports: {
      type: Boolean,
      default: true,
    },

    manageSlots: {
      type: Boolean,
      default: true,
    },

    managePricing: {
      type: Boolean,
      default: true,
    },

    manageDiscounts: {
      type: Boolean,
      default: true,
    },

    manageSubadmins: {
      type: Boolean,
      default: true,
    },

    manageCoaches: {
      type: Boolean,
      default: true,
    },

    manageBookings: {
      type: Boolean,
      default: true,
    },

    manageCancellation: {
      type: Boolean,
      default: false,
    },

    manageAvailability: {
      type: Boolean,
      default: true,
    },

    viewRevenue: {
      type: Boolean,
      default: true,
    },
  },
  { _id: false },
);

const revenueModelSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ["revenue_share", "fixed_fee", "lease", "hybrid"],
      required: true,
    },

    agencyPercentage: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },

    fixedMonthlyFee: {
      type: Number,
      default: 0,
      min: 0,
    },

    monthlyRent: {
      type: Number,
      default: 0,
      min: 0,
    },

    currency: {
      type: String,
      enum: ["INR"],
      default: "INR",
    },

    commissionBase: {
      type: String,
      enum: ["discounted_ground_amount"],
      default: "discounted_ground_amount",
    },

    settlementCycle: {
      type: String,
      enum: ["weekly", "monthly"],
      default: "monthly",
    },
  },
  { _id: false },
);

const agencyAssignmentSchema = new mongoose.Schema(
  {
    agencyId: {
      type: ObjectId,
      ref: "Agency",
      required: true,
      index: true,
    },

    complexId: {
      type: ObjectId,
      ref: "Complex",
      required: true,
    },

    ownerId: {
      type: ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    startDate: {
      type: Date,
      required: true,
    },

    // Exclusive end timestamp
    endDate: {
      type: Date,
      required: true,
    },

    status: {
      type: String,
      enum: [
        "pending",
        "active",
        "suspended",
        "expired",
        "terminated",
        "rejected",
      ],
      default: "pending",
      index: true,
    },

    permissions: {
      type: permissionsSchema,
      default: () => ({}),
    },

    revenueModel: {
      type: revenueModelSchema,
      required: true,
    },

    agreementNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },

    agreementDocument: {
      type: String,
      default: "",
    },

    termsAndConditions: {
      type: String,
      default: "",
    },

    assignedBy: {
      type: ObjectId,
      ref: "User",
      required: true,
    },

    acceptedBy: {
      type: ObjectId,
      ref: "User",
      default: null,
    },

    acceptedAt: {
      type: Date,
      default: null,
    },

    revokedBy: {
      type: ObjectId,
      ref: "User",
      default: null,
    },

    revokedAt: {
      type: Date,
      default: null,
    },

    terminationReason: {
      type: String,
      default: "",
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

agencyAssignmentSchema.pre("validate", function () {
  if (this.startDate && this.endDate && this.endDate <= this.startDate) {
    this.invalidate("endDate", "Agreement end date must be after start date");
  }

  if (this.status === "active" && (!this.acceptedAt || !this.acceptedBy)) {
    this.invalidate("acceptedAt", "Agency acceptance is required");
  }

  const model = this.revenueModel;

  if (!model) return;

  if (model.type === "revenue_share") {
    if (
      model.agencyPercentage <= 0 ||
      model.fixedMonthlyFee !== 0 ||
      model.monthlyRent !== 0
    ) {
      this.invalidate("revenueModel", "Invalid revenue sharing configuration");
    }
  }

  if (model.type === "fixed_fee") {
    if (
      model.fixedMonthlyFee <= 0 ||
      model.agencyPercentage !== 0 ||
      model.monthlyRent !== 0
    ) {
      this.invalidate("revenueModel", "Invalid fixed fee configuration");
    }
  }

  if (model.type === "lease") {
    if (
      model.monthlyRent <= 0 ||
      model.agencyPercentage !== 0 ||
      model.fixedMonthlyFee !== 0
    ) {
      this.invalidate("revenueModel", "Invalid lease configuration");
    }
  }

  if (model.type === "hybrid") {
    if (
      model.fixedMonthlyFee <= 0 ||
      model.agencyPercentage <= 0 ||
      model.monthlyRent !== 0
    ) {
      this.invalidate("revenueModel", "Invalid hybrid configuration");
    }
  }
});

// Only one active agency per complex
agencyAssignmentSchema.index(
  {
    complexId: 1,
  },
  {
    name: "unique_active_agency_per_complex",
    unique: true,
    partialFilterExpression: {
      status: "active",
    },
  },
);

agencyAssignmentSchema.index({
  agencyId: 1,
  status: 1,
  startDate: 1,
  endDate: 1,
});

agencyAssignmentSchema.index({
  ownerId: 1,
  status: 1,
});

module.exports = mongoose.model("AgencyAssignment", agencyAssignmentSchema);
