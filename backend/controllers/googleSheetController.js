const GoogleSheet = require("../models/GoogleSheet");
const GoogleSheetConnection = require("../models/GoogleSheetConnection");
const Lead = require("../models/Lead");

const crypto = require("crypto");
const mongoose = require("mongoose");
const { google } = require("googleapis");

const { getGoogleOAuthClient } = require("../services/googleOAuthService");

const ALGORITHM = "aes-256-gcm";

// ==========================================
// SALES MANAGER CHECK
// ==========================================

const checkSalesManager = (req, res) => {
  if (!req.user || req.user.role !== "sales_manager") {
    res.status(403).json({
      success: false,
      message: "Only Sales Manager can access Google Sheets.",
    });
    return false;
  }

  if (!req.user.companyId) {
    res.status(400).json({
      success: false,
      message: "Company information is missing.",
    });
    return false;
  }

  return true;
};

// ==========================================
// DECRYPT GOOGLE TOKEN
// ==========================================

const decryptToken = (encryptedData) => {
  const encryptionKey = Buffer.from(
    process.env.GOOGLE_TOKEN_ENCRYPTION_KEY || "",
    "hex"
  );

  if (encryptionKey.length !== 32) {
    throw new Error("Invalid Google token encryption key.");
  }

  if (!encryptedData || typeof encryptedData !== "string") {
    throw new Error("Encrypted Google token is missing.");
  }

  const [ivHex, authTagHex, encryptedText] = encryptedData.split(":");

  if (!ivHex || !authTagHex || !encryptedText) {
    throw new Error("Invalid encrypted token format.");
  }

  const decipher = crypto.createDecipheriv(
    ALGORITHM,
    encryptionKey,
    Buffer.from(ivHex, "hex")
  );

  decipher.setAuthTag(Buffer.from(authTagHex, "hex"));

  let decrypted = decipher.update(encryptedText, "hex", "utf8");
  decrypted += decipher.final("utf8");

  return decrypted;
};

// ==========================================
// COMPANY GOOGLE CLIENT
// ==========================================

const getCompanyGoogleClient = async (companyId) => {
  const connection = await GoogleSheetConnection.findOne({
    companyId,
    status: "connected",
  }).select("+refreshTokenEncrypted");

  if (!connection) {
    throw new Error(
      "This spreadsheet is not publicly accessible. Please connect your Google account or make the sheet public."
    );
  }

  const refreshToken = decryptToken(connection.refreshTokenEncrypted);
  const oauth2Client = getGoogleOAuthClient();

  oauth2Client.setCredentials({
    refresh_token: refreshToken,
  });

  return oauth2Client;
};

// ==========================================
// EXTRACT SPREADSHEET ID
// ==========================================

const extractSpreadsheetId = (url) => {
  try {
    const parsedUrl = new URL(url);

    if (
      parsedUrl.protocol !== "https:" ||
      parsedUrl.hostname !== "docs.google.com" ||
      !parsedUrl.pathname.startsWith("/spreadsheets/d/")
    ) {
      return null;
    }

    const match = parsedUrl.pathname.match(
      /^\/spreadsheets\/d\/([a-zA-Z0-9_-]+)(?:\/|$)/
    );

    return match ? match[1] : null;
  } catch {
    return null;
  }
};

// ==========================================
// CSV PARSER
// ==========================================

const parseCSV = (csvText) => {
  const rows = [];
  let row = [];
  let value = "";
  let insideQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const char = csvText[i];
    const nextChar = csvText[i + 1];

    if (char === '"' && insideQuotes && nextChar === '"') {
      value += '"';
      i++;
    } else if (char === '"') {
      insideQuotes = !insideQuotes;
    } else if (char === "," && !insideQuotes) {
      row.push(value);
      value = "";
    } else if (
      (char === "\n" || char === "\r") &&
      !insideQuotes
    ) {
      if (char === "\r" && nextChar === "\n") {
        i++;
      }

      row.push(value);

      if (row.some((cell) => String(cell).trim() !== "")) {
        rows.push(row);
      }

      row = [];
      value = "";
    } else {
      value += char;
    }
  }

  row.push(value);

  if (row.some((cell) => String(cell).trim() !== "")) {
    rows.push(row);
  }

  if (rows.length > 0 && rows[0][0]) {
    rows[0][0] = String(rows[0][0]).replace(/^\uFEFF/, "");
  }

  return rows;
};

