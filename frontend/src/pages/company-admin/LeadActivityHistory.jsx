
import React, { useEffect, useState } from "react";
import api from "../../services/api";
import "./LeadActivityHistory.css";

// ==========================================
// DATE HELPERS
// ==========================================

const getLocalDate = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
};

// ==========================================
// USERS RESPONSE HELPER
// ==========================================

const getUsersArray = (response) => {
  const data = response?.data || response;

  if (Array.isArray(data?.employees)) return data.employees;
  if (Array.isArray(data?.users)) return data.users;
  if (Array.isArray(data?.data)) return data.data;
  if (Array.isArray(data)) return data;

  return [];
};

// ==========================================
// USER NAME
// ==========================================

const getUserName = (user) => {
  if (!user) return "—";

  if (typeof user === "string") return user;

  return user.name || user.employeeId || "Unknown";
};

// ==========================================
// DATE FORMAT
// ==========================================

const formatDate = (value) => {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

// ==========================================
// LEAD DATA
// ==========================================

const getLeadValue = (leadData, keys) => {
  for (const key of keys) {
    const value = leadData?.[key];

    if (value !== undefined && value !== null && value !== "") {
      return value;
    }
  }

  return "—";
};

// ==========================================
// MAIN COMPONENT
// ==========================================

export default function LeadActivityHistory() {
  const today = getLocalDate(new Date());

  const previousDate = new Date();
  previousDate.setDate(previousDate.getDate() - 7);

  const [fromDate, setFromDate] = useState(
    getLocalDate(previousDate)
  );

  const [toDate, setToDate] = useState(today);

  const [executiveId, setExecutiveId] = useState("all");
  const [type, setType] = useState("all");
  const [status, setStatus] = useState("all");

  const [executives, setExecutives] = useState([]);
  const [events, setEvents] = useState([]);

  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");

  const limit = 25;

  // ==========================================
  // BUILD API PARAMETERS
  // ==========================================

  const buildParams = (filters = {}) => {
    const selectedFrom = filters.fromDate ?? fromDate;
    const selectedTo = filters.toDate ?? toDate;
    const selectedExecutive = filters.executiveId ?? executiveId;
    const selectedType = filters.type ?? type;
    const selectedStatus = filters.status ?? status;

    return {
      // Backend expects YYYY-MM-DD
      from: selectedFrom,
      to: selectedTo,
      executiveId: selectedExecutive || "all",
      type: selectedType,
      status:
        selectedType === "assignment"
          ? "all"
          : selectedStatus,
    };
  };

  // ==========================================
  // FETCH SALES EXECUTIVES
  // ==========================================

  const fetchExecutives = async () => {
    try {
      const response = await api.get("/users", {
        params: {
          role: "sales",
        },
      });

      const users = getUsersArray(response);

      const salesExecutives = users.filter(
        (user) =>
          String(user.role || "").toLowerCase() === "sales"
      );

      setExecutives(salesExecutives);

      console.log(
        "Sales Executives Loaded:",
        salesExecutives
      );
    } catch (err) {
      console.error(
        "Fetch Executives Error:",
        err.response?.data || err.message
      );

      setExecutives([]);
    }
  };

  // ==========================================
  // FETCH ACTIVITY HISTORY
  // ==========================================

  const fetchHistory = async (
    requestedPage = 1,
    filters = {}
  ) => {
    const selectedFrom = filters.fromDate ?? fromDate;
    const selectedTo = filters.toDate ?? toDate;

    if (!selectedFrom || !selectedTo) {
      setError("Please select both dates.");
      return;
    }

    if (selectedFrom > selectedTo) {
      setError("From date cannot be after To date.");
      return;
    }

    try {
      setLoading(true);
      setError("");

      const params = buildParams(filters);

      const response = await api.get(
        "/leads/activity-history",
        {
          params: {
            ...params,
            page: requestedPage,
            limit,
          },
        }
      );

      const data = response.data;

      console.log("Lead Activity History:", data);

      setEvents(
        Array.isArray(data.events)
          ? data.events
          : []
      );

      setTotal(data.total || 0);
      setPage(data.page || requestedPage);
      setTotalPages(
        Math.max(data.totalPages || 1, 1)
      );
    } catch (err) {
      console.error(
        "Lead Activity History Error:",
        err.response?.data || err.message
      );

      setError(
        err.response?.data?.message ||
        err.message ||
        "Unable to load lead activity history."
      );

      setEvents([]);
      setTotal(0);
      setPage(1);
      setTotalPages(1);
    } finally {
      setLoading(false);
    }
  };

  // ==========================================
  // INITIAL LOAD
  // ==========================================

  useEffect(() => {
    fetchExecutives();
    fetchHistory(1);
  }, []);

  // ==========================================
  // SEARCH
  // ==========================================

  const handleSearch = () => {
    fetchHistory(1);
  };

  // ==========================================
  // RESET FILTERS
  // ==========================================

  const handleReset = () => {
    const previous = new Date();
    previous.setDate(previous.getDate() - 7);

    const resetFrom = getLocalDate(previous);
    const resetTo = getLocalDate(new Date());

    setFromDate(resetFrom);
    setToDate(resetTo);
    setExecutiveId("all");
    setType("all");
    setStatus("all");

    fetchHistory(1, {
      fromDate: resetFrom,
      toDate: resetTo,
      executiveId: "all",
      type: "all",
      status: "all",
    });
  };

  // ==========================================
  // EXCEL EXPORT
  // ==========================================

  const handleExport = async () => {
    if (!fromDate || !toDate || fromDate > toDate) {
      setError("Please select a valid date range.");
      return;
    }

    try {
      setExporting(true);
      setError("");

      const response = await api.get(
        "/leads/export",
        {
          params: buildParams(),
          responseType: "blob",
        }
      );

      const blob = new Blob([response.data], {
        type:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });

      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = url;
      link.download =
        `lead-activity-${fromDate}-to-${toDate}.xlsx`;

      document.body.appendChild(link);
      link.click();
      link.remove();

      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Excel Export Error:", err);

      setError(
        err.response?.data?.message ||
        "Unable to download Excel report."
      );
    } finally {
      setExporting(false);
    }
  };

  // ==========================================
  // STATUS LABEL
  // ==========================================

  const getStatusLabel = (value) => {
    const labels = {
      qualified: "Qualified",
      not_qualified: "Not Qualified",
      not_connected: "Not Connected",
      converted: "Converted",
      assigned: "Assigned",
      unassigned: "Unassigned",
      reassigned: "Reassigned",
    };

    return (
      labels[value] ||
      String(value || "—").replaceAll("_", " ")
    );
  };

  // ==========================================
  // RENDER
  // ==========================================

  return (
    <div className="lah-page">

      {/* HEADER */}

      <div className="lah-header">
        <div>
          <h2>Lead Activity & History</h2>

          <p>
            Track lead assignments and Sales Executive activities.
          </p>
        </div>

        <button
          type="button"
          className="lah-export-btn"
          onClick={handleExport}
          disabled={exporting || loading}
        >
          {exporting ? "Exporting..." : "Download Excel"}
        </button>
      </div>

      {/* FILTERS */}

      <div className="lah-filters">

        <div className="lah-filter">
          <label>From Date</label>

          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
          />
        </div>

        <div className="lah-filter">
          <label>To Date</label>

          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
          />
        </div>

        <div className="lah-filter">
          <label>Sales Executive</label>

          <select
            value={executiveId}
            onChange={(e) => setExecutiveId(e.target.value)}
          >
            <option value="all">All Sales Executives</option>

            {executives.map((user) => (
              <option
                key={user._id}
                value={user._id}
              >
                {user.name || "Unnamed Executive"}
                {user.employeeId
                  ? ` (${user.employeeId})`
                  : ""}
              </option>
            ))}
          </select>
        </div>

        <div className="lah-filter">
          <label>Activity Type</label>

          <select
            value={type}
            onChange={(e) => {
              setType(e.target.value);

              if (e.target.value === "assignment") {
                setStatus("all");
              }
            }}
          >
            <option value="all">All Activities</option>
            <option value="activity">Lead Activities</option>
            <option value="assignment">Assignment History</option>
          </select>
        </div>

        <div className="lah-filter">
          <label>Status</label>

          <select
            value={status}
            disabled={type === "assignment"}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="all">All Statuses</option>
            <option value="qualified">Qualified</option>
            <option value="not_qualified">Not Qualified</option>
            <option value="not_connected">Not Connected</option>
            <option value="converted">Converted</option>
          </select>
        </div>

        <button
          type="button"
          className="lah-search-btn"
          onClick={handleSearch}
          disabled={loading}
        >
          {loading ? "Loading..." : "Search"}
        </button>

        <button
          type="button"
          onClick={handleReset}
          disabled={loading}
        >
          Reset
        </button>

      </div>

      {/* ERROR */}

      {error && (
        <div className="lah-error">
          {error}
        </div>
      )}

      {/* SUMMARY */}

      <div className="lah-summary">

        <div className="lah-summary-card">
          <span>Total Records</span>
          <strong>{total}</strong>
        </div>

        <div className="lah-summary-card">
          <span>Current Page</span>
          <strong>
            {page} / {totalPages}
          </strong>
        </div>

      </div>

      {/* TABLE */}

      <div className="lah-table-wrapper">

        <table className="lah-table">

          <thead>
            <tr>
              <th>Date & Time</th>
              <th>Lead</th>
              <th>Type</th>
              <th>Action / Status</th>
              <th>Executive From</th>
              <th>Executive To</th>
              <th>Performed By</th>
              <th>Remarks</th>
              <th>Next Follow-up</th>
            </tr>
          </thead>

          <tbody>

            {loading ? (
              <tr>
                <td colSpan="9" className="lah-empty">
                  Loading activity history...
                </td>
              </tr>
            ) : events.length === 0 ? (
              <tr>
                <td colSpan="9" className="lah-empty">
                  No activity records found for this date range.
                </td>
              </tr>
            ) : (
              events.map((event, index) => (
                <tr
                  key={`${event.type}-${event.leadId}-${event.eventAt}-${index}`}
                >
                  <td>
                    {formatDate(event.eventAt)}
                  </td>

                  <td>
                    <strong>
                      {getLeadValue(
                        event.leadData,
                        ["full_name", "name"]
                      )}
                    </strong>

                    <small>
                      {getLeadValue(
                        event.leadData,
                        ["phone_number", "phone"]
                      )}
                    </small>
                  </td>

                  <td>
                    <span className={`lah-type ${event.type}`}>
                      {event.type === "assignment"
                        ? "Assignment"
                        : "Activity"}
                    </span>
                  </td>

                  <td>
                    {getStatusLabel(event.action)}
                  </td>

                  <td>
                    {getUserName(event.fromUser)}
                  </td>

                  <td>
                    {getUserName(event.toUser)}
                  </td>

                  <td>
                    {getUserName(
                      event.performedBy || event.actor
                    )}
                  </td>

                  <td>
                    {event.remarks || "—"}
                  </td>

                  <td>
                    {formatDate(event.nextFollowUpDate)}
                  </td>
                </tr>
              ))
            )}

          </tbody>

        </table>

      </div>

      {/* PAGINATION */}

      <div className="lah-pagination">

        <button
          type="button"
          disabled={page <= 1 || loading}
          onClick={() => fetchHistory(page - 1)}
        >
          Previous
        </button>

        <span>
          Page {page} of {totalPages}
        </span>

        <button
          type="button"
          disabled={page >= totalPages || loading}
          onClick={() => fetchHistory(page + 1)}
        >
          Next
        </button>

      </div>

    </div>
  );
}
