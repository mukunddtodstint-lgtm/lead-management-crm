
const Lead = require("../models/Lead");
const User = require("../models/user");
const Company = require("../models/company");
const GoogleSheet = require("../models/GoogleSheet");
const mongoose = require("mongoose");
const LeadAssignmentHistory = require("../models/LeadAssignmentHistory");

// ==========================================
// DEFAULT LEAD FIELD SETTINGS
// ==========================================

const defaultLeadFieldSettings = {
  created_time: true,
  "what_are_you_looking_for?": true,
  "what_is_your_preferred_investment_budget?": true,
  full_name: true,
  phone_number: true,
  email: true,
  city: true,
};

// ==========================================
// HELPER: ESCAPE SEARCH REGEX
// ==========================================

const escapeRegex = (value) =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// ==========================================
// HELPER: VALIDATE LEAD IDS
// ==========================================

const validateLeadIds = (leadIds) => {
  return (
    Array.isArray(leadIds) &&
    leadIds.length > 0 &&
    leadIds.every((id) => mongoose.Types.ObjectId.isValid(id))
  );
};

// ==========================================
// HELPER: GET LATEST IMPORT BATCH
// ==========================================

const getLatestBatchFilter = async (companyId) => {
  const sheets = await GoogleSheet.find({
    companyId,
    status: "active",
    latestImportBatchId: { $ne: null },
  })
    .select("_id latestImportBatchId")
    .lean();

  if (!sheets.length) {
    return { _id: null };
  }

  return {
    $or: sheets.map((sheet) => ({
      googleSheetId: sheet._id,
      importBatchId: sheet.latestImportBatchId,
    })),
  };
};

// ==========================================
// HELPER: GET COMPANY FIELD SETTINGS
// ==========================================

const getCompanyFieldSettings = async (companyId) => {
  const company = await Company.findById(companyId)
    .select("leadFieldSettings")
    .lean();

  return {
    ...defaultLeadFieldSettings,
    ...(company?.leadFieldSettings || {}),
  };
};

// ==========================================
// HELPER: HIDE DISABLED LEAD FIELDS
// ==========================================

const filterLeadFields = (lead, settings) => {
  if (!lead) return lead;

  const filteredLead =
    typeof lead.toObject === "function"
      ? lead.toObject()
      : { ...lead };

  const leadData = { ...(filteredLead.leadData || {}) };

  Object.keys(defaultLeadFieldSettings).forEach((field) => {
    if (settings[field] === false) {
      delete leadData[field];
    }
  });

  filteredLead.leadData = leadData;

  return filteredLead;
};

// ==========================================
// HELPER: FIND ACTIVE SALES EXECUTIVE
// ==========================================

const findActiveExecutive = async (employeeId, companyId) => {
  return User.findOne({
    employeeId: employeeId.trim().toUpperCase(),
    companyId,
    role: "sales",
    status: "active",
  });
};

// ==========================================
// 1. SALES MANAGER: GET COMPANY LEADS
// ==========================================

const getCompanyLeads = async (req, res) => {
  try {
    const {
      search = "",
      status = "",
      page = 1,
      limit = 20,
    } = req.query;

    const pageNumber = Math.max(1, Number(page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(limit) || 20));

    const latestBatchFilter = await getLatestBatchFilter(
      req.user.companyId
    );

    const conditions = [
      { companyId: req.user.companyId },
      latestBatchFilter,
    ];

    if (status) {
      const allowedStatuses = [
        "new",
        "qualified",
        "not_qualified",
        "not_connected",
        "converted",
      ];

      if (!allowedStatuses.includes(status)) {
        return res.status(400).json({
          success: false,
          message: "Invalid lead status filter.",
        });
      }

      conditions.push({ status });
    }

    if (String(search).trim()) {
      const searchRegex = new RegExp(
        escapeRegex(search.trim()),
        "i"
      );

      conditions.push({
        $or: [
          { "leadData.full_name": searchRegex },
          { "leadData.phone_number": searchRegex },
          { "leadData.email": searchRegex },
          { "leadData.city": searchRegex },
        ],
      });
    }

    const filter = { $and: conditions };

    const totalLeads = await Lead.countDocuments(filter);

    const leads = await Lead.find(filter)
      .select("-__v")
      .populate("assignedTo", "name employeeId")
      .sort({ importedAt: -1, createdAt: -1 })
      .skip((pageNumber - 1) * pageSize)
      .limit(pageSize)
      .lean();

    return res.status(200).json({
      success: true,
      totalLeads,
      currentPage: pageNumber,
      totalPages: Math.ceil(totalLeads / pageSize),
      leads,
    });
  } catch (error) {
    console.error("Get Company Leads Error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch leads.",
    });
  }
};