// ==========================================
// PUBLIC GOOGLE SHEET ACCESS
// ==========================================

const getPublicSheetRows = async (spreadsheetId, sheetName) => {
  const csvUrl =
    `https://docs.google.com/spreadsheets/d/${spreadsheetId}/gviz/tq` +
    `?tqx=out:csv&sheet=${encodeURIComponent(sheetName)}`;

  const response = await fetch(csvUrl, {
    method: "GET",
    redirect: "follow",
    signal: AbortSignal.timeout(20000),
    headers: {
      Accept: "text/csv,text/plain",
    },
  });

  if (!response.ok) {
    throw new Error(
      `Public Google Sheet request failed (${response.status}).`
    );
  }

  const contentType = response.headers.get("content-type") || "";
  const text = await response.text();

  if (
    !text.trim() ||
    text.trim().startsWith("<!DOCTYPE") ||
    text.trim().startsWith("<html") ||
    contentType.includes("text/html")
  ) {
    throw new Error(
      "Google Sheet is not publicly accessible or the requested tab was not found."
    );
  }

  return parseCSV(text);
};

// ==========================================
// GET SHEET ROWS: PUBLIC FIRST, OAUTH FALLBACK
// ==========================================

const getSheetRows = async (savedSheet, companyId) => {
  try {
    return await getPublicSheetRows(
      savedSheet.spreadsheetId,
      savedSheet.sheetName
    );
  } catch (publicError) {
    console.log(
      "Public Sheet access unavailable. Trying Google OAuth..."
    );

    try {
      const oauth2Client = await getCompanyGoogleClient(companyId);

      const sheetsApi = google.sheets({
        version: "v4",
        auth: oauth2Client,
      });

      const range =
        `'${savedSheet.sheetName.replace(/'/g, "''")}'!A:ZZ`;

      const response = await sheetsApi.spreadsheets.values.get({
        spreadsheetId: savedSheet.spreadsheetId,
        range,
      });

      return response.data.values || [];
    } catch (oauthError) {
      console.error("Public Sheet Error:", publicError.message);
      console.error("OAuth Sheet Error:", oauthError.message);

      throw new Error(
        "Unable to access this Google Sheet. Make it public with Viewer access or connect the Google Account that has permission to view it."
      );
    }
  }
};

// ==========================================
// HEADER HELPERS
// ==========================================

// Every column gets a unique label.
// This handles blank and duplicate column headers.

const getHeaderInfo = (headerRow = []) => {
  const usedLabels = new Set();

  return headerRow.map((value, index) => {
    const rawHeader = String(value ?? "").trim();
    let label = rawHeader || `(Blank header ${index + 1})`;

    if (usedLabels.has(label)) {
      let suffix = 2;

      while (usedLabels.has(`${label} (${suffix})`)) {
        suffix++;
      }

      label = `${label} (${suffix})`;
    }

    usedLabels.add(label);

    return {
      label,
      rawHeader,
      index,
      normalized: normalizeHeader(label),
    };
  });
};

const normalizeHeader = (value) =>
  String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const findSelectedHeader = (headerInfo, selectedLabels, aliases) => {
  return headerInfo.find(
    (header) =>
      selectedLabels.has(header.label) &&
      aliases.includes(normalizeHeader(header.rawHeader))
  );
};

// ==========================================
// ADD GOOGLE SHEET
// ==========================================

