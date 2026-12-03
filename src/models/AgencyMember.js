const mongoose = require("mongoose");

const agencyMemberSchema = new mongoose.Schema(
  {
    agencyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Agency",
      required: true,
    },

    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    memberRole: {
      type: String,
      enum: ["owner", "manager", "operations", "accountant"],
      default: "operations",
      required: true,
    },

    // Additional restrictions for individual employees
    permissions: {
      type: [String],
      default: [],
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    isActive: {
      type: Boolean,
      default: true,
    },

    joinedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  },
);

agencyMemberSchema.index(
  {
    agencyId: 1,
    userId: 1,
  },
  {
    unique: true,
  },
);

agencyMemberSchema.index({
  userId: 1,
  isActive: 1,
});

module.exports = mongoose.model("AgencyMember", agencyMemberSchema);
