
import "dotenv/config";

import express from "express";
import cors from "cors";
import passport from "passport";

import { DBConnection, pool } from "./config/database";
import { initializePassportStrategies } from "./config/passport";

// Database table services
import { createUserTable } from "./services/userServices";
import { createAccomodationTable } from "./services/accomodationServices";
import { createRoomsTable } from "./services/roomServices";
import { createBookingTable } from "./services/bookingServices";
import { createNotificationTable } from "./services/notificationServices";
import { createReviewTable } from "./services/reviewServices";
import { createFavouriteTable } from "./services/favouriteServices";

// API routes
import userRouter from "./routes/userRoutes";
import accomodationRouter from "./routes/accomodationsRoutes";
import roomRouter from "./routes/roomRoutes";
import bookingRouter from "./routes/bookingRoutes";
import paymentRouter from "./routes/paymentRoutes";
import OAuthRouter from "./routes/authRoutes";
import notificationRouter from "./routes/notificationRoutes";
import reviewRouter from "./routes/reviewRoutes";
import favouriteRouter from "./routes/favouritesRoutes";
import contactRouter from "./routes/contactRoutes";

const app = express();

const PORT = Number(process.env.PORT || 7000);

// --------------------------------------------------
// CORS CONFIGURATION
// --------------------------------------------------

function parseOrigins(value: string | undefined): string[] {
  return (value || "")
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean);
}

const allowedOrigins = new Set([
  ...parseOrigins(process.env.FRONTEND_URL),
  ...parseOrigins(process.env.CORS_ORIGINS),

  // Existing deployed frontend
  "https://eco-heaven-1me6.vercel.app",
  "https://eco-heaven.vercel.app",

  // Local development
  "http://localhost:5173",
  "http://127.0.0.1:5173",
]);

const corsOptions: cors.CorsOptions = {
  origin: (origin, callback) => {
    // Requests without an Origin header include health checks
    // and server-to-server requests.
    if (!origin) {
      return callback(null, true);
    }

    const normalizedOrigin = origin.trim().replace(/\/+$/, "");

    if (allowedOrigins.has(normalizedOrigin)) {
      return callback(null, true);
    }

    console.error("CORS rejected origin:", normalizedOrigin);

    return callback(
      new Error(`Origin ${normalizedOrigin} is not allowed by CORS`)
    );
  },

  methods: [
    "GET",
    "POST",
    "PUT",
    "PATCH",
    "DELETE",
    "OPTIONS",
  ],

  allowedHeaders: [
    "Content-Type",
    "Authorization",
  ],

  credentials: true,

  optionsSuccessStatus: 204,
};

// --------------------------------------------------
// GLOBAL MIDDLEWARE
// --------------------------------------------------

app.use(cors(corsOptions));

app.use(express.json({ limit: "10mb" }));

app.use(
  express.urlencoded({
    extended: true,
    limit: "10mb",
  })
);

app.use(passport.initialize());

// --------------------------------------------------
// PASSPORT / GOOGLE AUTHENTICATION
// --------------------------------------------------

initializePassportStrategies();

// --------------------------------------------------
// HEALTH CHECK
// --------------------------------------------------

app.get("/api/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");

    res.status(200).json({
      success: true,
      message: "WildHaven API is running.",
      database: "connected",
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Health check database error:", error);

    res.status(503).json({
      success: false,
      message: "API is running but database is unavailable.",
      database: "disconnected",
      timestamp: new Date().toISOString(),
    });
  }
});

// --------------------------------------------------
// API ROUTES
// --------------------------------------------------

app.use("/api/users", userRouter);

app.use("/api/accommodations", accomodationRouter);

app.use("/api", roomRouter);

app.use("/api", bookingRouter);

app.use("/api/payments", paymentRouter);

app.use("/api/auth", OAuthRouter);

app.use("/api/notifications", notificationRouter);

app.use("/api", reviewRouter);

app.use("/api", favouriteRouter);

app.use("/api/contact", contactRouter);

// --------------------------------------------------
// NOT FOUND HANDLER
// --------------------------------------------------

app.use((_req, res) => {
  res.status(404).json({
    success: false,
    message: "The requested API endpoint does not exist.",
  });
});

// --------------------------------------------------
// GLOBAL ERROR HANDLER
// --------------------------------------------------

app.use(
  (
    error: any,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    console.error("Express error:", error);

    if (error?.message?.includes("CORS")) {
      res.status(403).json({
        success: false,
        message: error.message,
      });
      return;
    }

    if (error?.name === "MulterError") {
      res.status(400).json({
        success: false,
        message: error.message,
      });
      return;
    }

    res.status(error?.status || 500).json({
      success: false,
      message:
        error?.message || "An unexpected server error occurred.",
    });
  }
);

// --------------------------------------------------
// DATABASE INITIALIZATION
// --------------------------------------------------

async function initializeDatabase(): Promise<void> {
  console.log("Initializing WildHaven database...");

  await DBConnection();

  // Parent tables must be created before dependent tables.
  await createUserTable();

  await createAccomodationTable();

  await createRoomsTable();

  await createBookingTable();

  await createNotificationTable();

  await createReviewTable();

  await createFavouriteTable();

  console.log("All WildHaven database tables initialized.");
}

// --------------------------------------------------
// START SERVER
// --------------------------------------------------

async function startServer(): Promise<void> {
  // Start listening before database initialization.
  // This prevents a database startup failure from immediately
  // terminating the Render web service.
  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log("----------------------------------");
    console.log("WILDHAVEN BACKEND STARTED");
    console.log(`Port: ${PORT}`);
    console.log(`Environment: ${process.env.NODE_ENV || "development"}`);
    console.log("Health: /api/health");
    console.log("----------------------------------");
  });

  server.on("error", (error) => {
    console.error("HTTP server error:", error);
  });

  try {
    await initializeDatabase();
  } catch (error) {
    console.error("----------------------------------");
    console.error("WILDHAVEN DATABASE INITIALIZATION FAILED");
    console.error(error);
    console.error("The HTTP server is still running.");
    console.error("Check DATABASE_URL and Neon connectivity.");
    console.error("----------------------------------");
  }
}

void startServer();

export default app;
