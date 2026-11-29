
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
  protect,
  authorize,
} = require("../middleware/authMiddleware");

// Sales Executive routes
router.get("/my-leads", protect, authorize("sales"), getMyLeads);
router.get("/my-stats", protect, authorize("sales"), getMyLeadStats);
router.patch("/:id/update", protect, authorize("sales"), updateMyLead);

// Sales Manager routes
router.get("/:id/history", protect, authorize("sales_manager"), getLeadHistory);
router.get("/", protect, authorize("sales_manager"), getCompanyLeads);

router.post("/assign", protect, authorize("sales_manager"), assignLeads);
router.patch("/unassign", protect, authorize("sales_manager"), unassignLeads);
router.patch("/reassign", protect, authorize("sales_manager"), reassignLeads);

module.exports = router;
