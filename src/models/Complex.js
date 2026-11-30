const mongoose = require("mongoose");

// ==========================================
// UNAVAILABLE DATE RANGE SCHEMA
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
  {
    _id: true,
  },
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
  {
    _id: true,
  },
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
  {
    _id: false,
  },
);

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

    // ======================================
    // SPORT SUBADMIN
    // ======================================

    primarySubAdminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    // ======================================
    // ASSIGNED COACHES
    // ======================================

    coachIds: {
      type: [
        {
          type: mongoose.Schema.Types.ObjectId,
          ref: "Coach",
        },
      ],
      default: [],
    },

    // ======================================
    // BOOKING CONFIGURATION
    // ======================================

    bookingWindowDays: {
      type: Number,
      default: 30,
      min: 1,
    },

    slots: {
      type: [slotSchema],
      default: [],
    },

    // ======================================
    // DYNAMIC PRICING
    // ======================================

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

    // ======================================
    // OPERATING HOURS
    // ======================================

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

    // ======================================
    // COMPLEX OWNER
    // ======================================

    adminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    // ======================================
    // EMBEDDED SPORTS
    // ======================================

    sports: {
      type: [sportSchema],
      default: [],
    },

    // ======================================
    // UNAVAILABLE DATES
    // ======================================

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

// ==========================================
// INDEXES
// ==========================================

// Fetch admin's complexes

complexSchema.index({
  adminId: 1,
  isActive: 1,
});

// Fetch assigned subadmin sports

complexSchema.index({
  "sports.primarySubAdminId": 1,
});

// Fetch assigned coach sports

complexSchema.index({
  "sports.coachIds": 1,
});

module.exports = mongoose.model("Complex", complexSchema);