const addGoogleSheet = async (req, res) => {
  try {
    if (!checkSalesManager(req, res)) return;

    const { spreadsheetUrl, sheetName } = req.body;

    if (
      typeof spreadsheetUrl !== "string" ||
      typeof sheetName !== "string" ||
      !spreadsheetUrl.trim() ||
      !sheetName.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Google Sheet URL and tab name are required.",
      });
    }

    const cleanUrl = spreadsheetUrl.trim();
    const cleanSheetName = sheetName.trim();
    const spreadsheetId = extractSpreadsheetId(cleanUrl);

    if (!spreadsheetId) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid Google Sheets URL.",
      });
    }

    let accessMethod = "public";

    try {
      await getPublicSheetRows(spreadsheetId, cleanSheetName);
    } catch (publicError) {
      const oauth2Client = await getCompanyGoogleClient(
        req.user.companyId
      );

      const sheetsApi = google.sheets({
        version: "v4",
        auth: oauth2Client,
      });

      const spreadsheetResponse = await sheetsApi.spreadsheets.get({
        spreadsheetId,
        fields: "spreadsheetId,properties.title,sheets.properties",
      });

      const availableTabs = spreadsheetResponse.data.sheets || [];

      const tabExists = availableTabs.some(
        (tab) => tab.properties.title === cleanSheetName
      );

      if (!tabExists) {
        return res.status(400).json({
          success: false,
          message: `Tab "${cleanSheetName}" does not exist in this spreadsheet.`,
          availableTabs: availableTabs.map(
            (tab) => tab.properties.title
          ),
        });
      }

      accessMethod = "oauth";
    }

    const savedSheet = await GoogleSheet.findOneAndUpdate(
      {
        companyId: req.user.companyId,
        spreadsheetId,
        sheetName: cleanSheetName,
      },
      {
        $set: {
          addedBy: req.user.userId,
          spreadsheetUrl: cleanUrl,
          status: "active",
        },
      },
      {
        upsert: true,
        returnDocument: "after",
        runValidators: true,
        setDefaultsOnInsert: true,
      }
    );

    return res.status(201).json({
      success: true,
      message: "Google Sheet added successfully.",
      accessMethod,
      sheet: savedSheet,
    });
  } catch (error) {
    console.error("Add Google Sheet error:", error);

    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "This Google Sheet and tab are already added.",
      });
    }

    if (error.code === 403 || error.code === 404) {
      return res.status(403).json({
        success: false,
        message:
          "The connected Google account does not have access to this spreadsheet. Please check its sharing permissions.",
      });
    }

    return res.status(500).json({
      success: false,
      message: error.message || "Unable to add Google Sheet.",
    });
  }
};

// ==========================================
// GET SAVED GOOGLE SHEETS
// ==========================================

const getGoogleSheets = async (req, res) => {
  try {
    if (!checkSalesManager(req, res)) return;


    const sheets = await GoogleSheet.find({
  companyId: req.user.companyId,
  status: "active",
}).sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: sheets.length,
      sheets,
    });
  } catch (error) {
    console.error("Get Google Sheets error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch Google Sheets.",
    });
  }
};

// ==========================================
// PREVIEW GOOGLE SHEET - HEADERS ONLY
// ==========================================

const previewGoogleSheet = async (req, res) => {
  try {
    if (!checkSalesManager(req, res)) return;

    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid Google Sheet ID.",
      });
    }

    const savedSheet = await GoogleSheet.findOne({
      _id: id,
      companyId: req.user.companyId,
      status: "active",
    });

    if (!savedSheet) {
      return res.status(404).json({
        success: false,
        message: "Google Sheet not found.",
      });
    }

    const rows = await getSheetRows(savedSheet, req.user.companyId);

    if (rows.length === 0) {
      return res.status(200).json({
        success: true,
        message: "This spreadsheet tab is empty.",
        headers: [],
        totalRows: 0,
      });
    }

    const headerInfo = getHeaderInfo(rows[0]);

    return res.status(200).json({
      success: true,
      message: "Google Sheet columns fetched successfully.",
      headers: headerInfo.map((header) => header.label),
      totalRows: Math.max(rows.length - 1, 0),
    });
  } catch (error) {
    console.error("Google Sheet preview error:", error);

    return res.status(500).json({
      success: false,
      message: error.message || "Unable to read Google Sheet data.",
    });
  }
};

