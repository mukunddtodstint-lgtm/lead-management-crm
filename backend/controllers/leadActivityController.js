
const mongoose = require("mongoose");
const ExcelJS = require("exceljs");

const Lead = require("../models/Lead");
const LeadAssignmentHistory = require("../models/LeadAssignmentHistory");

const getDateRange = (query) => {
  const { from, to } = query;

  if (!from || !to) {
    throw new Error("From date and To date are required.");
  }

  const start = new Date(`${from}T00:00:00.000`);
  const end = new Date(`${to}T23:59:59.999`);

  if (
    Number.isNaN(start.getTime()) ||
    Number.isNaN(end.getTime())
  ) {
    throw new Error("Invalid date range.");
  }

  if (start > end) {
    throw new Error("From date cannot be after To date.");
  }

  return { start, end };
};

const getCompanyId = (req) => {
  const companyId = req.user?.companyId;

  if (!companyId || !mongoose.Types.ObjectId.isValid(companyId)) {
    throw new Error("Valid company information was not found.");
  }

  return new mongoose.Types.ObjectId(companyId);
};

const getExecutiveId = (value) => {
  if (!value || value === "all") return null;

  if (!mongoose.Types.ObjectId.isValid(value)) {
    throw new Error("Invalid executive selected.");
  }

  return new mongoose.Types.ObjectId(value);
};

const getHistoryEvents = async (req) => {
  const { start, end } = getDateRange(req.query);
  const companyId = getCompanyId(req);

  const executiveId = getExecutiveId(req.query.executiveId);
  const type = req.query.type || "all";
  const status = req.query.status || "all";

  if (!["all", "activity", "assignment"].includes(type)) {
    throw new Error("Invalid history type.");
  }

  const events = [];

  // ======================================
  // ACTIVITY HISTORY
  // ======================================

  if (type === "all" || type === "activity") {
    const leads = await Lead.find({
      companyId,
      "activityHistory.updatedAt": {
        $gte: start,
        $lte: end,
      },
    })
      .select("leadData activityHistory")
      .populate("activityHistory.updatedBy", "name employeeId")
      .lean();

    for (const lead of leads) {
      for (const activity of lead.activityHistory || []) {
        const eventAt = new Date(activity.updatedAt);

        if (eventAt < start || eventAt > end) continue;

        if (status !== "all" && activity.status !== status) {
          continue;
        }

        const actor = activity.updatedBy;

        if (
          executiveId &&
          String(actor?._id || actor) !== String(executiveId)
        ) {
          continue;
        }

        events.push({
          type: "activity",
          eventAt,
          leadId: lead._id,
          leadData: lead.leadData || {},
          action: activity.status,
          status: activity.status,
          remarks: activity.remarks || "",
          nextFollowUpDate: activity.nextFollowUpDate || null,
          actor: actor || null,
          fromUser: null,
          toUser: null,
          performedBy: actor || null,
        });
      }
    }
  }

  // ======================================
  // ASSIGNMENT HISTORY
  // ======================================

  if (type === "all" || type === "assignment") {
    const assignmentRecords = await LeadAssignmentHistory.find({
      companyId,
      eventAt: {
        $gte: start,
        $lte: end,
      },
    })
      .populate("leadId", "leadData")
      .populate("fromUser", "name employeeId")
      .populate("toUser", "name employeeId")
      .populate("performedBy", "name employeeId")
      .lean();

    for (const record of assignmentRecords) {
      if (!record.leadId) continue;

      if (
        executiveId &&
        ![
          record.fromUser?._id,
          record.toUser?._id,
        ].some((id) => String(id) === String(executiveId))
      ) {
        continue;
      }

      events.push({
        type: "assignment",
        eventAt: record.eventAt,
        leadId: record.leadId._id,
        leadData: record.leadId.leadData || {},
        action: record.action,
        status: "",
        remarks: "",
        nextFollowUpDate: null,
        actor: record.performedBy || null,
        fromUser: record.fromUser || null,
        toUser: record.toUser || null,
        performedBy: record.performedBy || null,
      });
    }
  }

  events.sort(
    (a, b) => new Date(b.eventAt) - new Date(a.eventAt)
  );

  return events;
};

// ==========================================
// GET ACTIVITY HISTORY
// ==========================================

const getLeadActivityHistory = async (req, res) => {
  try {
    const events = await getHistoryEvents(req);

    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(
      Math.max(parseInt(req.query.limit, 10) || 25, 1),
      100
    );

    const total = events.length;
    const startIndex = (page - 1) * limit;

    return res.status(200).json({
      success: true,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      events: events.slice(startIndex, startIndex + limit),
    });
  } catch (error) {
    console.error("Get Lead Activity History Error:", error);

    return res.status(400).json({
      success: false,
      message: error.message || "Unable to fetch lead activity history.",
    });
  }
};

// ==========================================
// EXPORT ACTIVITY HISTORY TO EXCEL
// ==========================================

const exportLeadActivityHistory = async (req, res) => {
  try {
    const events = await getHistoryEvents(req);

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Lead Activity History");

    sheet.columns = [
      { header: "Event Date", key: "eventAt", width: 23 },
      { header: "Event Type", key: "type", width: 16 },
      { header: "Action / Status", key: "action", width: 20 },
      { header: "Lead Name", key: "name", width: 25 },
      { header: "Phone", key: "phone", width: 18 },
      { header: "Email", key: "email", width: 30 },
      { header: "City", key: "city", width: 18 },
      { header: "Executive From", key: "fromUser", width: 24 },
      { header: "Executive To", key: "toUser", width: 24 },
      { header: "Performed By", key: "performedBy", width: 24 },
      { header: "Remarks", key: "remarks", width: 40 },
      { header: "Next Follow-up", key: "followUp", width: 20 },
    ];

    for (const event of events) {
      const data = event.leadData || {};

      sheet.addRow({
        eventAt: event.eventAt
          ? new Date(event.eventAt).toLocaleString("en-IN")
          : "",
        type: event.type,
        action: event.action,
        name: data.full_name || data.name || "",
        phone: data.phone_number || data.phone || "",
        email: data.email || "",
        city: data.city || "",
        fromUser: event.fromUser?.name || "",
        toUser: event.toUser?.name || "",
        performedBy: event.performedBy?.name || "",
        remarks: event.remarks || "",
        followUp: event.nextFollowUpDate
          ? new Date(event.nextFollowUpDate).toLocaleDateString("en-IN")
          : "",
      });
    }

    sheet.getRow(1).font = { bold: true };
    sheet.views = [{ state: "frozen", ySplit: 1 }];
    sheet.autoFilter = {
      from: "A1",
      to: "L1",
    };

    const filename = `lead-activity-${Date.now()}.xlsx`;

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );

    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${filename}"`
    );

    await workbook.xlsx.write(res);
    res.end();
  } catch (error) {
    console.error("Export Lead Activity Error:", error);

    if (!res.headersSent) {
      return res.status(400).json({
        success: false,
        message: error.message || "Unable to export lead activity.",
      });
    }
  }
};

module.exports = {
  getLeadActivityHistory,
  exportLeadActivityHistory,
};
