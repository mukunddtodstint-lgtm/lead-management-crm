
const mongoose = require("mongoose");

const leadAssignmentHistorySchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
      index: true,
    },
    leadId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Lead",
      required: true,
      index: true,
    },
    action: {
      type: String,
      enum: ["assigned", "unassigned", "reassigned"],
      required: true,
    },
    fromUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    toUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    performedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    eventAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  { timestamps: true }
);

leadAssignmentHistorySchema.index({ companyId: 1, eventAt: -1 });
leadAssignmentHistorySchema.index({
  companyId: 1,
  leadId: 1,
  eventAt: -1,
});
leadAssignmentHistorySchema.index({
  companyId: 1,
  toUser: 1,
  eventAt: -1,
});

module.exports = mongoose.model(
  "LeadAssignmentHistory",
  leadAssignmentHistorySchema
);
