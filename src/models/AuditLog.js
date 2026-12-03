const mongoose = require("mongoose");

const ObjectId = mongoose.Schema.Types.ObjectId;

const auditLogSchema = new mongoose.Schema(
  {
    actorId: {
      type: ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    actorRole: {
      type: String,
      required: true,
    },

    agencyId: {
      type: ObjectId,
      ref: "Agency",
      default: null,
    },

    assignmentId: {
      type: ObjectId,
      ref: "AgencyAssignment",
      default: null,
    },

    complexId: {
      type: ObjectId,
      ref: "Complex",
      default: null,
      index: true,
    },

    ownerId: {
      type: ObjectId,
      ref: "User",
      default: null,
    },

    action: {
      type: String,
      required: true,
      index: true,
    },

    resourceType: {
      type: String,
      required: true,
    },

    resourceId: {
      type: String,
      default: "",
    },

    description: {
      type: String,
      default: "",
    },

    previousData: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },

    updatedData: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },

    status: {
      type: String,
      enum: ["success", "failed"],
      default: "success",
    },
  },
  {
    timestamps: true,
  },
);

auditLogSchema.index({
  complexId: 1,
  createdAt: -1,
});

auditLogSchema.index({
  agencyId: 1,
  createdAt: -1,
});

module.exports = mongoose.model("AuditLog", auditLogSchema);
