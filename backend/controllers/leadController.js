const Lead = require("../models/Lead");
const User = require("../models/user");
const Company = require("../models/company");
const LeadAssignmentHistory = require("../models/LeadAssignmentHistory");
const mongoose = require("mongoose");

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
// HELPERS
// ==========================================

const escapeRegex = (value) =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const validateLeadIds = (leadIds) =>
  Array.isArray(leadIds) &&
  leadIds.length > 0 &&
  leadIds.every((id) => mongoose.Types.ObjectId.isValid(id));

// Build independent date filters from YYYY-MM-DD query parameters.
// The To Date is inclusive (implemented as the next day's exclusive boundary).
const buildDateFilter = (from, to) => {
  const range = {};

  const parseDate = (value, isEnd = false) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return null;

    const [year, month, day] = String(value).split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));

    // Reject impossible calendar dates such as 2026-02-31.
    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) return null;

    if (isEnd) date.setUTCDate(date.getUTCDate() + 1);
    return date;
  };

  if (from) {
    const start = parseDate(from);
    if (!start) return { error: "Invalid From Date. Use YYYY-MM-DD." };
    range.$gte = start;
  }

  if (to) {
    const end = parseDate(to, true);
    if (!end) return { error: "Invalid To Date. Use YYYY-MM-DD." };
    range.$lt = end;
  }

  if (range.$gte && range.$lt && range.$gte >= range.$lt) {
    return { error: "From Date cannot be after To Date." };
  }

  return Object.keys(range).length ? range : null;
};

const getCompanyFieldSettings = async (companyId) => {
  const company = await Company.findById(companyId)
    .select("leadFieldSettings")
    .lean();

  return {
    ...defaultLeadFieldSettings,
    ...(company?.leadFieldSettings || {}),
  };
};

const filterLeadFields = (lead, settings) => {
  if (!lead) return lead;

  const filteredLead =
    typeof lead.toObject === "function"
      ? lead.toObject()
      : { ...lead };

  const leadData = { ...(filteredLead.leadData || {}) };

  Object.keys(defaultLeadFieldSettings).forEach((field) => {
    if (settings[field] === false) delete leadData[field];
  });

  filteredLead.leadData = leadData;
  return filteredLead;
};

const findActiveExecutive = async (employeeId, companyId) => {
  return User.findOne({
    employeeId: employeeId.trim().toUpperCase(),
    companyId,
    role: "sales",
    status: "active",
  });
};

// ==========================================
// HELPER: SAVE ASSIGNMENT AUDIT
// ==========================================

const saveAssignmentHistory = async ({
  companyId,
  leadId,
  action,
  fromUser = null,
  toUser = null,
  performedBy,
  eventAt,
}) => {
  return LeadAssignmentHistory.create({
    companyId,
    leadId,
    action,
    fromUser,
    toUser,
    performedBy,
    eventAt: eventAt || new Date(),
  });
};

// ==========================================
// 1. GET COMPANY LEADS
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

    // Sales Manager can view leads from every import batch.
    const conditions = [
      { companyId: req.user.companyId },
    ];

    const assignedDateFilter = buildDateFilter(
      req.query.assignedDateFrom,
      req.query.assignedDateTo
    );

    const importDateFilter = buildDateFilter(
      req.query.importDateFrom,
      req.query.importDateTo
    );

    if (assignedDateFilter?.error || importDateFilter?.error) {
      return res.status(400).json({
        success: false,
        message: assignedDateFilter?.error || importDateFilter?.error,
      });
    }

    if (assignedDateFilter) {
      conditions.push({ assignedAt: assignedDateFilter });
    }

    if (importDateFilter) {
      conditions.push({ importedAt: importDateFilter });
    }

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
// 2. ASSIGN LEADS
// ==========================================

