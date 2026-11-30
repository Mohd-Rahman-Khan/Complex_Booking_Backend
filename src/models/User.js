const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      trim: true,
      required: true,
    },

    phone: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },

    email: {
      type: String,
      trim: true,
      lowercase: true,
      sparse: true,
      unique: true,
    },

    profileImage: {
      type: String,
      default: "",
    },

    // ======================================
    // USER ROLES
    // ======================================

    role: {
      type: String,
      enum: ["customer", "complex_admin", "sport_admin", "coach"],
      default: "customer",
      required: true,
    },

    // Admin who created Subadmin or Coach

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },

    complexId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Complex",
      default: null,
    },

    // ======================================
    // OPTIONAL PASSWORD LOGIN
    // ======================================

    password: {
      type: String,
      select: false,
    },

    // ======================================
    // OTP AUTHENTICATION
    // ======================================

    otpHash: {
      type: String,
      select: false,
    },

    otpExpiresAt: {
      type: Date,
      select: false,
    },

    otpAttempts: {
      type: Number,
      default: 0,
      min: 0,
      select: false,
    },

    otpBlockedUntil: {
      type: Date,
      default: null,
      select: false,
    },

    // ======================================
    // ACCOUNT STATUS
    // ======================================

    isPhoneVerified: {
      type: Boolean,
      default: false,
    },

    isActive: {
      type: Boolean,
      default: true,
    },

    lastLoginAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

// ==========================================
// INDEXES
// ==========================================

// Fetch admin's coaches and subadmins

userSchema.index({
  createdBy: 1,
  role: 1,
  isActive: 1,
});

module.exports = mongoose.model("User", userSchema);
