const mongoose = require("mongoose");

const activitySchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: [
        "qualified",
        "not_qualified",
        "not_connected",
        "converted",
      ],
      required: true,
    },
    remarks: {
      type: String,
      required: true,
      trim: true,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    nextFollowUpDate: {
      type: Date,
      default: null,
    },
    updatedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const leadSchema = new mongoose.Schema(
  {
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
      index: true,
    },

    googleSheetId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "GoogleSheet",
      required: true,
      index: true,
    },

    sourceRowId: {
      type: String,
      required: true,
    },

    importBatchId: {
      type: String,
      default: null,
      index: true,
    },

    importedAt: {
      type: Date,
      default: null,
    },

    // Dynamic fields from Google Sheets / Excel
    leadData: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },

    normalizedPhone: {
      type: String,
      default: null,
    },

    normalizedEmail: {
      type: String,
      default: null,
    },

    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    assignedAt: {
      type: Date,
      default: null,
    },

    firstWorkedAt: {
      type: Date,
      default: null,
      index: true,
    },

    status: {
      type: String,
      enum: [
        "new",
        "qualified",
        "not_qualified",
        "not_connected",
        "converted",
      ],
      default: "new",
    },

    convertedAt: {
      type: Date,
      default: null,
    },

    remarks: {
      type: String,
      default: "",
      trim: true,
    },

    nextFollowUpDate: {
      type: Date,
      default: null,
    },

    activityHistory: {
      type: [activitySchema],
      default: [],
    },

    lastSyncedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

// One source row per sheet per company
leadSchema.index(
  {
    companyId: 1,
    googleSheetId: 1,
    sourceRowId: 1,
  },
  { unique: true }
);

leadSchema.index({ companyId: 1, normalizedPhone: 1 });
leadSchema.index({ companyId: 1, normalizedEmail: 1 });

leadSchema.index({
  companyId: 1,
  assignedTo: 1,
  assignedAt: -1,
});

leadSchema.index({
  companyId: 1,
  assignedTo: 1,
  convertedAt: 1,
});

module.exports = mongoose.model("Lead", leadSchema);