
import { useEffect, useState, useCallback } from "react";
import {
  Search,
  RefreshCw,
  Users,
  UserMinus,
  UserRoundCog,
  CalendarDays,
} from "lucide-react";

import api from "../../services/api";
import "./LeadAssignment.css";

function LeadAssignment() {
  const [leads, setLeads] = useState([]);
  const [executives, setExecutives] = useState([]);

  const [selectedLeads, setSelectedLeads] = useState([]);
  const [selectionMode, setSelectionMode] = useState("");

  const [employeeId, setEmployeeId] = useState("");
  const [search, setSearch] = useState("");

  const [loading, setLoading] = useState(false);
  const [assigning, setAssigning] = useState(false);

  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState("");

  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalLeads, setTotalLeads] = useState(0);

  // ==========================================
  // DATE FORMAT
  // ==========================================

  const formatDate = (date) => {
    if (!date) return "-";

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) {
      return "-";
    }

    return parsedDate.toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  // ==========================================
  // FETCH ALL LEADS FROM ALL BATCHES
  // ==========================================

  const fetchLeads = useCallback(
    async (currentPage = page, searchValue = search) => {
      try {
        setLoading(true);

        const response = await api.get("/leads", {
          params: {
            search: searchValue,
            page: currentPage,
            limit: 50,
          },
        });

        setLeads(response.data.leads || []);
        setTotalPages(response.data.totalPages || 1);
        setTotalLeads(response.data.totalLeads || 0);
      } catch (error) {
        console.error("Fetch Leads Error:", error);

        setMessage(
          error.response?.data?.message ||
          "Unable to load leads."
        );
        setMessageType("error");
      } finally {
        setLoading(false);
      }
    },
    [page, search]
  );

  // ==========================================
  // FETCH SALES EXECUTIVES
  // ==========================================

  const fetchExecutives = async () => {
    try {
      const response = await api.get("/users");

      const users =
        response.data.users ||
        response.data.employees ||
        [];

      setExecutives(
        users.filter(
          (user) =>
            user.role === "sales" &&
            user.status === "active"
        )
      );
    } catch (error) {
      console.error("Fetch Executives Error:", error);

      setMessage("Unable to load Sales Executives.");
      setMessageType("error");
    }
  };

  useEffect(() => {
    fetchLeads(page, search);
  }, [page, fetchLeads]);

  useEffect(() => {
    fetchExecutives();
  }, []);

  // ==========================================
  // CLEAR SELECTION
  // ==========================================

  const clearSelection = () => {
    setSelectedLeads([]);
    setSelectionMode("");
  };

  // ==========================================
  // SELECT / DESELECT INDIVIDUAL LEAD
  // ==========================================

  const toggleLead = (lead) => {
    const id = lead._id;

    const mode = lead.assignedTo
      ? "assigned"
      : "unassigned";

    if (selectedLeads.includes(id)) {
      const remaining = selectedLeads.filter(
        (item) => item !== id
      );

      setSelectedLeads(remaining);

      if (remaining.length === 0) {
        setSelectionMode("");
      }

      setMessage("");
      return;
    }

    if (selectionMode && selectionMode !== mode) {
      setMessage(
        `Please select only ${selectionMode} leads at a time.`
      );
      setMessageType("error");
      return;
    }

    setMessage("");
    setMessageType("");

    setSelectionMode(mode);

    setSelectedLeads((previous) => [
      ...previous,
      id,
    ]);
  };

  // ==========================================
  // SELECT ALL ELIGIBLE LEADS ON CURRENT PAGE
  // ==========================================

  const eligibleLeads = leads.filter((lead) =>
    selectionMode === "assigned"
      ? Boolean(lead.assignedTo)
      : !lead.assignedTo
  );

  const allEligibleSelected =
    eligibleLeads.length > 0 &&
    eligibleLeads.every((lead) =>
      selectedLeads.includes(lead._id)
    );

  const toggleAll = () => {
    const mode =
      selectionMode ||
      (leads.some((lead) => !lead.assignedTo)
        ? "unassigned"
        : "assigned");

    const eligible = leads.filter((lead) =>
      mode === "assigned"
        ? Boolean(lead.assignedTo)
        : !lead.assignedTo
    );

    const allSelected =
      eligible.length > 0 &&
      eligible.every((lead) =>
        selectedLeads.includes(lead._id)
      );

    if (allSelected) {
      const remaining = selectedLeads.filter(
        (id) =>
          !eligible.some((lead) => lead._id === id)
      );

      setSelectedLeads(remaining);

      if (remaining.length === 0) {
        setSelectionMode("");
      }
    } else {
      if (
        selectionMode &&
        selectionMode !== mode
      ) {
        setMessage(
          `Please clear your current selection before selecting ${mode} leads.`
        );
        setMessageType("error");
        return;
      }

      setSelectionMode(mode);

      setSelectedLeads((previous) => [
        ...new Set([
          ...previous,
          ...eligible.map((lead) => lead._id),
        ]),
      ]);
    }

    setMessage("");
    setMessageType("");
  };

  // ==========================================
  // SEARCH
  // ==========================================

  const handleSearch = async (e) => {
    e.preventDefault();

    try {
      setLoading(true);
      setMessage("");
      setMessageType("");

      clearSelection();
      setPage(1);

      const response = await api.get("/leads", {
        params: {
          search,
          page: 1,
          limit: 50,
        },
      });

      setLeads(response.data.leads || []);
      setTotalPages(response.data.totalPages || 1);
      setTotalLeads(response.data.totalLeads || 0);
    } catch (error) {
      console.error("Search Leads Error:", error);

      setMessage(
        error.response?.data?.message ||
        "Unable to search leads."
      );
      setMessageType("error");
    } finally {
      setLoading(false);
    }
  };

  // ==========================================
  // REFRESH
  // ==========================================

  const handleRefresh = async () => {
    setMessage("");
    setMessageType("");
    clearSelection();

    await fetchLeads(page, search);
    await fetchExecutives();
  };

  // ==========================================
  // ASSIGN LEADS
  // ==========================================

  const handleAssign = async () => {
    if (!selectedLeads.length || !employeeId) {
      setMessage(
        "Please select unassigned leads and a Sales Executive."
      );
      setMessageType("error");
      return;
    }

    if (selectionMode !== "unassigned") {
      setMessage(
        "Please select only unassigned leads to assign."
      );
      setMessageType("error");
      return;
    }

    try {
      setAssigning(true);
      setMessage("");
      setMessageType("");

      const response = await api.post("/leads/assign", {
        leadIds: selectedLeads,
        employeeId,
      });

      setMessage(
        response.data.message ||
        "Leads assigned successfully."
      );
      setMessageType("success");

      clearSelection();
      setEmployeeId("");

      await fetchLeads(page, search);
    } catch (error) {
      console.error("Assign Leads Error:", error);

      setMessage(
        error.response?.data?.message ||
        "Unable to assign leads."
      );
      setMessageType("error");
    } finally {
      setAssigning(false);
    }
  };

  // ==========================================
  // UNASSIGN LEADS
  // ==========================================

  const handleUnassign = async () => {
    if (
      !selectedLeads.length ||
      selectionMode !== "assigned"
    ) {
      setMessage(
        "Please select assigned leads to unassign."
      );
      setMessageType("error");
      return;
    }

    const confirmed = window.confirm(
      `Are you sure you want to unassign ${selectedLeads.length} leads?`
    );

    if (!confirmed) return;

    try {
      setAssigning(true);
      setMessage("");
      setMessageType("");

      const response = await api.patch(
        "/leads/unassign",
        {
          leadIds: selectedLeads,
        }
      );

      setMessage(
        response.data.message ||
        "Leads unassigned successfully."
      );
      setMessageType("success");

      clearSelection();
      setEmployeeId("");

      await fetchLeads(page, search);
    } catch (error) {
      console.error("Unassign Leads Error:", error);

      setMessage(
        error.response?.data?.message ||
        "Unable to unassign leads."
      );
      setMessageType("error");
    } finally {
      setAssigning(false);
    }
  };

  // ==========================================
  // REASSIGN LEADS
  // ==========================================

  const handleReassign = async () => {
    if (!selectedLeads.length || !employeeId) {
      setMessage(
        "Please select assigned leads and a Sales Executive."
      );
      setMessageType("error");
      return;
    }

    if (selectionMode !== "assigned") {
      setMessage(
        "Please select only assigned leads to reassign."
      );
      setMessageType("error");
      return;
    }

    try {
      setAssigning(true);
      setMessage("");
      setMessageType("");

      const response = await api.patch(
        "/leads/reassign",
        {
          leadIds: selectedLeads,
          employeeId,
        }
      );

      setMessage(
        response.data.message ||
        "Leads reassigned successfully."
      );
      setMessageType("success");

      clearSelection();
      setEmployeeId("");

      await fetchLeads(page, search);
    } catch (error) {
      console.error("Reassign Leads Error:", error);

      setMessage(
        error.response?.data?.message ||
        "Unable to reassign leads."
      );
      setMessageType("error");
    } finally {
      setAssigning(false);
    }
  };

  // ==========================================
  // STATUS LABEL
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
  // UI
  // ==========================================

  return (
    <div className="lead-assignment-page">

      {/* HEADER */}

      <div className="la-page-header">
        <div>
          <h2>Lead Assignment</h2>
          <p>
            Assign, unassign and reassign leads from all import batches.
          </p>
        </div>
      </div>

      {/* MESSAGE */}

      {message && (
        <div
          className={`la-message ${
            messageType === "error"
              ? "la-message-error"
              : "la-message-success"
          }`}
        >
          {message}
        </div>
      )}

      {/* SUMMARY */}

      <div className="la-summary-card">
        <span>Total Leads</span>
        <strong>{totalLeads}</strong>

        <span>Selected Leads</span>
        <strong>{selectedLeads.length}</strong>
      </div>

      {/* TOOLBAR */}

      <div className="la-toolbar">

        <form
          onSubmit={handleSearch}
          className="la-search-form"
        >
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, phone, email or city..."
          />

          <button type="submit" disabled={loading}>
            <Search size={16} />
            Search
          </button>
        </form>

        <select
          value={employeeId}
          onChange={(e) => setEmployeeId(e.target.value)}
          disabled={assigning}
        >
          <option value="">
            Select Sales Executive
          </option>

          {executives.map((executive) => (
            <option
              key={executive._id}
              value={executive.employeeId}
            >
              {executive.name} ({executive.employeeId})
            </option>
          ))}
        </select>

        {selectionMode === "unassigned" && (
          <button
            type="button"
            className="la-assign-btn"
            onClick={handleAssign}
            disabled={
              assigning ||
              !selectedLeads.length ||
              !employeeId
            }
          >
            <Users size={16} />
            {assigning
              ? "Processing..."
              : `Assign ${selectedLeads.length} Leads`}
          </button>
        )}

        {selectionMode === "assigned" && (
          <>
            <button
              type="button"
              className="la-assign-btn"
              onClick={handleReassign}
              disabled={
                assigning ||
                !selectedLeads.length ||
                !employeeId
              }
            >
              <UserRoundCog size={16} />
              {assigning
                ? "Processing..."
                : `Reassign ${selectedLeads.length} Leads`}
            </button>

            <button
              type="button"
              onClick={handleUnassign}
              disabled={
                assigning ||
                !selectedLeads.length
              }
            >
              <UserMinus size={16} />
              Unassign
            </button>
          </>
        )}

        <button
          type="button"
          onClick={handleRefresh}
          disabled={loading || assigning}
        >
          <RefreshCw size={16} />
          Refresh
        </button>

        {selectedLeads.length > 0 && (
          <button
            type="button"
            onClick={clearSelection}
            disabled={assigning}
          >
            Clear Selection
          </button>
        )}

      </div>

      {/* SELECTION INFO */}

      {selectedLeads.length > 0 && (
        <div className="la-selection-info">
          {selectedLeads.length}{" "}
          {selectionMode === "assigned"
            ? "assigned"
            : "unassigned"}{" "}
          leads selected.
          Selection can include leads from different import batches.
        </div>
      )}

      {/* TABLE */}

      <div className="la-table-card">

        <div className="la-table-wrapper">

          <table className="la-table">

            <thead>
              <tr>
                <th>
                  <input
                    type="checkbox"
                    checked={allEligibleSelected}
                    onChange={toggleAll}
                    disabled={
                      eligibleLeads.length === 0 ||
                      assigning
                    }
                  />
                </th>

                <th>Name</th>
                <th>Phone</th>
                <th>City</th>
                <th>Import Date</th>
                <th>Assignment Date</th>
                <th>Status</th>
                <th>Assigned To</th>
              </tr>
            </thead>

            <tbody>

              {loading ? (
                <tr>
                  <td
                    colSpan="8"
                    className="la-empty-state"
                  >
                    Loading leads...
                  </td>
                </tr>
              ) : leads.length > 0 ? (
                leads.map((lead) => {
                  const isAssigned = Boolean(
                    lead.assignedTo
                  );

                  const mode = isAssigned
                    ? "assigned"
                    : "unassigned";

                  const isDisabled =
                    Boolean(
                      selectionMode &&
                      selectionMode !== mode
                    );

                  return (
                    <tr key={lead._id}>

                      <td>
                        <input
                          type="checkbox"
                          checked={selectedLeads.includes(
                            lead._id
                          )}
                          onChange={() => toggleLead(lead)}
                          disabled={
                            isDisabled || assigning
                          }
                        />
                      </td>

                      <td>
                        {lead.leadData?.full_name || "-"}
                      </td>

                      <td>
                        {lead.leadData?.phone_number || "-"}
                      </td>

                      <td>
                        {lead.leadData?.city || "-"}
                      </td>

                      <td>
                        <span className="la-date">
                          <CalendarDays size={14} />
                          {formatDate(lead.importedAt)}
                        </span>
                      </td>

                      <td>
                        <span className="la-date">
                          <CalendarDays size={14} />
                          {formatDate(lead.assignedAt)}
                        </span>
                      </td>

                      <td>
                        <span
                          className={`la-status la-status-${
                            lead.status || "new"
                          }`}
                        >
                          {getStatusLabel(lead.status)}
                        </span>
                      </td>

                      <td>
                        {lead.assignedTo?.name ? (
                          <span className="la-assigned-name">
                            {lead.assignedTo.name}
                          </span>
                        ) : (
                          <span className="la-unassigned">
                            Unassigned
                          </span>
                        )}
                      </td>

                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td
                    colSpan="8"
                    className="la-empty-state"
                  >
                    No leads found.
                  </td>
                </tr>
              )}

            </tbody>
          </table>

        </div>

        {/* PAGINATION */}

        <div className="la-pagination">

          <button
            disabled={
              page <= 1 ||
              loading ||
              assigning
            }
            onClick={() => {
              clearSelection();
              setPage((previous) => previous - 1);
            }}
          >
            Previous
          </button>

          <span>
            Page {page} of {totalPages}
          </span>

          <button
            disabled={
              page >= totalPages ||
              loading ||
              assigning
            }
            onClick={() => {
              clearSelection();
              setPage((previous) => previous + 1);
            }}
          >
            Next
          </button>

        </div>

      </div>

    </div>
  );
}

export default LeadAssignment;