// ==========================================
// IMPORT HELPERS
// ==========================================

const getCellValue = (row, index) =>
  String(row[index] ?? "").trim();

const normalizePhone = (value) =>
  String(value || "").replace(/\D/g, "");

const normalizeEmail = (value) => {
  const email = String(value || "").trim().toLowerCase();
  return email || null;
};

// ==========================================
// IMPORT SELECTED LEADS
// Frontend sends only: { selectedColumns: [] }
// No manual field mapping required.
// ==========================================

const importGoogleSheetLeads = async (req, res) => {
  try {
    if (!checkSalesManager(req, res)) return;

    const { id } = req.params;
    const { selectedColumns } = req.body || {};

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid Google Sheet ID.",
      });
    }

    if (!Array.isArray(selectedColumns) || selectedColumns.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Please select columns to import.",
      });
    }

    const savedSheet = await GoogleSheet.findOne({
      _id: id,
      companyId: req.user.companyId,
      status: "active",
    });

    if (!savedSheet) {
      return res.status(404).json({
        success: false,
        message: "Google Sheet not found.",
      });
    }

    const rows = await getSheetRows(savedSheet, req.user.companyId);

    if (rows.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Google Sheet is empty.",
      });
    }

    const headerInfo = getHeaderInfo(rows[0]);

    const selected = [
      ...new Set(
        selectedColumns
          .filter((column) => typeof column === "string")
          .map((column) => column.trim())
          .filter(Boolean)
      ),
    ];

    const selectedSet = new Set(selected);
    const validLabels = new Set(
      headerInfo.map((header) => header.label)
    );

    if (selected.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Please select valid columns.",
      });
    }

    const invalidColumns = selected.filter(
      (column) => !validLabels.has(column)
    );

    if (invalidColumns.length > 0) {
      return res.status(400).json({
        success: false,
        message:
          "Selected columns do not match the current Google Sheet. Please refresh the column list.",
        invalidColumns,
      });
    }

    // Automatically identify common Name and Phone headers.

    const nameHeader = findSelectedHeader(headerInfo, selectedSet, [
      "fullname",
      "name",
      "leadname",
      "contactname",
      "customername",
      "personname",
    ]);

    const phoneHeader = findSelectedHeader(headerInfo, selectedSet, [
      "phonenumber",
      "phone",
      "mobile",
      "mobilenumber",
      "contactnumber",
      "whatsappnumber",
      "telephone",
    ]);

    if (!nameHeader || !phoneHeader) {
      return res.status(400).json({
        success: false,
        message:
          "Please select the Name and Phone columns. Supported headers include full_name/name and phone_number/phone/mobile.",
      });
    }

    const emailHeader = findSelectedHeader(headerInfo, selectedSet, [
      "email",
      "emailaddress",
      "emailid",
    ]);

    const cityHeader = findSelectedHeader(headerInfo, selectedSet, [
      "city",
      "location",
    ]);

    const batchId = crypto.randomUUID();
    const importTime = new Date();

    if (rows.length < 2) {
      savedSheet.latestImportBatchId = batchId;
      savedSheet.latestImportedAt = importTime;
      savedSheet.lastSyncedAt = importTime;

      await savedSheet.save();

      return res.status(200).json({
        success: true,
        message: "No leads found. Latest import batch is empty.",
        batchId,
        imported: 0,
        duplicates: 0,
        skipped: 0,
        totalRows: 0,
      });
    }

    let imported = 0;
    let duplicates = 0;
    let skipped = 0;

    for (let rowIndex = 1; rowIndex < rows.length; rowIndex++) {
      const row = rows[rowIndex];
      const leadData = {};

      // Store all selected source columns.

      headerInfo.forEach((header) => {
        if (selectedSet.has(header.label)) {
          leadData[header.label] = getCellValue(
            row,
            header.index
          );
        }
      });

      const fullName = getCellValue(row, nameHeader.index);
      const phone = getCellValue(row, phoneHeader.index);

      const email = emailHeader
        ? getCellValue(row, emailHeader.index)
        : "";

      const city = cityHeader
        ? getCellValue(row, cityHeader.index)
        : "";

      // Standard CRM fields for existing dashboard compatibility.

      leadData.full_name = fullName;
      leadData.phone_number = phone;
      leadData.email = email;
      leadData.city = city;

      const hasAnySelectedValue = headerInfo.some(
        (header) =>
          selectedSet.has(header.label) &&
          leadData[header.label]
      );

      if (!hasAnySelectedValue || !fullName || !phone) {
        skipped++;
        continue;
      }

      if (/\b(dummy|test)\b/i.test(fullName)) {
        skipped++;
        continue;
      }

      const normalizedPhone = normalizePhone(phone);
      const normalizedEmail = normalizeEmail(email);

      if (!normalizedPhone) {
        skipped++;
        continue;
      }

      // Fingerprint based on selected source row values.

      const fingerprint = crypto
        .createHash("sha256")
        .update(
          JSON.stringify(
            headerInfo
              .filter((header) => selectedSet.has(header.label))
              .map((header) => getCellValue(row, header.index))
          )
        )
        .digest("hex");

      const sourceRowId = `fingerprint:${fingerprint}`;

      // Company-specific duplicate check.

      const duplicateConditions = [{ normalizedPhone }];

      if (normalizedEmail) {
        duplicateConditions.push({ normalizedEmail });
      }

      const existingLead = await Lead.findOne({
        companyId: req.user.companyId,
        $or: duplicateConditions,
      }).select("_id");

      if (existingLead) {
        duplicates++;
        continue;
      }

      try {
        await Lead.create({
          companyId: req.user.companyId,
          googleSheetId: savedSheet._id,
          sourceRowId,
          importBatchId: batchId,
          importedAt: importTime,
          leadData,
          normalizedPhone,
          normalizedEmail,
        });

        imported++;
      } catch (createError) {
        if (createError.code === 11000) {
          duplicates++;
          continue;
        }

        throw createError;
      }
    }

    // Preserve latest import batch behavior.

    savedSheet.latestImportBatchId = batchId;
    savedSheet.latestImportedAt = importTime;
    savedSheet.lastSyncedAt = importTime;

    await savedSheet.save();

    return res.status(200).json({
      success: true,
      message: "Google Sheet import completed successfully.",
      batchId,
      imported,
      duplicates,
      skipped,
      totalRows: rows.length - 1,
    });
  } catch (error) {
    console.error("Import Google Sheet Leads Error:", error);

    return res.status(500).json({
      success: false,
      message:
        error.message || "Unable to import Google Sheet leads.",
    });
  }
};

const removeGoogleSheet = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        message: "Invalid Google Sheet ID.",
      });
    }

    const sheet = await GoogleSheet.findOne({
      _id: id,
      companyId: req.user.companyId,
      status: "active",
    });

    if (!sheet) {
      return res.status(404).json({
        message: "Google Sheet not found or already removed.",
      });
    }

    // Soft delete: connection inactive, imported leads untouched
    sheet.status = "inactive";
    await sheet.save();

    return res.status(200).json({
      message: "Google Sheet connection removed successfully. Imported leads are safe.",
    });
  } catch (error) {
    console.error("Remove Google Sheet Error:", error);

    return res.status(500).json({
      message: "Unable to remove Google Sheet.",
    });
  }
};

// ==========================================
// EXPORTS
// ==========================================

module.exports = {
  addGoogleSheet,
  getGoogleSheets,
  previewGoogleSheet,
  importGoogleSheetLeads,
  removeGoogleSheet,
};