// ==========================================
// 2. SALES MANAGER: ASSIGN UNASSIGNED LEADS
// ==========================================

const assignLeads = async (req, res) => {
  try {
    const { leadIds, employeeId } = req.body;

    if (
      !validateLeadIds(leadIds) ||
      typeof employeeId !== "string" ||
      !employeeId.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Please select leads and a Sales Executive.",
      });
    }

    const executive = await findActiveExecutive(
      employeeId,
      req.user.companyId
    );

    if (!executive) {
      return res.status(404).json({
        success: false,
        message: "Active Sales Executive not found in your company.",
      });
    }

    const latestBatchFilter = await getLatestBatchFilter(
      req.user.companyId
    );

    const result = await Lead.updateMany(
      {
        $and: [
          {
            _id: { $in: leadIds },
            companyId: req.user.companyId,
            assignedTo: null,
          },
          latestBatchFilter,
        ],
      },
      {
        $set: {
          assignedTo: executive._id,
          assignedAt: new Date(),
        },
      }
    );

    return res.status(200).json({
      success: true,
      message: `${result.modifiedCount} leads assigned successfully.`,
      assignedCount: result.modifiedCount,
      skippedCount: leadIds.length - result.modifiedCount,
    });
  } catch (error) {
    console.error("Assign Leads Error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to assign leads.",
    });
  }
};

// ==========================================
// 3. SALES MANAGER: UNASSIGN LEADS
// ==========================================

const unassignLeads = async (req, res) => {
  try {
    const { leadIds } = req.body;

    if (!validateLeadIds(leadIds)) {
      return res.status(400).json({
        success: false,
        message: "Please select valid leads to unassign.",
      });
    }

    const latestBatchFilter = await getLatestBatchFilter(
      req.user.companyId
    );

    const result = await Lead.updateMany(
      {
        $and: [
          {
            _id: { $in: leadIds },
            companyId: req.user.companyId,
            assignedTo: { $ne: null },
          },
          latestBatchFilter,
        ],
      },
      {
        $set: {
          assignedTo: null,
          assignedAt: null,
        },
      }
    );

    return res.status(200).json({
      success: true,
      message: `${result.modifiedCount} leads unassigned successfully.`,
      unassignedCount: result.modifiedCount,
      skippedCount: leadIds.length - result.modifiedCount,
    });
  } catch (error) {
    console.error("Unassign Leads Error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to unassign leads.",
    });
  }
};

// ==========================================
// 4. SALES MANAGER: REASSIGN LEADS
// ==========================================

const reassignLeads = async (req, res) => {
  try {
    const { leadIds, employeeId } = req.body;

    if (
      !validateLeadIds(leadIds) ||
      typeof employeeId !== "string" ||
      !employeeId.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Please select leads and a Sales Executive.",
      });
    }

    const executive = await findActiveExecutive(
      employeeId,
      req.user.companyId
    );

    if (!executive) {
      return res.status(404).json({
        success: false,
        message: "Active Sales Executive not found in your company.",
      });
    }

    const latestBatchFilter = await getLatestBatchFilter(
      req.user.companyId
    );

    const result = await Lead.updateMany(
      {
        $and: [
          {
            _id: { $in: leadIds },
            companyId: req.user.companyId,
            assignedTo: { $ne: null },
          },
          latestBatchFilter,
        ],
      },
      {
        $set: {
          assignedTo: executive._id,
          assignedAt: new Date(),
        },
      }
    );

    return res.status(200).json({
      success: true,
      message: `${result.modifiedCount} leads reassigned successfully.`,
      reassignedCount: result.modifiedCount,
      skippedCount: leadIds.length - result.modifiedCount,
    });
  } catch (error) {
    console.error("Reassign Leads Error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to reassign leads.",
    });
  }
};

