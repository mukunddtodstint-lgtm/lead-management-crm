
const Lead = require("../models/Lead");
const ExcelJS = require("exceljs");
const mongoose = require("mongoose");

const getDateRange = (from, to) => {
  if (!from || !to) {
    throw new Error("From date and To date are required");
  }

  const start = /^\d{4}-\d{2}-\d{2}$/.test(from)
    ? new Date(`${from}T00:00:00.000`)
    : new Date(from);

  const end = /^\d{4}-\d{2}-\d{2}$/.test(to)
    ? new Date(`${to}T23:59:59.999`)
    : new Date(to);

  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    throw new Error("Invalid date range");
  }

  if (start > end) {
    throw new Error("From date cannot be after To date");
  }

  return { start, end };
};

const getMyActivityEvents = async (req) => {
  const companyId = req.user.companyId;
  const userId = req.user.userId;

  if (
    !mongoose.Types.ObjectId.isValid(companyId) ||
    !mongoose.Types.ObjectId.isValid(userId)
  ) {
    throw new Error("Invalid user or company");
  }

  const { start, end } = getDateRange(
    req.query.from,
    req.query.to
  );

  const leads = await Lead.find({
    companyId,
    activityHistory: {
      $elemMatch: {
        updatedBy: userId,
        updatedAt: { $gte: start, $lte: end },
      },
    },
  })
    .select("leadData activityHistory")
    .lean();

  const events = [];

  for (const lead of leads) {
    const activities = lead.activityHistory || {};

    for (const activity of activities) {
      const activityDate = new Date(activity.updatedAt);

      if (
        String(activity.updatedBy) !== String(userId) ||
        activityDate < start ||
        activityDate > end
      ) {
        continue;
      }

      events.push({
        date: activityDate,
        leadName: lead.leadData?.full_name || lead.leadData?.name || "",
        phone: lead.leadData?.phone_number || lead.leadData?.phone || "",
        email: lead.leadData?.email || "",
        city: lead.leadData?.city || "",
        status: activity.status || "",
        remarks: activity.remarks || "",
        nextFollowUpDate: activity.nextFollowUpDate || null,
      });
    }
  }

  events.sort((a, b) => b.date - a.date);
  return events;
};

// GET /api/leads/my-activity-history
const getMyActivityHistory = async (req, res) => {
  try {
    const events = await getMyActivityEvents(req);

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const total = events.length;
    const startIndex = (page - 1) * limit;

    return res.status(200).json({
      success: true,
      total,
      page,
      totalPages: Math.ceil(total / limit),
      events: events.slice(startIndex, startIndex + limit),
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: error.message || "Unable to fetch your activity history",
    });
  }
};

// GET /api/leads/my-activity-history/export
const exportMyActivityHistory = async (req, res) => {
  try {
    const events = await getMyActivityEvents(req);

    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("My Activity History");

    worksheet.columns = [
      { header: "Date & Time", key: "date", width: 24 },
      { header: "Lead Name", key: "leadName", width: 25 },
      { header: "Phone", key: "phone", width: 18 },
      { header: "Email", key: "email", width: 30 },
      { header: "City", key: "city", width: 18 },
      { header: "Updated Status", key: "status", width: 20 },
      { header: "Remarks", key: "remarks", width: 40 },
      { header: "Next Follow-up", key: "nextFollowUpDate", width: 22 },
    ];

    for (const event of events) {
      worksheet.addRow({
        ...event,
        date: event.date,
        nextFollowUpDate: event.nextFollowUpDate
          ? new Date(event.nextFollowUpDate)
          : "",
      });
    }

    worksheet.getRow(1).font = { bold: true };
    worksheet.getRow(1).alignment = { vertical: "middle" };
    worksheet.views = [{ state: "frozen", ySplit: 1 }];
    worksheet.autoFilter = {
      from: "A1",
      to: "H1",
    };

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="my-activity-history.xlsx"'
    );

    await workbook.xlsx.write(res);
    res.end();
  } catch (error) {
    if (!res.headersSent) {
      return res.status(400).json({
        success: false,
        message: error.message || "Unable to export your activity history",
      });
    }
  }
};

module.exports = {
  getMyActivityHistory,
  exportMyActivityHistory,
};
