
import { useEffect, useState } from "react";
import { Search, RefreshCw, Users, UserMinus, UserRoundCog } from "lucide-react";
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
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const fetchLeads = async () => {
    try {
      setLoading(true);

      const response = await api.get("/leads", {
        params: { search, page, limit: 50 },
      });

      setLeads(response.data.leads || []);
      setTotalPages(response.data.totalPages || 1);
    } catch (error) {
      console.error("Fetch Leads Error:", error);
      setMessage("Unable to load leads.");
    } finally {
      setLoading(false);
    }
  };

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
    }
  };

  useEffect(() => {
    fetchLeads();
  }, [page]);

  useEffect(() => {
    fetchExecutives();
  }, []);

  const clearSelection = () => {
    setSelectedLeads([]);
    setSelectionMode("");
  };

  const toggleLead = (lead) => {
    const id = lead._id;
    const mode = lead.assignedTo ? "assigned" : "unassigned";

    if (selectedLeads.includes(id)) {
      const remaining = selectedLeads.filter(
        (item) => item !== id
      );

      setSelectedLeads(remaining);

      if (remaining.length === 0) {
        setSelectionMode("");
      }

      return;
    }

    if (selectionMode && selectionMode !== mode) {
      setMessage(
        `Please select only ${selectionMode} leads at a time.`
      );
      return;
    }

    setMessage("");
    setSelectionMode(mode);
    setSelectedLeads((previous) => [...previous, id]);
  };

  const toggleAll = () => {
    const mode =
      selectionMode ||
      (leads.some((lead) => !lead.assignedTo)
        ? "unassigned"
        : "assigned");

    const eligibleLeads = leads.filter((lead) =>
      mode === "assigned"
        ? Boolean(lead.assignedTo)
        : !lead.assignedTo
    );

    const allSelected =
      eligibleLeads.length > 0 &&
      eligibleLeads.every((lead) =>
        selectedLeads.includes(lead._id)
      );

    if (allSelected) {
      const remaining = selectedLeads.filter(
        (id) =>
          !eligibleLeads.some((lead) => lead._id === id)
      );

      setSelectedLeads(remaining);

      if (remaining.length === 0) {
        setSelectionMode("");
      }
    } else {
      setSelectionMode(mode);
      setSelectedLeads((previous) => [
        ...new Set([
          ...previous,
          ...eligibleLeads.map((lead) => lead._id),
        ]),
      ]);
    }

    setMessage("");
  };

  const handleSearch = async (e) => {
    e.preventDefault();

    try {
      setLoading(true);
      setMessage("");

      const response = await api.get("/leads", {
        params: {
          search,
          page: 1,
          limit: 50,
        },
      });

      setPage(1);
      setLeads(response.data.leads || []);
      setTotalPages(response.data.totalPages || 1);
      clearSelection();
    } catch (error) {
      console.error("Search Leads Error:", error);
      setMessage("Unable to search leads.");
    } finally {
      setLoading(false);
    }
  };

  const handleAssign = async () => {
    if (!selectedLeads.length || !employeeId) {
      setMessage("Please select leads and a Sales Executive.");
      return;
    }

    if (selectionMode !== "unassigned") {
      setMessage("Please select only unassigned leads to assign.");
      return;
    }

    try {
      setAssigning(true);
      setMessage("");

      const response = await api.post("/leads/assign", {
        leadIds: selectedLeads,
        employeeId,
      });

      setMessage(response.data.message || "Leads assigned successfully.");
      clearSelection();
      await fetchLeads();
    } catch (error) {
      console.error("Assign Leads Error:", error);
      setMessage(
        error.response?.data?.message ||
        "Unable to assign leads."
      );
    } finally {
      setAssigning(false);
    }
  };

  const handleUnassign = async () => {
    if (!selectedLeads.length || selectionMode !== "assigned") {
      setMessage("Please select assigned leads to unassign.");
      return;
    }

    const confirmed = window.confirm(
      `Are you sure you want to unassign ${selectedLeads.length} leads?`
    );

    if (!confirmed) return;

    try {
      setAssigning(true);
      setMessage("");

      const response = await api.patch("/leads/unassign", {
        leadIds: selectedLeads,
      });

      setMessage(response.data.message || "Leads unassigned successfully.");
      clearSelection();
      await fetchLeads();
    } catch (error) {
      console.error("Unassign Leads Error:", error);
      setMessage(
        error.response?.data?.message ||
        "Unable to unassign leads."
      );
    } finally {
      setAssigning(false);
    }
  };

  const handleReassign = async () => {
    if (!selectedLeads.length || !employeeId) {
      setMessage("Please select assigned leads and a Sales Executive.");
      return;
    }

    if (selectionMode !== "assigned") {
      setMessage("Please select only assigned leads to reassign.");
      return;
    }

    try {
      setAssigning(true);
      setMessage("");

      const response = await api.patch("/leads/reassign", {
        leadIds: selectedLeads,
        employeeId,
      });

      setMessage(response.data.message || "Leads reassigned successfully.");
      clearSelection();
      await fetchLeads();
    } catch (error) {
      console.error("Reassign Leads Error:", error);
      setMessage(
        error.response?.data?.message ||
        "Unable to reassign leads."
      );
    } finally {
      setAssigning(false);
    }
  };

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

  return (
    <div className="lead-assignment-page">

      <div className="la-page-header">
        <div>
          <h2>Lead Assignment</h2>
          <p>
            Assign, unassign and reassign leads to your Sales Executives.
          </p>
        </div>
      </div>

      {message && (
        <div className="la-message">
          {message}
        </div>
      )}

      <div className="la-summary-card">
        <span>Selected Leads</span>
        <strong>{selectedLeads.length}</strong>
      </div>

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

          <button type="submit">
            <Search size={16} />
            Search
          </button>
        </form>

        <select
          value={employeeId}
          onChange={(e) => setEmployeeId(e.target.value)}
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
            className="la-assign-btn"
            onClick={handleAssign}
            disabled={
              assigning ||
              !selectedLeads.length ||
              !employeeId
            }
          >
            <Users size={16} />
            {assigning ? "Processing..." : `Assign ${selectedLeads.length} Leads`}
          </button>
        )}

        {selectionMode === "assigned" && (
          <>
            <button
              className="la-assign-btn"
              onClick={handleReassign}
              disabled={
                assigning ||
                !selectedLeads.length ||
                !employeeId
              }
            >
              <UserRoundCog size={16} />
              {assigning ? "Processing..." : `Reassign ${selectedLeads.length} Leads`}
            </button>

            <button
              type="button"
              onClick={handleUnassign}
              disabled={assigning || !selectedLeads.length}
            >
              <UserMinus size={16} />
              Unassign
            </button>
          </>
        )}

        <button
          type="button"
          onClick={() => {
            setSearch("");
            setPage(1);
            clearSelection();
            setMessage("");
            fetchLeads();
          }}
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
                    disabled={eligibleLeads.length === 0}
                  />
                </th>
                <th>Name</th>
                <th>Phone</th>
                <th>City</th>
                <th>Status</th>
                <th>Assigned To</th>
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="6" className="la-empty-state">
                    Loading leads...
                  </td>
                </tr>
              ) : leads.length > 0 ? (
                leads.map((lead) => {
                  const isAssigned = Boolean(lead.assignedTo);
                  const mode = isAssigned ? "assigned" : "unassigned";
                  const isDisabled =
                    Boolean(selectionMode && selectionMode !== mode);

                  return (
                    <tr key={lead._id}>
                      <td>
                        <input
                          type="checkbox"
                          checked={selectedLeads.includes(lead._id)}
                          onChange={() => toggleLead(lead)}
                          disabled={isDisabled || assigning}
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
                        <span
                          className={`la-status la-status-${lead.status || "new"}`}
                        >
                          {(lead.status || "new").replaceAll("_", " ")}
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
                  <td colSpan="6" className="la-empty-state">
                    No leads found.
                  </td>
                </tr>
              )}
            </tbody>

          </table>

        </div>

        <div className="la-pagination">

          <button
            disabled={page <= 1 || loading || assigning}
            onClick={() => setPage((p) => p - 1)}
          >
            Previous
          </button>

          <span>
            Page {page} of {totalPages}
          </span>

          <button
            disabled={page >= totalPages || loading || assigning}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </button>

        </div>
      </div>

    </div>
  );
}

export default LeadAssignment;
