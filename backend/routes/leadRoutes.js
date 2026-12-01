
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
  getMyActivityHistory,
  exportMyActivityHistory,
} = require("../controllers/myActivityController");

const {
  protect,
  authorize,
} = require("../middleware/authMiddleware");

// ==========================================
// SALES EXECUTIVE ROUTES
// ==========================================

router.get("/my-leads", protect, authorize("sales"), getMyLeads);

router.get("/my-stats", protect, authorize("sales"), getMyLeadStats);

router.patch("/:id/update", protect, authorize("sales"), updateMyLead);

// Executive Activity History
router.get(
  "/my-activity-history",
  protect,
  authorize("sales"),
  getMyActivityHistory
);

// Executive Activity History Excel Export
router.get(
  "/my-activity-history/export",
  protect,
  authorize("sales"),
  exportMyActivityHistory
);

// ==========================================
// SALES MANAGER ROUTES
// ==========================================

// Manager Activity History
router.get(
  "/activity-history",
  protect,
  authorize("sales_manager"),
  getLeadActivityHistory
);

// Manager Excel Export
router.get(
  "/export",
  protect,
  authorize("sales_manager"),
  exportLeadActivityHistory
);

// Individual Lead History
router.get(
  "/:id/history",
  protect,
  authorize("sales_manager"),
  getLeadHistory
);

// All Company Leads
router.get("/", protect, authorize("sales_manager"), getCompanyLeads);

// Assign Leads
router.post("/assign", protect, authorize("sales_manager"), assignLeads);

// Unassign Leads
router.patch("/unassign", protect, authorize("sales_manager"), unassignLeads);

// Reassign Leads
router.patch("/reassign", protect, authorize("sales_manager"), reassignLeads);

module.exports = router;
