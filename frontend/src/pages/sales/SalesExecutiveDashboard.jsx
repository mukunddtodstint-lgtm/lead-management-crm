
import { useEffect, useMemo, useState, useCallback } from "react";
import api from "../../services/api";
import FollowUps from "../company-admin/FollowUps";
import MyActivityHistory from "./MyActivityHistory";

import "./SalesExecutiveDashboard.css";

import {
  LogOut,
  Users,
  CheckCircle,
  PhoneOff,
  CalendarDays,
  ClipboardList,
  RefreshCw,
  Filter,
} from "lucide-react";

// ==========================================
// LEAD FIELD DEFINITIONS
// ==========================================

const leadFieldDefinitions = [
  { key: "created_time", label: "Created Time" },
  { key: "full_name", label: "Name" },
  { key: "phone_number", label: "Phone" },
  { key: "email", label: "Email" },
  { key: "city", label: "City" },
  {
    key: "what_are_you_looking_for?",
    label: "Looking For",
  },
  {
    key: "what_is_your_preferred_investment_budget?",
    label: "Investment Budget",
  },
];

// ==========================================
// STATUS LABELS
// ==========================================

const getStatusLabel = (status) => {
  const labels = {
    new: "New",
    qualified: "Qualified",
    not_qualified: "Not Qualified",
    not_connected: "Not Connected",
    converted: "Converted",
  };

  return labels[status] || status || "New";
};

// ==========================================
// DATE HELPERS
// ==========================================

const formatDate = (date, includeTime = false) => {
  if (!date) return "-";

  const parsedDate = new Date(date);

  if (Number.isNaN(parsedDate.getTime())) {
    return "-";
  }

  return parsedDate.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    ...(includeTime
      ? {
          hour: "2-digit",
          minute: "2-digit",
        }
      : {}),
  });
};

