const mongoose = require("mongoose");

const ObjectId = mongoose.Schema.Types.ObjectId;

// ==========================================
// COACH DETAILS SNAPSHOT
// ==========================================

const coachDetailsSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      default: "",
    },

    specialization: {
      type: String,
      default: "",
    },

    hourlyFee: {
      type: Number,
      default: 0,
      min: 0,
    },

    amount: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  { _id: false },
);

// ==========================================
// PRICE BREAKDOWN
// ==========================================

const priceBreakdownSchema = new mongoose.Schema(
  {
    label: {
      type: String,
      default: "",
    },

    startMinutes: {
      type: Number,
      required: true,
    },

    endMinutes: {
      type: Number,
      required: true,
    },

    startTime: {
      type: String,
      required: true,
    },

    endTime: {
      type: String,
      required: true,
    },

    durationMinutes: {
      type: Number,
      required: true,
      min: 1,
    },

    hourlyRate: {
      type: Number,
      required: true,
      min: 0,
    },

    amount: {
      type: Number,
      required: true,
      min: 0,
    },

    isPeak: {
      type: Boolean,
      default: false,
    },

    isWeekend: {
      type: Boolean,
      default: false,
    },
  },
  { _id: false },
);

// ==========================================
// APPLIED DISCOUNT SNAPSHOT
// ==========================================

const appliedDiscountSlabSchema = new mongoose.Schema(
  {
    minDurationMinutes: {
      type: Number,
      required: true,
      min: 135,
      max: 1440,
    },

    discountPercentage: {
      type: Number,
      required: true,
      min: 0,
      max: 20,
    },
  },
  { _id: false },
);

// ==========================================
// BOOKING PRICE
// ==========================================

const bookingPriceSchema = new mongoose.Schema(
  {
    baseAmount: {
      type: Number,
      required: true,
      min: 0,
    },

    groundAmount: {
      type: Number,
      min: 0,
    },

    coachAmount: {
      type: Number,
      default: 0,
      min: 0,
    },

    discountPercentage: {
      type: Number,
      default: 0,
      min: 0,
      max: 20,
    },

    discountAmount: {
      type: Number,
      default: 0,
      min: 0,
    },

    appliedDiscountSlab: {
      type: appliedDiscountSlabSchema,
      default: null,
    },

    taxableAmount: {
      type: Number,
      min: 0,
    },

    gstPercentage: {
      type: Number,
      default: 18,
      min: 0,
    },

    gstAmount: {
      type: Number,
      default: 0,
      min: 0,
    },

    coachGstAmount: {
      type: Number,
      default: 0,
      min: 0,
    },

    totalAmount: {
      type: Number,
      required: true,
      min: 0,
    },

    durationMinutes: {
      type: Number,
      min: 15,
    },

    isWeekend: {
      type: Boolean,
      default: false,
    },

    breakdown: {
      type: [priceBreakdownSchema],
      default: [],
    },
  },
  { _id: false },
);

// ==========================================
// AGENCY AGREEMENT SNAPSHOT
// ==========================================

