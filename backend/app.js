
const session = require("express-session");
const express = require("express");
const cors = require("cors");

const googleSheetRoutes = require("./routes/googleSheetRoutes");
const leadRoutes = require("./routes/leadRoutes");

const authRoutes = require("./routes/authRoutes");
const companyRoutes = require("./routes/companyRoutes");
const userRoutes = require("./routes/userRoutes");
const salesTargetRoutes = require("./routes/salesTargetRoutes");
const dashboardRoutes = require("./routes/dashboardRoutes");

const app = express();

// ==========================================
// ALLOWED FRONTEND ORIGINS
// ==========================================

const allowedOrigins = [
  "http://localhost:5173",
  "http://localhost:5174",
  "https://lead-management-crm-five.vercel.app",
];

// ==========================================
// CORS CONFIGURATION
// ==========================================

app.use(
  cors({
    origin: function (origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      return callback(new Error("Not allowed by CORS"));
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

// ==========================================
// BODY PARSER
// ==========================================

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ==========================================
// BACKEND HEALTH CHECK
// ==========================================

app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "Lead Management CRM API is running",
  });
});

// ==========================================
// SESSION CONFIGURATION
// ==========================================

app.use(
  session({
    name: "crm.sid",
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 10 * 60 * 1000,
    },
  })
);

// ==========================================
// API ROUTES
// ==========================================

app.use("/api/auth", authRoutes);

app.use("/api/companies", companyRoutes);

app.use("/api/users", userRoutes);

// GOOGLE SHEETS ROUTES
app.use("/api/google-sheets/sheets", googleSheetRoutes);

// LEAD ROUTES
app.use("/api/leads", leadRoutes);

// SALES TARGET ROUTES
app.use("/api/sales-targets", salesTargetRoutes);

// DASHBOARD ROUTES
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/companies", require("./routes/companyRoutes"));
app.use("/api/leads", require("./routes/leadRoutes"));


// ==========================================
// EXPORT APP
// ==========================================

module.exports = app;
