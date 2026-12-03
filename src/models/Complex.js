const mongoose = require("mongoose");

const {
  getDefaultDurationDiscount,
  validateDurationDiscount,
} = require("../utils/durationDiscountUtils");

const ObjectId = mongoose.Schema.Types.ObjectId;

// ==========================================
// UNAVAILABLE DATE RANGE
// ==========================================

const unavailableRangeSchema = new mongoose.Schema(
  {
    fromDate: {
      type: String,
      required: true,
    },

    toDate: {
      type: String,
      required: true,
    },

    reason: {
      type: String,
      default: "",
    },
  },
  { _id: true },
);

// ==========================================
// SLOT SCHEMA
// ==========================================

const slotSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      default: "",
    },

    startTime: {
      type: String,
      required: true,
    },

    endTime: {
      type: String,
      required: true,
    },

    duration: {
      type: Number,
      required: true,
      min: 1,
    },

    price: {
      type: Number,
      default: 0,
      min: 0,
    },

    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { _id: true },
);

// ==========================================
// PEAK HOUR SCHEMA
// ==========================================

const peakHourSchema = new mongoose.Schema(
  {
    startTime: {
      type: String,
      required: true,
    },

    endTime: {
      type: String,
      required: true,
    },

    price: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  { _id: false },
);

// ==========================================
// DURATION DISCOUNT SLABS
// ==========================================

const durationDiscountSlabSchema = new mongoose.Schema(
  {
    minDurationMinutes: {
      type: Number,
      required: true,
      min: 135,
      max: 1440,

      validate: {
        validator: (value) => Number.isInteger(value) && value % 15 === 0,

        message: "Discount duration must be in 15-minute increments",
      },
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

const durationDiscountSchema = new mongoose.Schema(
  {
    enabled: {
      type: Boolean,
      default: false,
    },

    maxDiscountPercentage: {
      type: Number,
      default: 20,
      min: 0,
      max: 20,
    },

    slabs: {
      type: [durationDiscountSlabSchema],
      default: () => getDefaultDurationDiscount().slabs,
    },
  },
  { _id: false },
);

durationDiscountSchema.pre("validate", function () {
  try {
    validateDurationDiscount(this.toObject());
  } catch (error) {
    this.invalidate("slabs", error.message);
  }
});

// ==========================================
// SPORT SCHEMA
// ==========================================

const sportSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },

    icon: {
      type: String,
      default: "",
    },

    description: {
      type: String,
      default: "",
    },

    primarySubAdminId: {
      type: ObjectId,
      ref: "User",
      default: null,
    },

    coachIds: {
      type: [
        {
          type: ObjectId,
          ref: "Coach",
        },
      ],
      default: [],
    },

    bookingWindowDays: {
      type: Number,
      default: 30,
      min: 1,
    },

    slots: {
      type: [slotSchema],
      default: [],
    },

    pricing: {
      weekdayPrice: {
        type: Number,
        default: 0,
        min: 0,
      },

      weekdayPeakPrice: {
        type: Number,
        default: 0,
        min: 0,
      },

      weekendPrice: {
        type: Number,
        default: 0,
        min: 0,
      },

      weekendPeakPrice: {
        type: Number,
        default: 0,
        min: 0,
      },

      weekendDays: {
        type: [Number],
        default: [0, 6],

        validate: {
          validator: (days) =>
            days.every((day) => Number.isInteger(day) && day >= 0 && day <= 6),

          message: "Invalid weekend days",
        },
      },

      peakHours: {
        type: [peakHourSchema],
        default: [],
      },

      durationDiscount: {
        type: durationDiscountSchema,
        default: () => getDefaultDurationDiscount(),
      },
    },

    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  },
);

// ==========================================
// COMPLEX SCHEMA
// ==========================================

const complexSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },

    ownerName: {
      type: String,
      required: true,
      trim: true,
    },

    phone: {
      type: String,
      required: true,
      trim: true,
    },

    email: {
      type: String,
      trim: true,
      lowercase: true,
    },

    address: {
      type: String,
      required: true,
    },

    city: {
      type: String,
      required: true,
    },

    description: {
      type: String,
      default: "",
    },

    openingTime: {
      type: String,
      default: "06:00",
    },

    closingTime: {
      type: String,
      default: "23:00",
    },

    image: {
      type: String,
      default: "",
    },

    // ORIGINAL COMPLEX OWNER
    adminId: {
      type: ObjectId,
      ref: "User",
      required: true,
    },

    // ======================================
    // AGENCY MANAGEMENT
    // ======================================

    managementType: {
      type: String,
      enum: ["self", "agency"],
      default: "self",
    },

    activeAgencyAssignmentId: {
      type: ObjectId,
      ref: "AgencyAssignment",
      default: null,
    },

    // ======================================
    // EXISTING SPORTS
    // ======================================

    sports: {
      type: [sportSchema],
      default: [],
    },

    unavailableRanges: {
      type: [unavailableRangeSchema],
      default: [],
    },

    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  },
);

complexSchema.pre("validate", function () {
  if (this.managementType === "agency" && !this.activeAgencyAssignmentId) {
    this.invalidate(
      "activeAgencyAssignmentId",
      "Agency assignment is required",
    );
  }

  if (this.managementType === "self" && this.activeAgencyAssignmentId) {
    this.invalidate(
      "activeAgencyAssignmentId",
      "Self-managed complex cannot have an active agency assignment",
    );
  }
});

complexSchema.index({
  adminId: 1,
  isActive: 1,
});

complexSchema.index({
  "sports.primarySubAdminId": 1,
});

complexSchema.index({
  "sports.coachIds": 1,
});

complexSchema.index({
  activeAgencyAssignmentId: 1,
});

module.exports = mongoose.model("Complex", complexSchema);