const agencyDetailsSchema = new mongoose.Schema(
  {
    agencyId: {
      type: ObjectId,
      ref: "Agency",
      required: true,
    },

    assignmentId: {
      type: ObjectId,
      ref: "AgencyAssignment",
      required: true,
    },

    ownerId: {
      type: ObjectId,
      ref: "User",
      required: true,
    },

    agencyName: {
      type: String,
      required: true,
    },

    agreementNumber: {
      type: String,
      required: true,
    },

    revenueModel: {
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

    // Discounted ground price excluding GST
    eligibleGroundAmount: {
      type: Number,
      required: true,
      min: 0,
    },

    // Booking-level agency allocation
    agencyAmount: {
      type: Number,
      default: 0,
      min: 0,
    },

    // Booking-level owner allocation
    ownerAmount: {
      type: Number,
      default: 0,
      min: 0,
    },

    settlementCycle: {
      type: String,
      enum: ["weekly", "monthly"],
      default: "monthly",
    },

    calculatedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false },
);

// ==========================================
// MAIN BOOKING SCHEMA
// ==========================================

const bookingSchema = new mongoose.Schema(
  {
    bookingNumber: {
      type: String,
      unique: true,
      required: true,
    },

    userId: {
      type: ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    complexId: {
      type: ObjectId,
      ref: "Complex",
      required: true,
      index: true,
    },

    sportId: {
      type: ObjectId,
      required: true,
      index: true,
    },

    bookingDate: {
      type: String,
      required: true,
      index: true,

      match: [/^\d{4}-\d{2}-\d{2}$/, "Booking date must be YYYY-MM-DD"],
    },

    startTime: {
      type: String,
      required: true,
    },

    endTime: {
      type: String,
      required: true,
    },

    durationMinutes: {
      type: Number,
      required: true,
      min: 15,
      max: 1440,

      validate: {
        validator: (value) => Number.isInteger(value) && value % 15 === 0,

        message: "Duration must be in 15-minute increments",
      },
    },

    // ======================================
    // OPTIONAL COACH
    // ======================================

    coachId: {
      type: ObjectId,
      ref: "Coach",
      default: null,
      index: true,
    },

    coachDetails: {
      type: coachDetailsSchema,
      default: null,
    },

    price: {
      type: bookingPriceSchema,
      required: true,
    },

    // ======================================
    // AGENCY MANAGEMENT SNAPSHOT
    // ======================================

    managementType: {
      type: String,
      enum: ["self", "agency"],
      default: "self",
    },

    agencyDetails: {
      type: agencyDetailsSchema,
      default: null,
    },

    agencySettlementStatus: {
      type: String,
      enum: ["not_applicable", "pending", "processing", "settled", "reversed"],
      default: "not_applicable",
    },

    // ======================================
    // COUPON
    // ======================================

    couponId: {
      type: ObjectId,
      ref: "Coupon",
      default: null,
    },

    // ======================================
    // PAYMENT
    // ======================================

    paymentStatus: {
      type: String,
      enum: ["pending", "paid", "failed", "refunded"],
      default: "pending",
    },

    paymentMethod: {
      type: String,
      default: "",
    },

    transactionId: {
      type: String,
      default: "",
    },

    // ======================================
    // BOOKING STATUS
    // ======================================

    status: {
      type: String,
      enum: ["confirmed", "cancelled"],
      default: "confirmed",
      index: true,
    },

    cancelledAt: {
      type: Date,
      default: null,
    },

    cancellationReason: {
      type: String,
      default: "",
    },
  },
  {
    timestamps: true,
  },
);

// ==========================================
// VALIDATION
// ==========================================

bookingSchema.pre("validate", function () {
  if (this.coachId && !this.coachDetails) {
    this.invalidate(
      "coachDetails",
      "Coach details are required for coach booking",
    );
  }

  if (!this.coachId) {
    this.coachDetails = null;

    if (
      this.price &&
      (this.price.coachAmount > 0 || this.price.coachGstAmount > 0)
    ) {
      this.invalidate(
        "price.coachAmount",
        "Coach charges require a selected coach",
      );
    }
  }

  if (this.managementType === "agency") {
    if (!this.agencyDetails) {
      this.invalidate("agencyDetails", "Agency agreement snapshot is required");
    } else {
      const details = this.agencyDetails;

      const allocatedAmount = details.agencyAmount + details.ownerAmount;

      if (Math.abs(allocatedAmount - details.eligibleGroundAmount) > 0.01) {
        this.invalidate("agencyDetails", "Invalid agency revenue allocation");
      }

      if (this.price) {
        const groundTaxableAmount =
          this.price.taxableAmount ??
          this.price.baseAmount - this.price.discountAmount;

        if (
          Math.abs(groundTaxableAmount - details.eligibleGroundAmount) > 0.01
        ) {
          this.invalidate(
            "agencyDetails.eligibleGroundAmount",
            "Agency revenue must match discounted ground amount",
          );
        }
      }
    }
  }

  if (this.managementType === "self") {
    if (this.agencyDetails) {
      this.invalidate(
        "agencyDetails",
        "Self-managed booking cannot have agency details",
      );
    }

    this.agencySettlementStatus = "not_applicable";
  }
});

// ==========================================
// EXISTING INDEXES
// ==========================================

bookingSchema.index({
  complexId: 1,
  sportId: 1,
  bookingDate: 1,
  status: 1,
});

bookingSchema.index({
  coachId: 1,
  bookingDate: 1,
  status: 1,
});

bookingSchema.index({
  userId: 1,
  bookingDate: -1,
  startTime: -1,
});

bookingSchema.index({
  complexId: 1,
  bookingDate: -1,
  startTime: -1,
});

// ==========================================
// AGENCY INDEXES
// ==========================================

bookingSchema.index({
  "agencyDetails.agencyId": 1,
  bookingDate: -1,
  paymentStatus: 1,
});

bookingSchema.index({
  "agencyDetails.assignmentId": 1,
  agencySettlementStatus: 1,
});

module.exports = mongoose.model("Booking", bookingSchema);