// ==========================================
// 5. SALES EXECUTIVE: GET MY LEADS
// ==========================================

const getMyLeads = async (req, res) => {
  try {
    const {
      search = "",
      status = "",
      page = 1,
      limit = 20,
    } = req.query;

    const pageNumber = Math.max(1, Number(page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(limit) || 20));

    const settings = await getCompanyFieldSettings(
      req.user.companyId
    );

    const filter = {
      companyId: req.user.companyId,
      assignedTo: req.user.userId,
    };

    if (status) {
      const allowedStatuses = [
        "new",
        "qualified",
        "not_qualified",
        "not_connected",
        "converted",
      ];

      if (!allowedStatuses.includes(status)) {
        return res.status(400).json({
          success: false,
          message: "Invalid lead status filter.",
        });
      }

      filter.status = status;
    }

    if (String(search).trim()) {
      const searchRegex = new RegExp(
        escapeRegex(search.trim()),
        "i"
      );

      const searchableFields = [
        "full_name",
        "phone_number",
        "email",
        "city",
      ].filter((field) => settings[field] !== false);

      if (searchableFields.length) {
        filter.$or = searchableFields.map((field) => ({
          [`leadData.${field}`]: searchRegex,
        }));
      } else {
        filter._id = null;
      }
    }

    const totalLeads = await Lead.countDocuments(filter);

    const leads = await Lead.find(filter)
      .select("-__v")
      .sort({ assignedAt: -1, createdAt: -1 })
      .skip((pageNumber - 1) * pageSize)
      .limit(pageSize)
      .lean();

    const filteredLeads = leads.map((lead) =>
      filterLeadFields(lead, settings)
    );

    return res.status(200).json({
      success: true,
      totalLeads,
      currentPage: pageNumber,
      totalPages: Math.ceil(totalLeads / pageSize),
      leads: filteredLeads,
    });
  } catch (error) {
    console.error("Get My Leads Error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch your assigned leads.",
    });
  }
};

// ==========================================
// 6. SALES EXECUTIVE: GET LEAD STATISTICS
// ==========================================

const getMyLeadStats = async (req, res) => {
  try {
    const baseFilter = {
      companyId: req.user.companyId,
      assignedTo: req.user.userId,
    };

    const [totalAssigned, usedLeads] = await Promise.all([
      Lead.countDocuments(baseFilter),

      Lead.countDocuments({
        ...baseFilter,
        $or: [
          { firstWorkedAt: { $ne: null } },
          { "activityHistory.0": { $exists: true } },
        ],
      }),
    ]);

    const remainingLeads = Math.max(
      0,
      totalAssigned - usedLeads
    );

    return res.status(200).json({
      success: true,
      stats: {
        totalAssigned,
        usedLeads,
        remainingLeads,
      },
    });
  } catch (error) {
    console.error("Get My Lead Stats Error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch lead statistics.",
    });
  }
};

// ==========================================
// 7. SALES EXECUTIVE: UPDATE ASSIGNED LEAD
// ==========================================