const assignLeads = async (req, res) => {
  try {
    const { leadIds, employeeId } = req.body;

    const companyId = req.user.companyId;
    const managerId = req.user.userId;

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

    const executive = await findActiveExecutive(employeeId, companyId);

    if (!executive) {
      return res.status(404).json({
        success: false,
        message: "Active Sales Executive not found in your company.",
      });
    }

    // Allow assigning unassigned leads from any import batch.
    const eligibleLeads = await Lead.find({
      _id: { $in: leadIds },
      companyId,
      assignedTo: null,
    }).select("_id");

    let assignedCount = 0;
    const errors = [];

    for (const lead of eligibleLeads) {
      const now = new Date();

      const updatedLead = await Lead.findOneAndUpdate(
        {
          _id: lead._id,
          companyId,
          assignedTo: null,
        },
        {
          $set: {
            assignedTo: executive._id,
            assignedAt: now,
          },
        },
        { new: true }
      );

      if (!updatedLead) continue;

      try {
        await saveAssignmentHistory({
          companyId,
          leadId: lead._id,
          action: "assigned",
          fromUser: null,
          toUser: executive._id,
          performedBy: managerId,
          eventAt: now,
        });

        assignedCount++;
      } catch (historyError) {
        console.error("Assignment audit save failed:", historyError);
        errors.push(String(lead._id));
      }
    }

    return res.status(200).json({
      success: true,
      message: `${assignedCount} leads assigned successfully.`,
      assignedCount,
      skippedCount: leadIds.length - assignedCount,
      auditFailedLeadIds: errors,
    });
  } catch (error) {
    console.error("Assign Leads Error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to assign leads.",
      error: error.message,
    });
  }
};

// ==========================================
// 3. UNASSIGN LEADS
// ==========================================

const unassignLeads = async (req, res) => {
  try {
    const { leadIds } = req.body;

    const companyId = req.user.companyId;
    const managerId = req.user.userId;

    if (!validateLeadIds(leadIds)) {
      return res.status(400).json({
        success: false,
        message: "Please select valid leads to unassign.",
      });
    }

    // Allow unassigning leads from any import batch.
    const assignedLeads = await Lead.find({
      _id: { $in: leadIds },
      companyId,
      assignedTo: { $ne: null },
    }).select("_id assignedTo");

    let unassignedCount = 0;
    const errors = [];

    for (const lead of assignedLeads) {
      const oldExecutiveId = lead.assignedTo;
      const now = new Date();

      const updatedLead = await Lead.findOneAndUpdate(
        {
          _id: lead._id,
          companyId,
          assignedTo: oldExecutiveId,
        },
        {
          $set: {
            assignedTo: null,
            assignedAt: null,
          },
        },
        { new: true }
      );

      if (!updatedLead) continue;

      try {
        await saveAssignmentHistory({
          companyId,
          leadId: lead._id,
          action: "unassigned",
          fromUser: oldExecutiveId,
          toUser: null,
          performedBy: managerId,
          eventAt: now,
        });

        unassignedCount++;
      } catch (historyError) {
        console.error("Unassignment audit save failed:", historyError);
        errors.push(String(lead._id));
      }
    }

    return res.status(200).json({
      success: true,
      message: `${unassignedCount} leads unassigned successfully.`,
      unassignedCount,
      skippedCount: leadIds.length - unassignedCount,
      auditFailedLeadIds: errors,
    });
  } catch (error) {
    console.error("Unassign Leads Error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to unassign leads.",
      error: error.message,
    });
  }
};

// ==========================================
// 4. REASSIGN LEADS
// ==========================================

