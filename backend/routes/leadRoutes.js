
const express = require("express");
const router = express.Router();

const {
  getCompanyLeads,
  assignLeads,
  unassignLeads,
  reassignLeads,
  getMyLeads,
  getMyLeadStats,
  updateMyLead,
  getLeadHistory,
} = require("../controllers/leadController");

const {
  getLeadActivityHistory,
  exportLeadActivityHistory,
} = require("../controllers/leadActivityController");

const {
  protect,
  authorize,
} = require("../middleware/authMiddleware");

// ==========================================
// SALES EXECUTIVE ROUTES
// ==========================================

router.get(
  "/my-leads",
  protect,
  authorize("sales"),
  getMyLeads
);

router.get(
  "/my-stats",
  protect,
  authorize("sales"),
  getMyLeadStats
);

router.patch(
  "/:id/update",
  protect,
  authorize("sales"),
  updateMyLead
);

// ==========================================
// SALES MANAGER - ACTIVITY HISTORY
// ==========================================

router.get(
  "/activity-history",
  protect,
  authorize("sales_manager"),
  getLeadActivityHistory
);

// ==========================================
// SALES MANAGER - EXCEL EXPORT
// ==========================================

router.get(
  "/export",
  protect,
  authorize("sales_manager"),
  exportLeadActivityHistory
);

// ==========================================
// SALES MANAGER - INDIVIDUAL LEAD HISTORY
// ==========================================

router.get(
  "/:id/history",
  protect,
  authorize("sales_manager"),
  getLeadHistory
);

// ==========================================
// SALES MANAGER - ALL LEADS
// ==========================================

router.get(
  "/",
  protect,
  authorize("sales_manager"),
  getCompanyLeads
);

// ==========================================
// SALES MANAGER - ASSIGN LEADS
// ==========================================

router.post(
  "/assign",
  protect,
  authorize("sales_manager"),
  assignLeads
);

// ==========================================
// SALES MANAGER - UNASSIGN LEADS
// ==========================================

router.patch(
  "/unassign",
  protect,
  authorize("sales_manager"),
  unassignLeads
);

// ==========================================
// SALES MANAGER - REASSIGN LEADS
// ==========================================

router.patch(
  "/reassign",
  protect,
  authorize("sales_manager"),
  reassignLeads
);

module.exports = router;