const updateMyLead = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid lead ID.",
      });
    }

    const rawStatus = String(req.body?.status || "")
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, "_");

    const allowedStatuses = [
      "qualified",
      "not_qualified",
      "not_connected",
      "converted",
    ];

    if (!allowedStatuses.includes(rawStatus)) {
      return res.status(400).json({
        success: false,
        message: "Please select a valid lead status.",
        receivedStatus: req.body?.status,
        normalizedStatus: rawStatus,
        allowedStatuses,
      });
    }

    const status = rawStatus;

    const remarks = String(
      req.body?.remarks ??
      req.body?.remark ??
      req.body?.notes ??
      ""
    ).trim();

    if (!remarks) {
      return res.status(400).json({
        success: false,
        message: "Remarks are mandatory for every lead update.",
      });
    }

    const rawFollowUpDate =
      req.body?.nextFollowUpDate ??
      req.body?.nextFollowupDate ??
      req.body?.followUpDate ??
      null;

    let followUpDate = null;

    if (status !== "converted" && rawFollowUpDate) {
      followUpDate = new Date(rawFollowUpDate);

      if (Number.isNaN(followUpDate.getTime())) {
        return res.status(400).json({
          success: false,
          message: "Invalid next follow-up date.",
        });
      }
    }

    const lead = await Lead.findOne({
      _id: id,
      companyId: req.user.companyId,
      assignedTo: req.user.userId,
    });

    if (!lead) {
      return res.status(404).json({
        success: false,
        message: "Lead not found or not assigned to you.",
      });
    }

    const now = new Date();

    // Set only once: first successful work on this lead
    if (!lead.firstWorkedAt) {
      lead.firstWorkedAt = now;
    }

    // Update current lead details
    lead.status = status;
    lead.remarks = remarks;
    lead.nextFollowUpDate = followUpDate;

    if (status === "converted") {
      if (!lead.convertedAt) {
        lead.convertedAt = now;
      }
    } else {
      lead.convertedAt = null;
    }

    if (!Array.isArray(lead.activityHistory)) {
      lead.activityHistory = [];
    }

    // Save every update in activity history
    lead.activityHistory.push({
      status,
      remarks,
      updatedBy: req.user.userId,
      nextFollowUpDate: followUpDate,
      updatedAt: now,
    });

    await lead.save();

    const settings = await getCompanyFieldSettings(
      req.user.companyId
    );

    const updatedLead = filterLeadFields(lead, settings);

    return res.status(200).json({
      success: true,
      message:
        status === "converted"
          ? "Lead marked as converted successfully."
          : status === "qualified"
          ? "Lead marked as qualified successfully."
          : status === "not_qualified"
          ? "Lead marked as not qualified successfully."
          : "Lead marked as not connected successfully.",
      lead: updatedLead,
    });
  } catch (error) {
    console.error("Update My Lead Error:", error);

    if (error.name === "ValidationError") {
      return res.status(400).json({
        success: false,
        message: "Lead validation failed.",
        error: error.message,
      });
    }

    return res.status(500).json({
      success: false,
      message: "Unable to update lead.",
      error: error.message,
    });
  }
};

// ==========================================
// 8. SALES MANAGER: GET LEAD ACTIVITY HISTORY
// ==========================================

const getLeadHistory = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid lead ID.",
      });
    }

    const lead = await Lead.findOne({
      _id: id,
      companyId: req.user.companyId,
    })
      .populate("assignedTo", "name employeeId")
      .populate("activityHistory.updatedBy", "name employeeId")
      .lean();

    if (!lead) {
      return res.status(404).json({
        success: false,
        message: "Lead not found.",
      });
    }

    return res.status(200).json({
      success: true,
      lead: {
        _id: lead._id,
        leadData: lead.leadData,
        assignedTo: lead.assignedTo,
        status: lead.status,
        remarks: lead.remarks,
        nextFollowUpDate: lead.nextFollowUpDate,
        convertedAt: lead.convertedAt,
        firstWorkedAt: lead.firstWorkedAt,
        activityHistory: lead.activityHistory || [],
      },
    });
  } catch (error) {
    console.error("Get Lead History Error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch lead activity history.",
    });
  }
};

// ==========================================
// EXPORT CONTROLLERS
// ==========================================

module.exports = {
  getCompanyLeads,
  assignLeads,
  unassignLeads,
  reassignLeads,
  getMyLeads,
  getMyLeadStats,
  updateMyLead,
  getLeadHistory,
};