const reassignLeads = async (req, res) => {
  try {
    const { leadIds, employeeId } = req.body;

    const companyId = req.user.companyId;
    const managerId = req.user.userId;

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

    const executive = await findActiveExecutive(employeeId, companyId);

    if (!executive) {
      return res.status(404).json({
        success: false,
        message: "Active Sales Executive not found in your company.",
      });
    }

    // Allow reassigning leads from any import batch.
    const assignedLeads = await Lead.find({
      _id: { $in: leadIds },
      companyId,
      assignedTo: { $ne: null },
    }).select("_id assignedTo");

    let reassignedCount = 0;
    const errors = [];

    for (const lead of assignedLeads) {
      const oldExecutiveId = lead.assignedTo;

      if (String(oldExecutiveId) === String(executive._id)) {
        continue;
      }

      const now = new Date();

      const updatedLead = await Lead.findOneAndUpdate(
        {
          _id: lead._id,
          companyId,
          assignedTo: oldExecutiveId,
        },
        {
          $set: {
            assignedTo: executive._id,
            assignedAt: now,
          },
        },
        { new: true }
      );

      if (!updatedLead) continue;

      try {
        await saveAssignmentHistory({
          companyId,
          leadId: lead._id,
          action: "reassigned",
          fromUser: oldExecutiveId,
          toUser: executive._id,
          performedBy: managerId,
          eventAt: now,
        });

        reassignedCount++;
      } catch (historyError) {
        console.error("Reassignment audit save failed:", historyError);
        errors.push(String(lead._id));
      }
    }

    return res.status(200).json({
      success: true,
      message: `${reassignedCount} leads reassigned successfully.`,
      reassignedCount,
      skippedCount: leadIds.length - reassignedCount,
      auditFailedLeadIds: errors,
    });
  } catch (error) {
    console.error("Reassign Leads Error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to reassign leads.",
      error: error.message,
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

    const settings = await getCompanyFieldSettings(req.user.companyId);

    const filter = {
      companyId: req.user.companyId,
      // Executives see only leads currently assigned to their own account.
      assignedTo: req.user.userId,
    };

    const assignedDateFilter = buildDateFilter(
      req.query.assignedDateFrom,
      req.query.assignedDateTo
    );

    const importDateFilter = buildDateFilter(
      req.query.importDateFrom,
      req.query.importDateTo
    );

    if (assignedDateFilter?.error || importDateFilter?.error) {
      return res.status(400).json({
        success: false,
        message: assignedDateFilter?.error || importDateFilter?.error,
      });
    }

    if (assignedDateFilter) {
      filter.assignedAt = assignedDateFilter;
    }

    if (importDateFilter) {
      filter.importedAt = importDateFilter;
    }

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

    const remainingLeads = Math.max(0, totalAssigned - usedLeads);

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

    if (rawStatus !== "converted" && rawFollowUpDate) {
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

    if (!lead.firstWorkedAt) {
      lead.firstWorkedAt = now;
    }

    lead.status = rawStatus;
    lead.remarks = remarks;
    lead.nextFollowUpDate = followUpDate;

    if (rawStatus === "converted") {
      if (!lead.convertedAt) {
        lead.convertedAt = now;
      }
    } else {
      lead.convertedAt = null;
    }

    if (!Array.isArray(lead.activityHistory)) {
      lead.activityHistory = [];
    }

    lead.activityHistory.push({
      status: rawStatus,
      remarks,
      updatedBy: req.user.userId,
      nextFollowUpDate: followUpDate,
      updatedAt: now,
    });

    await lead.save();

    const settings = await getCompanyFieldSettings(req.user.companyId);
    const updatedLead = filterLeadFields(lead, settings);

    return res.status(200).json({
      success: true,
      message:
        rawStatus === "converted"
          ? "Lead marked as converted successfully."
          : rawStatus === "qualified"
          ? "Lead marked as qualified successfully."
          : rawStatus === "not_qualified"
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
// 8. SALES MANAGER: GET LEAD HISTORY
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

    const assignmentHistory = await LeadAssignmentHistory.find({
      companyId: req.user.companyId,
      leadId: lead._id,
    })
      .populate("fromUser", "name employeeId")
      .populate("toUser", "name employeeId")
      .populate("performedBy", "name employeeId")
      .sort({ eventAt: -1 })
      .lean();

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
        assignmentHistory,
      },
    });
  } catch (error) {
    console.error("Get Lead History Error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch lead history.",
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