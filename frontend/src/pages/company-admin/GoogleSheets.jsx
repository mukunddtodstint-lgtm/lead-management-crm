
import React, { useEffect, useState } from "react";
import api from "../../services/api";
import "./GoogleSheets.css";

const GoogleSheets = () => {
  const [spreadsheetUrl, setSpreadsheetUrl] = useState("");
  const [sheetName, setSheetName] = useState("");
  const [sheets, setSheets] = useState([]);

  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [importLoading, setImportLoading] = useState(false);
  const [removingSheetId, setRemovingSheetId] = useState(null);

  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState("");
  const [previewData, setPreviewData] = useState(null);
  const [selectedColumns, setSelectedColumns] = useState([]);

  const fetchSheets = async () => {
    try {
      setFetching(true);
      const response = await api.get("/google-sheets/sheets");
      setSheets(response.data.sheets || []);
    } catch (error) {
      setMessage(
        error.response?.data?.message || "Unable to fetch Google Sheets."
      );
      setMessageType("error");
    } finally {
      setFetching(false);
    }
  };

  useEffect(() => {
    fetchSheets();
  }, []);

  const addSheet = async (e) => {
    e.preventDefault();

    if (!spreadsheetUrl.trim() || !sheetName.trim()) {
      setMessage("Google Sheet URL and tab name are required.");
      setMessageType("error");
      return;
    }

    try {
      setLoading(true);
      setMessage("");

      const response = await api.post("/google-sheets/sheets", {
        spreadsheetUrl: spreadsheetUrl.trim(),
        sheetName: sheetName.trim(),
      });

      setMessage(response.data.message || "Google Sheet added successfully.");
      setMessageType("success");
      setSpreadsheetUrl("");
      setSheetName("");
      await fetchSheets();
    } catch (error) {
      setMessage(
        error.response?.data?.message || "Unable to add Google Sheet."
      );
      setMessageType("error");
    } finally {
      setLoading(false);
    }
  };

  const removeSheet = async (id, name) => {
    const confirmed = window.confirm(
      `Are you sure you want to remove "${name}"?\n\nOnly the Google Sheet connection will be removed. All previously imported leads and their history will remain safe in your CRM.`
    );

    if (!confirmed) return;

    try {
      setRemovingSheetId(id);
      setMessage("");

      const response = await api.delete(`/google-sheets/sheets/${id}`);

      if (previewData?.sheetId === id) {
        setPreviewData(null);
        setSelectedColumns([]);
      }

      setMessage(
        response.data.message || "Google Sheet connection removed successfully."
      );
      setMessageType("success");

      await fetchSheets();
    } catch (error) {
      setMessage(
        error.response?.data?.message || "Unable to remove Google Sheet."
      );
      setMessageType("error");
    } finally {
      setRemovingSheetId(null);
    }
  };

  const previewSheet = async (id) => {
    try {
      setPreviewLoading(true);
      setMessage("");

      const response = await api.get(`/google-sheets/sheets/${id}/preview`);
      const headers = response.data.headers || [];

      setPreviewData({ sheetId: id, ...response.data });
      setSelectedColumns(headers);
    } catch (error) {
      setMessage(
        error.response?.data?.message || "Unable to preview Google Sheet."
      );
      setMessageType("error");
      setPreviewData(null);
      setSelectedColumns([]);
    } finally {
      setPreviewLoading(false);
    }
  };

  const toggleColumn = (column) => {
    setSelectedColumns((current) =>
      current.includes(column)
        ? current.filter((item) => item !== column)
        : [...current, column]
    );
  };

  const selectAllColumns = () => {
    setSelectedColumns(previewData?.headers || []);
  };

  const unselectAllColumns = () => {
    setSelectedColumns([]);
  };

  const closePreview = () => {
    setPreviewData(null);
    setSelectedColumns([]);
    setMessage("");
  };

  const importLeads = async () => {
    if (!previewData?.sheetId || selectedColumns.length === 0) return;

    const confirmed = window.confirm(
      "Are you sure you want to import leads using the selected columns?"
    );

    if (!confirmed) return;

    try {
      setImportLoading(true);
      setMessage("");

      const response = await api.post(
        `/google-sheets/sheets/${previewData.sheetId}/import`,
        { selectedColumns }
      );

      setMessage(
        `${response.data.message || "Import completed."} Imported: ${
          response.data.imported ?? 0
        }, Duplicates: ${response.data.duplicates ?? 0}, Skipped: ${
          response.data.skipped ?? 0
        }.`
      );

      setMessageType("success");
      await fetchSheets();
    } catch (error) {
      setMessage(
        error.response?.data?.message ||
          "Unable to import Google Sheet leads."
      );
      setMessageType("error");
    } finally {
      setImportLoading(false);
    }
  };

  return (
    <div className="google-sheets-page">
      <div className="google-sheets-header">
        <div>
          <h2>Google Sheets Integration</h2>
          <p>Connect your Google Sheets and import leads into your CRM.</p>
        </div>
      </div>

      {message && (
        <div className={`gs-message ${messageType}`}>
          <span>{message}</span>
          <button type="button" onClick={() => setMessage("")}>
            ×
          </button>
        </div>
      )}

      <div className="gs-card">
        <h3>Add Google Sheet</h3>

        <form onSubmit={addSheet} className="gs-add-form">
          <div className="gs-form-group">
            <label>Google Spreadsheet URL</label>
            <input
              type="url"
              placeholder="https://docs.google.com/spreadsheets/d/..."
              value={spreadsheetUrl}
              onChange={(e) => setSpreadsheetUrl(e.target.value)}
              required
            />
          </div>

          <div className="gs-form-group">
            <label>Sheet Tab Name</label>
            <input
              type="text"
              placeholder="Example: Sheet1"
              value={sheetName}
              onChange={(e) => setSheetName(e.target.value)}
              required
            />
          </div>

          <button type="submit" className="gs-primary-btn" disabled={loading}>
            {loading ? "Adding..." : "Add Google Sheet"}
          </button>
        </form>
      </div>

      <div className="gs-card">
        <div className="gs-section-heading">
          <div>
            <h3>Connected Google Sheets</h3>
            <p>Select a sheet to view its columns and import leads.</p>
          </div>

          <button
            type="button"
            className="gs-secondary-btn"
            onClick={fetchSheets}
            disabled={fetching}
          >
            {fetching ? "Refreshing..." : "Refresh"}
          </button>
        </div>

        {fetching ? (
          <p className="gs-empty">Loading Google Sheets...</p>
        ) : sheets.length === 0 ? (
          <p className="gs-empty">No Google Sheets connected yet.</p>
        ) : (
          <div className="gs-sheet-list">
            {sheets.map((sheet) => (
              <div className="gs-sheet-item" key={sheet._id}>
                <div className="gs-sheet-info">
                  <h4>{sheet.sheetName}</h4>
                  <p>{sheet.spreadsheetUrl}</p>
                  <span
                    className={
                      sheet.status === "active"
                        ? "gs-status active"
                        : "gs-status"
                    }
                  >
                    {sheet.status}
                  </span>
                </div>

                <div className="gs-sheet-actions">
                  <button
                    type="button"
                    className="gs-primary-btn"
                    onClick={() => previewSheet(sheet._id)}
                    disabled={
                      previewLoading || removingSheetId === sheet._id
                    }
                  >
                    Preview Columns
                  </button>

                  <button
                    type="button"
                    className="gs-remove-btn"
                    onClick={() => removeSheet(sheet._id, sheet.sheetName)}
                    disabled={removingSheetId === sheet._id}
                  >
                    {removingSheetId === sheet._id
                      ? "Removing..."
                      : "Remove"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {previewData && (
        <div className="gs-card gs-preview-card">
          <div className="gs-section-heading">
            <div>
              <h3>Import Configuration</h3>
              <p>{previewData.totalRows || 0} rows found in this sheet.</p>
            </div>

            <button
              type="button"
              className="gs-secondary-btn"
              onClick={closePreview}
            >
              Close
            </button>
          </div>

          <div className="gs-subsection">
            <div className="gs-section-heading">
              <div>
                <h4>Select Columns</h4>
                <p>Select the columns you want to import.</p>
              </div>

              <span className="gs-selected-count">
                {selectedColumns.length} / {previewData.headers?.length || 0}{" "}
                selected
              </span>
            </div>

            <div className="gs-column-actions">
              <button
                type="button"
                onClick={selectAllColumns}
                className="gs-secondary-btn"
              >
                Select All
              </button>

              <button
                type="button"
                onClick={unselectAllColumns}
                className="gs-secondary-btn"
              >
                Unselect All
              </button>
            </div>

            <div className="gs-column-grid">
              {(previewData.headers || []).map((column, index) => (
                <label
                  className="gs-column-option"
                  key={`${column}-${index}`}
                >
                  <input
                    type="checkbox"
                    checked={selectedColumns.includes(column)}
                    onChange={() => toggleColumn(column)}
                  />
                  <span>{column || "(Blank header)"}</span>
                </label>
              ))}
            </div>
          </div>

          {selectedColumns.length > 0 && (
            <div className="gs-import-actions">
              <button
                type="button"
                className="gs-primary-btn gs-import-btn"
                onClick={importLeads}
                disabled={importLoading}
              >
                {importLoading ? "Importing Leads..." : "Import Leads"}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default GoogleSheets;
