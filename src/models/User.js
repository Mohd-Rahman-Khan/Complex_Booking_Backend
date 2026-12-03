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

    role: {
      type: String,
      enum: [
        "customer",
        "complex_admin",
        "agency_admin",
        "sport_admin",
        "coach",
        "super_admin",
      ],
      default: "customer",
      required: true,
    },

    // Existing owner reference for coach/subadmin
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },

    // Actual user who created this account
    createdByUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    complexId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Complex",
      default: null,
    },

    password: {
      type: String,
      select: false,
    },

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

userSchema.index({
  createdBy: 1,
  role: 1,
  isActive: 1,
});

module.exports = mongoose.model("User", userSchema);