const getDateKey = (date) => {
  if (!date) return "unknown";

  const parsedDate = new Date(date);

  if (Number.isNaN(parsedDate.getTime())) {
    return "unknown";
  }

  const year = parsedDate.getFullYear();
  const month = String(parsedDate.getMonth() + 1).padStart(2, "0");
  const day = String(parsedDate.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
};

const getDateGroupLabel = (date) => {
  if (!date) return "Date not available";

  const parsedDate = new Date(date);

  if (Number.isNaN(parsedDate.getTime())) {
    return "Date not available";
  }

  const today = new Date();
  const yesterday = new Date();

  yesterday.setDate(today.getDate() - 1);

  if (getDateKey(parsedDate) === getDateKey(today)) {
    return "Today";
  }

  if (getDateKey(parsedDate) === getDateKey(yesterday)) {
    return "Yesterday";
  }

  return parsedDate.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
};

// ==========================================
// SALES EXECUTIVE DASHBOARD
// ==========================================

function SalesExecutiveDashboard({ onLogout, user }) {
  const [leads, setLeads] = useState([]);
  const [settings, setSettings] = useState({});

  const [leadStats, setLeadStats] = useState({
    totalAssigned: 0,
    usedLeads: 0,
    remainingLeads: 0,
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [selectedLead, setSelectedLead] = useState(null);

  const [status, setStatus] = useState("qualified");
  const [remarks, setRemarks] = useState("");
  const [nextFollowUpDate, setNextFollowUpDate] = useState("");

  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const [activeView, setActiveView] = useState("leads");

  // ==========================================
  // DATE FILTER STATES
  // ==========================================

  const [assignmentDateFrom, setAssignmentDateFrom] = useState("");
  const [assignmentDateTo, setAssignmentDateTo] = useState("");

  const [importDateFrom, setImportDateFrom] = useState("");
  const [importDateTo, setImportDateTo] = useState("");

  const [appliedFilters, setAppliedFilters] = useState({
    assignmentDateFrom: "",
    assignmentDateTo: "",
    importDateFrom: "",
    importDateTo: "",
  });

  const [groupBy, setGroupBy] = useState("importedAt");

  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const limit = 50;

  // ==========================================
  // EXECUTIVE NAME
  // ==========================================

  const executiveName =
    user?.name ||
    user?.fullName ||
    user?.username ||
    "Sales Executive";

  // ==========================================
  // FETCH LEADS, SETTINGS AND STATISTICS
  // ==========================================

  const fetchMyLeads = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const params = {
        page,
        limit,
        ...appliedFilters,
      };

      const [
        leadsResponse,
        settingsResponse,
        statsResponse,
      ] = await Promise.all([
        api.get("/leads/my-leads", { params }),
        api.get("/companies/lead-field-settings"),
        api.get("/leads/my-stats"),
      ]);

      const fetchedLeads =
        leadsResponse.data?.leads || [];

      const stats =
        statsResponse.data?.stats || {};

      const totalAssigned =
        stats.totalAssigned ??
        leadsResponse.data?.totalLeads ??
        fetchedLeads.length;

      const usedLeads =
        stats.usedLeads ?? 0;

      setLeads(fetchedLeads);

      setTotalPages(
        leadsResponse.data?.totalPages || 1
      );

      setLeadStats({
        totalAssigned,
        usedLeads,
        remainingLeads:
          stats.remainingLeads ??
          Math.max(0, totalAssigned - usedLeads),
      });

      setSettings(
        settingsResponse.data?.settings || {}
      );
    } catch (err) {
      console.error(
        "FETCH LEADS ERROR:",
        err.response?.data || err.message
      );

      setError(
        err.response?.data?.message ||
          "Unable to load your leads and settings."
      );
    } finally {
      setLoading(false);
    }
  }, [page, appliedFilters]);

  // ==========================================
  // INITIAL LOAD AND FILTER/PAGE REFRESH
  // ==========================================

  useEffect(() => {
    fetchMyLeads();
  }, [fetchMyLeads]);

  // ==========================================
  // VISIBLE LEAD FIELDS
  // ==========================================

  const visibleFields = leadFieldDefinitions.filter(
    (field) => settings[field.key] !== false
  );

  // ==========================================
  // APPLY DATE FILTERS
  // ==========================================

  const handleApplyFilters = (e) => {
    e.preventDefault();

    if (
      assignmentDateFrom &&
      assignmentDateTo &&
      assignmentDateFrom > assignmentDateTo
    ) {
      setError(
        "Assignment Date: From Date cannot be later than To Date."
      );
      return;
    }

    if (
      importDateFrom &&
      importDateTo &&
      importDateFrom > importDateTo
    ) {
      setError(
        "Import Date: From Date cannot be later than To Date."
      );
      return;
    }

    setError("");
    setSelectedLead(null);
    setMessage("");

    setPage(1);

    setAppliedFilters({
      assignmentDateFrom,
      assignmentDateTo,
      importDateFrom,
      importDateTo,
    });
  };

  // ==========================================
  // RESET FILTERS
  // ==========================================

  const handleResetFilters = () => {
    setAssignmentDateFrom("");
    setAssignmentDateTo("");
    setImportDateFrom("");
    setImportDateTo("");

    setAppliedFilters({
      assignmentDateFrom: "",
      assignmentDateTo: "",
      importDateFrom: "",
      importDateTo: "",
    });

    setSelectedLead(null);
    setMessage("");
    setError("");
    setPage(1);
  };

  // ==========================================
  // GROUP LEADS BY IMPORT / ASSIGNMENT DATE
  // ==========================================

  const groupedLeads = useMemo(() => {
    const groups = {};

    leads.forEach((lead) => {
      const dateValue =
        groupBy === "assignedAt"
          ? lead.assignedAt
          : lead.importedAt;

      const key = getDateKey(dateValue);

      if (!groups[key]) {
        groups[key] = {
          key,
          label: getDateGroupLabel(dateValue),
          date: dateValue,
          leads: [],
        };
      }

      groups[key].leads.push(lead);
    });

    return Object.values(groups).sort((a, b) => {
      if (a.key === "unknown") return 1;
      if (b.key === "unknown") return -1;

      return b.key.localeCompare(a.key);
    });
  }, [leads, groupBy]);

  // ==========================================
  // OPEN UPDATE FORM
  // ==========================================

  const openUpdateForm = (lead) => {
    setSelectedLead(lead);

    setStatus(
      [
        "qualified",
        "not_qualified",
        "not_connected",
        "converted",
      ].includes(lead.status)
        ? lead.status
        : "qualified"
    );

    setRemarks("");
    setNextFollowUpDate("");
    setMessage("");
    setError("");

    window.scrollTo({
      top: document.body.scrollHeight,
      behavior: "smooth",
    });
  };

  // ==========================================
  // UPDATE LEAD
  // ==========================================

  const handleUpdate = async (e) => {
    e.preventDefault();

    if (!selectedLead?._id) {
      setMessage("Please select a valid lead.");
      return;
    }

    if (!remarks.trim()) {
      setMessage("Remarks are mandatory.");
      return;
    }

    const normalizedStatus = String(status || "")
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, "_");

    const allowedStatuses = [
      "qualified",
      "not_qualified",
      "not_connected",
      "converted",
    ];

    if (!allowedStatuses.includes(normalizedStatus)) {
      setMessage("Please select a valid lead status.");
      return;
    }

    const payload = {
      status: normalizedStatus,
      remarks: remarks.trim(),
      nextFollowUpDate:
        normalizedStatus === "converted"
          ? null
          : nextFollowUpDate || null,
    };

    try {
      setSaving(true);
      setMessage("");
      setError("");

      const response = await api.patch(
        `/leads/${selectedLead._id}/update`,
        payload
      );

      if (!response.data?.success) {
        throw new Error(
          response.data?.message ||
            "Lead update failed."
        );
      }

      setSelectedLead(null);
      setRemarks("");
      setNextFollowUpDate("");

      await fetchMyLeads();

      setMessage(
        response.data?.message ||
          "Lead updated successfully!"
      );
    } catch (err) {
      console.error(
        "LEAD UPDATE ERROR:",
        err.response?.data || err.message
      );

      setMessage(
        err.response?.data?.message ||
          err.message ||
          "Unable to update lead. Please try again."
      );
    } finally {
      setSaving(false);
    }
  };

  // ==========================================
  // DASHBOARD STATISTICS
  // ==========================================

  const qualifiedCount = leads.filter(
    (lead) => lead.status === "qualified"
  ).length;

  const notConnectedCount = leads.filter(
    (lead) => lead.status === "not_connected"
  ).length;

  const convertedCount = leads.filter(
    (lead) =>
      String(lead.status || "").trim().toLowerCase() === "converted"
  ).length;

  // ==========================================
  // LOADING SCREEN
  // ==========================================

  if (loading && leads.length === 0) {
    return (
      <div className="sales-dashboard">
        <p>Loading your dashboard...</p>
      </div>
    );
  }

  // ==========================================
  // MAIN DASHBOARD
  // ==========================================

  return (
    <div className="sales-dashboard">

      {/* HEADER */}

      <div className="sales-header">
        <div>
          <h1>
            Welcome to the Team, {executiveName}! 👋
          </h1>

          <p>
            Here is your Dashboard - Manage your
            assigned leads and follow-ups.
          </p>
        </div>

        <button
          className="sales-logout"
          onClick={onLogout}
        >
          <LogOut size={17} />
          Logout
        </button>
      </div>

      {/* NAVIGATION */}

      <div className="sales-view-navigation">

        <button
          className={
            activeView === "leads"
              ? "sales-view-btn active"
              : "sales-view-btn"
          }
          onClick={() => {
            setActiveView("leads");
            setSelectedLead(null);
            setMessage("");
          }}
        >
          <ClipboardList size={18} />
          My Assigned Leads
        </button>

        <button
          className={
            activeView === "followups"
              ? "sales-view-btn active"
              : "sales-view-btn"
          }
          onClick={() => {
            setActiveView("followups");
            setSelectedLead(null);
            setMessage("");
          }}
        >
          <CalendarDays size={18} />
          Follow-ups
        </button>

        <button
          className={
            activeView === "history"
              ? "sales-view-btn active"
              : "sales-view-btn"
          }
          onClick={() => {
            setActiveView("history");
            setSelectedLead(null);
            setMessage("");
          }}
        >
          <ClipboardList size={18} />
          My Activity History
        </button>

      </div>

      {/* FOLLOW-UPS */}

      {activeView === "followups" && (
        <FollowUps />
      )}

      {/* ACTIVITY HISTORY */}

      {activeView === "history" && (
        <MyActivityHistory />
      )}

      {/* MY ASSIGNED LEADS */}

      {activeView === "leads" && (
        <>

          {/* STATISTICS */}

          <div className="sales-summary">

            <div className="sales-stat-card">
              <Users size={24} />
              <p>Total Assigned Leads</p>
              <h2>{leadStats.totalAssigned}</h2>
            </div>

            <div className="sales-stat-card">
              <CheckCircle size={24} />
              <p>Used Leads</p>
              <h2>{leadStats.usedLeads}</h2>
            </div>

            <div className="sales-stat-card">
              <ClipboardList size={24} />
              <p>Remaining Leads</p>
              <h2>{leadStats.remainingLeads}</h2>
            </div>

            <div className="sales-stat-card">
              <CheckCircle size={24} />
              <p>Qualified Leads (Page)</p>
              <h2>{qualifiedCount}</h2>
            </div>

            <div className="sales-stat-card">
              <PhoneOff size={24} />
              <p>Not Connected (Page)</p>
              <h2>{notConnectedCount}</h2>
            </div>

            <div className="sales-stat-card">
              <CheckCircle size={24} />
              <p>Converted Leads (Page)</p>
              <h2>{convertedCount}</h2>
            </div>

          </div>

          {/* ERROR MESSAGE */}

          {error && (
            <div className="sales-error">
              {error}
            </div>
          )}

          {/* SUCCESS / UPDATE MESSAGE */}

          {message && (
            <div className="sales-message">
              {message}
            </div>
          )}

          {/* DATE FILTERS */}

          <div className="sales-date-filter-card">

            <div className="sales-filter-heading">
              <div>
                <Filter size={19} />
                <h3>Filter My Assigned Leads</h3>
              </div>

              <button
                type="button"
                className="sales-refresh-btn"
                onClick={fetchMyLeads}
                disabled={loading}
              >
                <RefreshCw size={15} />
                Refresh
              </button>
            </div>

            <form
              className="sales-date-filter-form"
              onSubmit={handleApplyFilters}
            >

              <div className="sales-date-filter-group">
                <h4>Assignment Date</h4>

                <div className="sales-date-inputs">
                  <div>
                    <label>From Date</label>
                    <input
                      type="date"
                      value={assignmentDateFrom}
                      onChange={(e) =>
                        setAssignmentDateFrom(e.target.value)
                      }
                    />
                  </div>

                  <div>
                    <label>To Date</label>
                    <input
                      type="date"
                      value={assignmentDateTo}
                      onChange={(e) =>
                        setAssignmentDateTo(e.target.value)
                      }
                    />
                  </div>
                </div>
              </div>

              <div className="sales-date-filter-group">
                <h4>Import Date</h4>

                <div className="sales-date-inputs">
                  <div>
                    <label>From Date</label>
                    <input
                      type="date"
                      value={importDateFrom}
                      onChange={(e) =>
                        setImportDateFrom(e.target.value)
                      }
                    />
                  </div>

                  <div>
                    <label>To Date</label>
                    <input
                      type="date"
                      value={importDateTo}
                      onChange={(e) =>
                        setImportDateTo(e.target.value)
                      }
                    />
                  </div>
                </div>
              </div>

              <div className="sales-filter-actions">
                <button
                  type="submit"
                  className="sales-btn"
                  disabled={loading}
                >
                  Apply Filters
                </button>

                <button
                  type="button"
                  className="sales-cancel-btn"
                  onClick={handleResetFilters}
                  disabled={loading}
                >
                  Reset Filters
                </button>
              </div>

            </form>
          </div>

          {/* GROUPING OPTION */}

          <div className="sales-grouping-toolbar">

            <label htmlFor="sales-group-by">
              Group Leads By:
            </label>

            <select
              id="sales-group-by"
              value={groupBy}
              onChange={(e) => setGroupBy(e.target.value)}
            >
              <option value="importedAt">
                Import Date
              </option>

              <option value="assignedAt">
                Assignment Date
              </option>
            </select>

            <span>
              Showing {leads.length} leads on this page
            </span>

          </div>

          {/* LEADS TABLE */}

          <div className="sales-leads-card">

            <div className="sales-leads-heading">
              <h2>My Assigned Leads</h2>

              <span>
                Page {page} of {totalPages}
              </span>
            </div>

            {leads.length === 0 ? (

              <div className="sales-empty">
                <Users size={40} />
                <h3>No Leads Assigned Yet</h3>
                <p>
                  No currently assigned leads match your selected filters.
                </p>
              </div>

            ) : (

              <div className="sales-grouped-leads">

                {groupedLeads.map((group) => (
                  <div
                    className="sales-date-group"
                    key={group.key}
                  >

                    <div className="sales-date-group-heading">
                      <CalendarDays size={17} />

                      <h3>{group.label}</h3>

                      <span>
                        {group.leads.length} Leads
                      </span>
                    </div>

                    <div className="sales-table-wrapper">

                      <table className="sales-table">

                        <thead>
                          <tr>

                            {visibleFields.map((field) => (
                              <th key={field.key}>
                                {field.label}
                              </th>
                            ))}

                            <th>Import Date</th>
                            <th>Assignment Date</th>
                            <th>Status</th>
                            <th>Action</th>

                          </tr>
                        </thead>

                        <tbody>

                          {group.leads.map((lead) => (
                            <tr key={lead._id}>

                              {visibleFields.map((field) => (
                                <td key={field.key}>
                                  {lead.leadData?.[field.key] ?? "-"}
                                </td>
                              ))}

                              <td>
                                {formatDate(lead.importedAt)}
                              </td>

                              <td>
                                {formatDate(lead.assignedAt)}
                              </td>

                              <td>
                                <span
                                  className={`sales-status ${
                                    lead.status || "new"
                                  }`}
                                >
                                  {getStatusLabel(lead.status)}
                                </span>
                              </td>

                              <td>
                                <button
                                  className="sales-btn"
                                  onClick={() =>
                                    openUpdateForm(lead)
                                  }
                                >
                                  Update Lead
                                </button>
                              </td>

                            </tr>
                          ))}

                        </tbody>

                      </table>

                    </div>

                  </div>
                ))}

              </div>

            )}

            {/* PAGINATION */}

            {totalPages > 1 && (
              <div className="sales-pagination">

                <button
                  type="button"
                  disabled={page <= 1 || loading}
                  onClick={() => {
                    setSelectedLead(null);
                    setPage((previous) => previous - 1);
                  }}
                >
                  Previous
                </button>

                <span>
                  Page {page} of {totalPages}
                </span>

                <button
                  type="button"
                  disabled={page >= totalPages || loading}
                  onClick={() => {
                    setSelectedLead(null);
                    setPage((previous) => previous + 1);
                  }}
                >
                  Next
                </button>

              </div>
            )}

          </div>

          {/* UPDATE LEAD FORM */}

          {selectedLead && (

            <div className="sales-form-card">

              <h2>Update Lead</h2>

              <p>
                Customer:{" "}
                <strong>
                  {selectedLead.leadData?.full_name ||
                    "Selected Lead"}
                </strong>
              </p>

              <form onSubmit={handleUpdate}>

                <label>Lead Status *</label>

                <select
                  value={status}
                  onChange={(e) =>
                    setStatus(e.target.value)
                  }
                  required
                >
                  <option value="qualified">
                    Qualified
                  </option>

                  <option value="not_qualified">
                    Not Qualified
                  </option>

                  <option value="not_connected">
                    Not Connected
                  </option>

                  <option value="converted">
                    Converted
                  </option>
                </select>

                <label>Remarks *</label>

                <textarea
                  value={remarks}
                  onChange={(e) =>
                    setRemarks(e.target.value)
                  }
                  placeholder="Enter conversation details or reason..."
                  rows={4}
                  required
                />

                {status !== "converted" && (
                  <>
                    <label>
                      Next Follow-up Date
                    </label>

                    <input
                      type="date"
                      value={nextFollowUpDate}
                      onChange={(e) =>
                        setNextFollowUpDate(e.target.value)
                      }
                    />
                  </>
                )}

                <div className="sales-form-actions">

                  <button
                    type="submit"
                    className="sales-btn"
                    disabled={saving}
                  >
                    {saving
                      ? "Saving..."
                      : "Save Update"}
                  </button>

                  <button
                    type="button"
                    className="sales-cancel-btn"
                    disabled={saving}
                    onClick={() => {
                      setSelectedLead(null);
                      setMessage("");
                    }}
                  >
                    Cancel
                  </button>

                </div>

              </form>

            </div>

          )}

        </>
      )}

    </div>
  );
}

export default SalesExecutiveDashboard;
