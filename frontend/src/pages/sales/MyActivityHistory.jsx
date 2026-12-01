
import React, { useEffect, useState, useCallback } from "react";
import api from "../../services/api";
import "./MyActivityHistory.css";

// ==========================================
// GET TODAY DATE
// ==========================================

const getToday = () => {
  const date = new Date();

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
};

// ==========================================
// DATE FORMAT
// ==========================================

const formatDate = (value) => {
  if (!value) return "-";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "-";

  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const formatDateOnly = (value) => {
  if (!value) return "-";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "-";

  return date.toLocaleDateString("en-IN");
};

// ==========================================
// STATUS LABEL
// ==========================================

const getStatusLabel = (status) => {
  const labels = {
    qualified: "Qualified",
    not_qualified: "Not Qualified",
    not_connected: "Not Connected",
    converted: "Converted",
  };

  return labels[status] || status || "-";
};

// ==========================================
// MAIN COMPONENT
// ==========================================

const MyActivityHistory = () => {
  const [fromDate, setFromDate] = useState(getToday());
  const [toDate, setToDate] = useState(getToday());

  const [events, setEvents] = useState([]);

  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);

  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  // ==========================================
  // FETCH ACTIVITY HISTORY
  // ==========================================

  const fetchHistory = useCallback(
    async (selectedPage = 1) => {
      if (!fromDate || !toDate) {
        setError("Please select both dates.");
        return;
      }

      if (fromDate > toDate) {
        setError("From date cannot be after To date.");
        return;
      }

      try {
        setLoading(true);
        setError("");

        const response = await api.get(
          "/leads/my-activity-history",
          {
            params: {
              from: fromDate,
              to: toDate,
              page: selectedPage,
              limit: 20,
            },
          }
        );

        const data = response.data;

        if (!data || data.success === false) {
          throw new Error(
            data?.message || "Invalid API response."
          );
        }

        setEvents(
          Array.isArray(data.events) ? data.events : []
        );

        setPage(data.page || selectedPage);
        setTotalPages(data.totalPages || 1);
        setTotal(data.total || 0);

      } catch (err) {
        console.error("MY ACTIVITY HISTORY ERROR:", err);

        console.error("API ERROR DETAILS:", {
          message: err.message,
          status: err.response?.status,
          response: err.response?.data,
          url: err.config?.url,
        });

        const errorMessage =
          err.response?.data?.message ||
          err.response?.data?.error ||
          err.message ||
          "Unable to load your activity history.";

        setError(errorMessage);
        setEvents([]);
        setTotal(0);
        setTotalPages(1);

      } finally {
        setLoading(false);
      }
    },
    [fromDate, toDate]
  );

  // ==========================================
  // INITIAL LOAD
  // ==========================================

  useEffect(() => {
    fetchHistory(1);
  }, [fetchHistory]);

  // ==========================================
  // SEARCH
  // ==========================================

  const handleSearch = () => {
    setPage(1);
    fetchHistory(1);
  };

  // ==========================================
  // EXPORT EXCEL
  // ==========================================

  const handleExport = async () => {
    if (!fromDate || !toDate) {
      setError("Please select both dates.");
      return;
    }

    if (fromDate > toDate) {
      setError("From date cannot be after To date.");
      return;
    }

    try {
      setExporting(true);
      setError("");

      const response = await api.get(
        "/leads/my-activity-history/export",
        {
          params: {
            from: fromDate,
            to: toDate,
          },
          responseType: "blob",
        }
      );

      const blob = new Blob([response.data], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });

      // Check if backend returned JSON error instead of Excel
      if (blob.type.includes("application/json")) {
        const text = await blob.text();
        const errorData = JSON.parse(text);

        throw new Error(
          errorData.message || "Excel export failed."
        );
      }

      const url = window.URL.createObjectURL(blob);

      const link = document.createElement("a");

      link.href = url;
      link.download = "my-activity-history.xlsx";

      document.body.appendChild(link);
      link.click();
      link.remove();

      window.URL.revokeObjectURL(url);

    } catch (err) {
      console.error("ACTIVITY EXPORT ERROR:", err);

      setError(
        err.response?.data?.message ||
        err.message ||
        "Unable to download your activity history."
      );

    } finally {
      setExporting(false);
    }
  };

  // ==========================================
  // PAGINATION
  // ==========================================

  const handlePrevious = () => {
    if (page > 1) {
      fetchHistory(page - 1);
    }
  };

  const handleNext = () => {
    if (page < totalPages) {
      fetchHistory(page + 1);
    }
  };

  // ==========================================
  // RESET FILTER
  // ==========================================

  const handleReset = () => {
    const today = getToday();

    setFromDate(today);
    setToDate(today);
  };

  // ==========================================
  // UI
  // ==========================================

  return (
    <div className="my-activity-page">

      {/* HEADER */}

      <div className="my-activity-heading">

        <div>
          <h2>My Activity History</h2>

          <p>
            View all leads you have worked on and
            your previous updates.
          </p>
        </div>

        <button
          type="button"
          className="my-activity-export"
          onClick={handleExport}
          disabled={exporting || loading}
        >
          {exporting
            ? "Downloading..."
            : "Download Excel"}
        </button>

      </div>

      {/* FILTERS */}

      <div className="my-activity-filters">

        <div>
          <label>From Date</label>

          <input
            type="date"
            value={fromDate}
            max={toDate || undefined}
            onChange={(e) => setFromDate(e.target.value)}
          />
        </div>

        <div>
          <label>To Date</label>

          <input
            type="date"
            value={toDate}
            min={fromDate || undefined}
            onChange={(e) => setToDate(e.target.value)}
          />
        </div>

        <button
          type="button"
          onClick={handleSearch}
          disabled={loading}
        >
          {loading ? "Loading..." : "Search"}
        </button>

        <button
          type="button"
          className="my-activity-reset"
          onClick={handleReset}
          disabled={loading}
        >
          Reset
        </button>

      </div>

      {/* ERROR */}

      {error && (
        <div className="my-activity-error">
          <strong>Error:</strong> {error}
        </div>
      )}

      {/* SUMMARY */}

      <div className="my-activity-summary">
        Total Activities: <strong>{total}</strong>
      </div>

      {/* TABLE */}

      <div className="my-activity-table-wrap">

        <table className="my-activity-table">

          <thead>
            <tr>
              <th>Date & Time</th>
              <th>Lead Name</th>
              <th>Phone</th>
              <th>Email</th>
              <th>City</th>
              <th>Updated Status</th>
              <th>Remarks</th>
              <th>Next Follow-up</th>
            </tr>
          </thead>

          <tbody>

            {loading ? (

              <tr>
                <td
                  colSpan="8"
                  className="my-activity-empty"
                >
                  Loading activity history...
                </td>
              </tr>

            ) : events.length === 0 ? (

              <tr>
                <td
                  colSpan="8"
                  className="my-activity-empty"
                >
                  No activity found for the selected dates.
                </td>
              </tr>

            ) : (

              events.map((event, index) => (

                <tr
                  key={
                    event._id ||
                    `${event.date}-${index}`
                  }
                >

                  <td>
                    {formatDate(event.date)}
                  </td>

                  <td>
                    {event.leadName || "-"}
                  </td>

                  <td>
                    {event.phone || "-"}
                  </td>

                  <td>
                    {event.email || "-"}
                  </td>

                  <td>
                    {event.city || "-"}
                  </td>

                  <td>
                    <span
                      className={`my-activity-status ${
                        event.status || ""
                      }`}
                    >
                      {getStatusLabel(event.status)}
                    </span>
                  </td>

                  <td>
                    {event.remarks || "-"}
                  </td>

                  <td>
                    {formatDateOnly(
                      event.nextFollowUpDate
                    )}
                  </td>

                </tr>

              ))

            )}

          </tbody>

        </table>

      </div>

      {/* PAGINATION */}

      <div className="my-activity-pagination">

        <button
          type="button"
          disabled={page <= 1 || loading}
          onClick={handlePrevious}
        >
          Previous
        </button>

        <span>
          Page {page} of {totalPages}
        </span>

        <button
          type="button"
          disabled={
            page >= totalPages || loading
          }
          onClick={handleNext}
        >
          Next
        </button>

      </div>

    </div>
  );
};

export default MyActivityHistory;
