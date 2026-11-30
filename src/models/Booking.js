const mongoose = require("mongoose");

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
  {
    _id: false,
  },
);

// ==========================================
// PRICE BREAKDOWN SCHEMA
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
  {
    _id: false,
  },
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
  {
    _id: false,
  },
);

// ==========================================
// BOOKING PRICE SCHEMA
// ==========================================

// ==========================================
// BOOKING PRICE SCHEMA
// ==========================================

const bookingPriceSchema = new mongoose.Schema(
  {
    // Ground base amount before discount and GST

    baseAmount: {
      type: Number,
      required: true,
      min: 0,
    },

    // Ground final amount including GST

    groundAmount: {
      type: Number,
      min: 0,
    },

    // Coach fee excluding GST

    coachAmount: {
      type: Number,
      default: 0,
      min: 0,
    },

    // ======================================
    // DURATION DISCOUNT
    // ======================================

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

    // Ground taxable amount after discount

    taxableAmount: {
      type: Number,
      min: 0,
    },

    // GST percentage

    gstPercentage: {
      type: Number,
      default: 18,
      min: 0,
    },

    // Combined ground and coach GST

    gstAmount: {
      type: Number,
      default: 0,
      min: 0,
    },

    // Coach GST

    coachGstAmount: {
      type: Number,
      default: 0,
      min: 0,
    },

    // Final payable amount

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
  {
    _id: false,
  },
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

    // ======================================
    // CUSTOMER DETAILS
    // ======================================

    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    // ======================================
    // COMPLEX AND SPORT
    // ======================================

    complexId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Complex",
      required: true,
      index: true,
    },

    // Embedded Complex.sports._id

    sportId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true,
    },

    // ======================================
    // BOOKING DATE AND TIME
    // ======================================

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
    // OPTIONAL COACH BOOKING
    // ======================================

    coachId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Coach",
      default: null,
      index: true,
    },

    // Store coach details at booking time
    // Future coach price changes will not
    // affect existing bookings.

    coachDetails: {
      type: coachDetailsSchema,
      default: null,
    },

    // ======================================
    // BOOKING PRICE
    // ======================================

    price: {
      type: bookingPriceSchema,
      required: true,
    },

    // ======================================
    // COUPON
    // ======================================

    couponId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Coupon",
      default: null,
    },

    // ======================================
    // PAYMENT DETAILS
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

      // Fixed: pending was not in enum

      default: "confirmed",

      index: true,
    },

    // ======================================
    // CANCELLATION
    // ======================================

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
// BOOKING VALIDATION
// ==========================================

bookingSchema.pre("validate", function () {
  // Coach details required when coach selected

  if (this.coachId && !this.coachDetails) {
    this.invalidate(
      "coachDetails",
      "Coach details are required for coach booking",
    );
  }

  // Without coach booking

  if (!this.coachId) {
    this.coachDetails = null;

    if (this.price) {
      if (this.price.coachAmount > 0 || this.price.coachGstAmount > 0) {
        this.invalidate(
          "price.coachAmount",
          "Coach charges require a selected coach",
        );
      }
    }
  }
});

// ==========================================
// INDEXES
// ==========================================

// Ground booking availability

bookingSchema.index({
  complexId: 1,
  sportId: 1,
  bookingDate: 1,
  status: 1,
});

// Coach booking availability
// Across all complexes and sports

bookingSchema.index({
  coachId: 1,
  bookingDate: 1,
  status: 1,
});

// Customer booking history

bookingSchema.index({
  userId: 1,
  bookingDate: -1,
  startTime: -1,
});

// Admin and subadmin booking list

bookingSchema.index({
  complexId: 1,
  bookingDate: -1,
  startTime: -1,
});

module.exports = mongoose.model("Booking", bookingSchema);
