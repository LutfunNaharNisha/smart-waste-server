import express from "express";
import cors from "cors";
import { toNodeHandler } from "better-auth/node";
import { auth } from "./auth/auth.js";
import { connectDb, ensureMongoClient, getLastDbError } from "./config/db.js";
import { env, isVercelPreviewOrigin } from "./config/env.js";
import { errorHandler, notFoundApi } from "./middlewares/error.middleware.js";
import { categoriesRouter, areasRouter, centersRouter } from "./modules/catalog/catalog.routes.js";
import { requestsRouter } from "./modules/requests/requests.routes.js";
import { paymentsRouter, stripeWebhookHandler } from "./modules/payments/payments.routes.js";
import { usersRouter } from "./modules/users/users.routes.js";
import { notificationsRouter } from "./modules/notifications/notifications.routes.js";
import { dashboardRouter } from "./modules/dashboard/dashboard.routes.js";
import { aiRouter } from "./modules/ai/ai.routes.js";
import { uploadsRouter } from "./modules/uploads/uploads.routes.js";
import { sessionRouter } from "./modules/session/session.routes.js";
import { setupRouter } from "./modules/setup/setup.routes.js";
import mongoose from "mongoose";

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);

// ── CORS: exact configured frontend origin(s), localhost, and any *.vercel.app
// preview deployment. Never "*" with credentials. ─────────────────────────────
const allowedOrigins = new Set([
  env.clientUrl,
  ...env.trustedOrigins.filter((o) => o.startsWith("http") && !o.includes("*")),
]);
app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin) return cb(null, true); // curl / server-to-server / same-origin proxy
      if (allowedOrigins.has(origin) || isVercelPreviewOrigin(origin)) return cb(null, true);
      return cb(null, false);
    },
    credentials: true,
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

// ── Better Auth must be mounted BEFORE express.json() (it reads the raw body). ──
app.all("/api/auth/*", async (req, res, next) => {
  try {
    await ensureMongoClient();
    await connectDb();
    return toNodeHandler(auth)(req, res);
  } catch (e) {
    return next(e);
  }
});

// ── Stripe webhook needs the raw body for signature verification. ─────────────
app.post("/api/payments/webhook", express.raw({ type: "application/json" }), stripeWebhookHandler);

app.use(express.json({ limit: "12mb" }));
app.use(express.urlencoded({ extended: true, limit: "12mb" }));

// ── Health ────────────────────────────────────────────────────────────────────
app.get("/api/health", async (_req, res) => {
  // Await one connection attempt so the response can report the real outcome
  // (serverless instances are short-lived; fire-and-forget state would be lost).
  if (mongoose.connection.readyState !== 1) {
    try { await connectDb(); } catch { /* reported via databaseError below */ }
  }
  res.json({
    success: true,
    service: "ecocycle-api",
    status: "ok",
    database:
      mongoose.connection.readyState === 1 ? "connected" : getLastDbError() ? "error" : "connecting",
    ...(mongoose.connection.readyState === 1 ? {} : { databaseError: getLastDbError() }),
    env: {
      // Presence only (never values) so misconfiguration is diagnosable from outside.
      MONGODB_URI: Boolean(process.env.MONGODB_URI),
      MONGODB_URL: Boolean(process.env.MONGODB_URL),
      MONGO_URI: Boolean(process.env.MONGO_URI),
      BETTER_AUTH_SECRET: Boolean(process.env.BETTER_AUTH_SECRET),
      BETTERAUTH_SECRET: Boolean(process.env.BETTERAUTH_SECRET),
      AUTH_SECRET: Boolean(process.env.AUTH_SECRET),
      BETTER_AUTH_URL: Boolean(process.env.BETTER_AUTH_URL),
      CLIENT_URL: Boolean(process.env.CLIENT_URL),
      FRONTEND_URL: Boolean(process.env.FRONTEND_URL),
      STRIPE_SECRET_KEY: Boolean(process.env.STRIPE_SECRET_KEY),
      GEMINI_API_KEY: Boolean(process.env.GEMINI_API_KEY),
      IMAGEBB_API_KEY: Boolean(process.env.IMAGEBB_API_KEY),
      GOOGLE_CLIENT_ID: Boolean(process.env.GOOGLE_CLIENT_ID),
      NODE_ENV: process.env.NODE_ENV || null,
    },
    authBaseUrlConfigured: Boolean(env.authUrl || env.clientUrl),
    googleEnabled: Boolean(env.googleClientId && env.googleClientSecret),
    paymentsConfigured: Boolean(env.stripeSecretKey),
    aiConfigured: Boolean(env.geminiApiKey),
    imageUploadConfigured: Boolean(env.imagebbApiKey),
    timestamp: new Date().toISOString(),
  });
});
app.get("/", (_req, res) => {
  res.json({ success: true, service: "EcoCycle API", health: "/api/health" });
});

// ── Ensure DB connection for app routes (serverless-friendly, cached) ────────
app.use("/api", async (_req, _res, next) => {
  try {
    await connectDb();
    next();
  } catch (e) {
    next(e);
  }
});

// ── Routes ────────────────────────────────────────────────────────────────────
app.use("/api/session", sessionRouter); // Bearer-token bridge (cookie session -> JWT)
app.use("/api/setup", setupRouter);
app.use("/api/categories", categoriesRouter);
app.use("/api/areas", areasRouter);
app.use("/api/recycling-centers", centersRouter);
app.use("/api/requests", requestsRouter);
app.use("/api/payments", paymentsRouter);
app.use("/api/users", usersRouter);
app.use("/api/notifications", notificationsRouter);
app.use("/api/dashboard", dashboardRouter);
app.use("/api/ai", aiRouter);
app.use("/api/uploads", uploadsRouter);

app.use("/api/*", notFoundApi);
app.use(errorHandler);

export default app;
