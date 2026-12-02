
import { useEffect, useState } from "react";
import {
  Search,
  RefreshCw,
  Eye,
  X,
  Clock,
  CalendarDays,
  UserCheck,
  UserX,
  Users,
} from "lucide-react";

import api from "../../services/api";
import "./AllLeads.css";

function AllLeads() {
  const [leads, setLeads] = useState([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");

  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalLeads, setTotalLeads] = useState(0);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Independent date filters
  const [assignedDateFrom, setAssignedDateFrom] = useState("");
  const [assignedDateTo, setAssignedDateTo] = useState("");
  const [importDateFrom, setImportDateFrom] = useState("");
  const [importDateTo, setImportDateTo] = useState("");

  // Date-wise grouping
  const [groupBy, setGroupBy] = useState("importedAt");

  // Applied filters
  const [appliedFilters, setAppliedFilters] = useState({
    search: "",
    status: "",
    assignedDateFrom: "",
    assignedDateTo: "",
    importDateFrom: "",
    importDateTo: "",
  });

  // History modal
  const [selectedLead, setSelectedLead] = useState(null);
  const [activityHistory, setActivityHistory] = useState([]);
  const [assignmentHistory, setAssignmentHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");

  // ==========================================
  // FETCH ALL COMPANY LEADS
  // ==========================================

  const fetchLeads = async (
    currentPage = page,
    filters = appliedFilters
  ) => {
    try {
      setLoading(true);
      setError("");

      const response = await api.get("/leads", {
        params: {
          search: filters.search,
          status: filters.status,
          assignedDateFrom: filters.assignedDateFrom,
          assignedDateTo: filters.assignedDateTo,
          importDateFrom: filters.importDateFrom,
          importDateTo: filters.importDateTo,
          page: currentPage,
          limit: 20,
        },
      });

      setLeads(response.data.leads || []);
      setTotalPages(response.data.totalPages || 1);
      setTotalLeads(response.data.totalLeads || 0);
      setPage(response.data.currentPage || currentPage);
    } catch (err) {
      console.error("Fetch Leads Error:", err);

      setError(
        err.response?.data?.message ||
        "Unable to load leads."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLeads(page, appliedFilters);
  }, [page, appliedFilters]);

  // ==========================================
  // APPLY FILTERS
  // ==========================================

  const handleSearch = (e) => {
    e.preventDefault();

    if (
      assignedDateFrom &&
      assignedDateTo &&
      assignedDateFrom > assignedDateTo
    ) {
      setError("Assignment From Date cannot be after To Date.");
      return;
    }

    if (
      importDateFrom &&
      importDateTo &&
      importDateFrom > importDateTo
    ) {
      setError("Import From Date cannot be after To Date.");
      return;
    }

    setError("");

    setAppliedFilters({
      search,
      status,
      assignedDateFrom,
      assignedDateTo,
      importDateFrom,
      importDateTo,
    });

    setPage(1);
  };

  // ==========================================
  // REFRESH
  // ==========================================

  const handleRefresh = () => {
    fetchLeads(page, appliedFilters);
  };

  // ==========================================
  // STATUS
  // ==========================================

  const getStatusClass = (leadStatus) => {
    const value = leadStatus || "new";
    return `lead-status-badge status-${value}`;
  };

  const getStatusLabel = (value) => {
    const labels = {
      new: "New",
      qualified: "Qualified",
      not_qualified: "Not Qualified",
      not_connected: "Not Connected",
      converted: "Converted",
    };

    return labels[value] || value || "New";
  };

  // ==========================================
  // DATE FORMAT
  // ==========================================

  const formatDate = (date) => {
    if (!date) return "-";

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) return "-";

    return parsedDate.toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const getDateKey = (date) => {
    if (!date) return "No Date";

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) return "No Date";

    return [
      parsedDate.getFullYear(),
      String(parsedDate.getMonth() + 1).padStart(2, "0"),
      String(parsedDate.getDate()).padStart(2, "0"),
    ].join("-");
  };

  const getDateLabel = (date) => {
    if (!date) return "No Date Available";

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) {
      return "No Date Available";
    }

    const today = new Date();
    const yesterday = new Date();

    today.setHours(0, 0, 0, 0);
    yesterday.setHours(0, 0, 0, 0);
    yesterday.setDate(yesterday.getDate() - 1);

    const target = new Date(parsedDate);
    target.setHours(0, 0, 0, 0);

    if (target.getTime() === today.getTime()) return "Today";
    if (target.getTime() === yesterday.getTime()) return "Yesterday";

    return parsedDate.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    });
  };

  // ==========================================
  // GROUP LEADS BY DATE
  // ==========================================

  const groupedLeads = leads.reduce((groups, lead) => {
    const date =
      groupBy === "assignedAt"
        ? lead.assignedAt
        : lead.importedAt;

    const key = getDateKey(date);

    if (!groups[key]) {
      groups[key] = {
        label: getDateLabel(date),
        leads: [],
        timestamp: date ? new Date(date).getTime() : 0,
      };
    }

    groups[key].leads.push(lead);

    return groups;
  }, {});

  const sortedGroups = Object.entries(groupedLeads).sort(
    (a, b) => b[1].timestamp - a[1].timestamp
  );

  // ==========================================
  // VIEW LEAD HISTORY
  // ==========================================

  const handleViewHistory = async (lead) => {
    try {
      setSelectedLead(lead);
      setActivityHistory([]);
      setAssignmentHistory([]);
      setHistoryError("");
      setHistoryLoading(true);

      const response = await api.get(
        `/leads/${lead._id}/history`
      );

      setActivityHistory(
        response.data.lead?.activityHistory || []
      );

      setAssignmentHistory(
        response.data.lead?.assignmentHistory || []
      );
    } catch (err) {
      console.error("Lead History Error:", err);

      setHistoryError(
        err.response?.data?.message ||
        "Unable to load lead history."
      );
    } finally {
      setHistoryLoading(false);
    }
  };

  // ==========================================
  // COMBINED HISTORY TIMELINE
  // ==========================================

  const getCombinedHistory = () => {
    const activities = activityHistory.map((activity) => ({
      ...activity,
      timelineType: "activity",
      timelineDate: activity.updatedAt,
    }));

    const assignments = assignmentHistory.map((item) => ({
      ...item,
      timelineType: "assignment",
      timelineDate: item.eventAt,
    }));

    return [...activities, ...assignments].sort(
      (a, b) =>
        new Date(b.timelineDate || 0) -
        new Date(a.timelineDate || 0)
    );
  };

  const getAssignmentLabel = (action) => {
    const labels = {
      assigned: "Lead Assigned",
      unassigned: "Lead Unassigned",
      reassigned: "Lead Reassigned",
    };

    return labels[action] || action;
  };

  const getExecutiveName = (user) => {
    if (!user) return "Unassigned";

    return user.name
      ? `${user.name}${
          user.employeeId ? ` (${user.employeeId})` : ""
        }`
      : "Unknown Executive";
  };

  // ==========================================
  // CLEAR FILTERS
  // ==========================================

  const handleClearFilters = () => {
    setSearch("");
    setStatus("");
    setAssignedDateFrom("");
    setAssignedDateTo("");
    setImportDateFrom("");
    setImportDateTo("");

    setAppliedFilters({
      search: "",
      status: "",
      assignedDateFrom: "",
      assignedDateTo: "",
      importDateFrom: "",
      importDateTo: "",
    });

    setPage(1);
  };

  // ==========================================
  // UI
  // ==========================================

  return (
    <div className="all-leads-page">

      {/* HEADER */}

      <div className="all-leads-header">
        <div>
          <h2>All Leads</h2>
          <p>
            Manage and monitor leads from all import batches.
          </p>
        </div>

        <div className="all-leads-total">
          <span>Total Leads</span>
          <strong>{totalLeads}</strong>
        </div>
      </div>

      {/* SEARCH AND STATUS */}

      <form
        onSubmit={handleSearch}
        className="all-leads-toolbar"
      >
        <input
          type="text"
          placeholder="Search name, phone, email or city..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        <button
          type="submit"
          className="all-leads-search-btn"
        >
          <Search size={16} />
          Search
        </button>

        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">All Statuses</option>
          <option value="new">New</option>
          <option value="qualified">Qualified</option>
          <option value="not_qualified">Not Qualified</option>
          <option value="not_connected">Not Connected</option>
          <option value="converted">Converted</option>
        </select>

        <button
          type="button"
          onClick={handleRefresh}
          disabled={loading}
        >
          <RefreshCw size={16} />
          Refresh
        </button>
      </form>

      {/* DATE FILTERS */}

      <div className="all-leads-date-filters">

        <div className="all-leads-date-section">
          <h3>
            <CalendarDays size={17} />
            Assignment Date Filter
          </h3>

          <div className="all-leads-date-fields">
            <div>
              <label>From Date</label>
              <input
                type="date"
                value={assignedDateFrom}
                onChange={(e) =>
                  setAssignedDateFrom(e.target.value)
                }
              />
            </div>

            <div>
              <label>To Date</label>
              <input
                type="date"
                value={assignedDateTo}
                onChange={(e) =>
                  setAssignedDateTo(e.target.value)
                }
              />
            </div>
          </div>
        </div>

        <div className="all-leads-date-section">
          <h3>
            <CalendarDays size={17} />
            Import Date Filter
          </h3>

          <div className="all-leads-date-fields">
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

        <div className="all-leads-date-actions">
          <button
            type="button"
            onClick={handleSearch}
            disabled={loading}
          >
            Apply Date Filters
          </button>

          <button
            type="button"
            onClick={handleClearFilters}
            disabled={loading}
          >
            Clear Filters
          </button>
        </div>

      </div>

      {/* GROUPING */}

      <div className="all-leads-grouping">
        <label>Group Leads By:</label>

        <select
          value={groupBy}
          onChange={(e) => setGroupBy(e.target.value)}
        >
          <option value="importedAt">Import Date</option>
          <option value="assignedAt">Assignment Date</option>
        </select>

        <span>
          Showing {totalLeads} leads across all batches
        </span>
      </div>

      {error && (
        <div className="all-leads-error">
          {error}
        </div>
      )}

      {/* LEADS TABLE */}

      <div className="all-leads-table-card">
        <div className="all-leads-table-wrapper">

          {loading ? (
            <div className="all-leads-empty">
              Loading leads...
            </div>
          ) : leads.length > 0 ? (
            sortedGroups.map(([groupKey, group]) => (
              <div
                className="all-leads-date-group"
                key={groupKey}
              >

                <div className="all-leads-date-heading">
                  <CalendarDays size={18} />

                  <strong>{group.label}</strong>

                  <span>
                    {group.leads.length} Leads
                  </span>
                </div>

                <table>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Phone</th>
                      <th>Email</th>
                      <th>City</th>
                      <th>Import Date</th>
                      <th>Assignment Date</th>
                      <th>Status</th>
                      <th>Assigned To</th>
                      <th>Activity History</th>
                    </tr>
                  </thead>

                  <tbody>
                    {group.leads.map((lead) => (
                      <tr key={lead._id}>
                        <td className="lead-name">
                          {lead.leadData?.full_name || "-"}
                        </td>

                        <td>
                          {lead.leadData?.phone_number || "-"}
                        </td>

                        <td>
                          {lead.leadData?.email || "-"}
                        </td>

                        <td>
                          {lead.leadData?.city || "-"}
                        </td>

                        <td>
                          {formatDate(lead.importedAt)}
                        </td>

                        <td>
                          {formatDate(lead.assignedAt)}
                        </td>

                        <td>
                          <span
                            className={getStatusClass(lead.status)}
                          >
                            {getStatusLabel(lead.status)}
                          </span>
                        </td>

                        <td>
                          {lead.assignedTo?.name ? (
                            <span className="lead-assigned-name">
                              {lead.assignedTo.name}
                            </span>
                          ) : (
                            <span className="lead-unassigned">
                              Unassigned
                            </span>
                          )}
                        </td>

                        <td>
                          <button
                            type="button"
                            className="view-history-btn"
                            onClick={() => handleViewHistory(lead)}
                          >
                            <Eye size={15} />
                            View History
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

              </div>
            ))
          ) : (
            <div className="all-leads-empty">
              No leads found.
            </div>
          )}

        </div>

        {/* PAGINATION */}

        <div className="all-leads-pagination">
          <button
            disabled={page <= 1 || loading}
            onClick={() => setPage((prev) => prev - 1)}
          >
            Previous
          </button>

          <span>
            Page {page} of {totalPages}
          </span>

          <button
            disabled={page >= totalPages || loading}
            onClick={() => setPage((prev) => prev + 1)}
          >
            Next
          </button>
        </div>
      </div>

      {/* HISTORY MODAL */}

      {selectedLead && (
        <div
          className="history-modal-overlay"
          onClick={() => setSelectedLead(null)}
        >
          <div
            className="history-modal"
            onClick={(e) => e.stopPropagation()}
          >

            <div className="history-modal-header">
              <div>
                <h2>Lead Activity & Assignment History</h2>

                <p>
                  {selectedLead.leadData?.full_name ||
                    "Unnamed Lead"}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSelectedLead(null)}
                className="history-close-btn"
              >
                <X size={21} />
              </button>
            </div>

            {/* LEAD DETAILS */}

            <div className="history-lead-info">

              <div>
                <span>Phone</span>
                <strong>
                  {selectedLead.leadData?.phone_number || "-"}
                </strong>
              </div>

              <div>
                <span>Current Status</span>
                <strong>
                  {getStatusLabel(selectedLead.status)}
                </strong>
              </div>

              <div>
                <span>Current Executive</span>
                <strong>
                  {selectedLead.assignedTo?.name || "Unassigned"}
                </strong>
              </div>

              <div>
                <span>Import Date</span>
                <strong>
                  {formatDate(selectedLead.importedAt)}
                </strong>
              </div>

            </div>

            {/* TIMELINE */}

            <div className="history-content">

              <h3>
                <Clock size={18} />
                Complete Lead Timeline
              </h3>

              {historyLoading ? (
                <p>Loading complete history...</p>
              ) : historyError ? (
                <div className="all-leads-error">
                  {historyError}
                </div>
              ) : getCombinedHistory().length > 0 ? (

                <div className="history-timeline">

                  {getCombinedHistory().map((item, index) => (

                    <div
                      className="history-item"
                      key={item._id || index}
                    >

                      <div className="history-dot"></div>

                      <div className="history-item-card">

                        <div className="history-item-top">

                          {item.timelineType === "assignment" ? (
                            <span className="lead-status-badge">
                              {getAssignmentLabel(item.action)}
                            </span>
                          ) : (
                            <span
                              className={getStatusClass(item.status)}
                            >
                              {getStatusLabel(item.status)}
                            </span>
                          )}

                          <small>
                            {formatDate(item.timelineDate)}
                          </small>

                        </div>

                        {item.timelineType === "assignment" ? (

                          <div className="assignment-history-details">

                            <p>
                              <strong>Action: </strong>
                              {getAssignmentLabel(item.action)}
                            </p>

                            {item.action === "assigned" && (
                              <p>
                                <UserCheck size={15} />
                                <strong>Assigned To: </strong>
                                {getExecutiveName(item.toUser)}
                              </p>
                            )}

                            {item.action === "unassigned" && (
                              <p>
                                <UserX size={15} />
                                <strong>Removed From: </strong>
                                {getExecutiveName(item.fromUser)}
                              </p>
                            )}

                            {item.action === "reassigned" && (
                              <>
                                <p>
                                  <Users size={15} />
                                  <strong>Previously Assigned To: </strong>
                                  {getExecutiveName(item.fromUser)}
                                </p>

                                <p>
                                  <UserCheck size={15} />
                                  <strong>Reassigned To: </strong>
                                  {getExecutiveName(item.toUser)}
                                </p>
                              </>
                            )}

                            <p>
                              <strong>Performed By: </strong>
                              {getExecutiveName(item.performedBy)}
                            </p>

                          </div>

                        ) : (

                          <>
                            <p>
                              <strong>Updated By: </strong>
                              {item.updatedBy?.name || "Unknown"}
                              {item.updatedBy?.employeeId
                                ? ` (${item.updatedBy.employeeId})`
                                : ""}
                            </p>

                            <div className="history-remarks">
                              <strong>Remarks</strong>
                              <p>{item.remarks || "-"}</p>
                            </div>

                            <p>
                              <strong>Next Follow-up: </strong>
                              {item.nextFollowUpDate
                                ? new Date(
                                    item.nextFollowUpDate
                                  ).toLocaleDateString("en-IN")
                                : "Not scheduled"}
                            </p>
                          </>
                        )}

                      </div>
                    </div>

                  ))}

                </div>

              ) : (

                <div className="sales-empty">
                  <Clock size={35} />
                  <h3>No History Yet</h3>
                  <p>
                    Lead assignment and Sales Executive updates
                    will appear here.
                  </p>
                </div>

              )}

            </div>

          </div>
        </div>
      )}

    </div>
  );
}

export default AllLeads;
