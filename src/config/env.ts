import dotenv from "dotenv";
dotenv.config();

const splitList = (v?: string) =>
  (v || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

export const isProd = process.env.NODE_ENV === "production";

export const env = {
  port: Number(process.env.PORT || 5000),
  nodeEnv: process.env.NODE_ENV || "development",
  isProd,
  mongoUri: process.env.MONGODB_URI || process.env.MONGODB_URL || process.env.MONGO_URI || "",
  mongoDbName: process.env.MONGODB_DB_NAME || "smart-waste",
  // Optional: comma-separated DNS servers for SRV resolution, e.g. "8.8.8.8,1.1.1.1".
  // Some home/ISP routers refuse SRV queries (querySrv ECONNREFUSED) — set this locally only.
  mongoDnsServers: splitList(process.env.MONGODB_DNS_SERVERS),

  authSecret:
    process.env.BETTER_AUTH_SECRET ||
    process.env.BETTERAUTH_SECRET ||
    process.env.AUTH_SECRET ||
    "dev-only-secret-change-in-production-0123456789abcdef",
  authUrl: process.env.BETTER_AUTH_URL || "",
  clientUrl: (process.env.CLIENT_URL || process.env.FRONTEND_URL || "http://localhost:3000").replace(/\/$/, ""),
  // Explicit origins + sensible localhost defaults. Vercel previews are matched by regex in CORS / wildcard string here.
  trustedOrigins: Array.from(
    new Set([
      ...splitList(process.env.CLIENT_URL),
      ...splitList(process.env.FRONTEND_URL),
      ...splitList(process.env.BETTER_AUTH_TRUSTED_ORIGINS),
      ...(process.env.BETTER_AUTH_URL ? [process.env.BETTER_AUTH_URL.replace(/\/$/, "")] : []),
      "http://localhost:3000",
      "https://*.vercel.app",
    ])
  ),
  cookieDomain: process.env.COOKIE_DOMAIN || undefined,

  googleClientId: process.env.GOOGLE_CLIENT_ID || "",
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || "",

  stripeSecretKey: process.env.STRIPE_SECRET_KEY || "",
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET || "",
  stripeCurrency: (process.env.STRIPE_CURRENCY || "bdt").toLowerCase(),

  geminiApiKey: process.env.GEMINI_API_KEY || "",
  geminiModel: process.env.GEMINI_MODEL || "gemini-2.5-flash",

  imagebbApiKey: process.env.IMAGEBB_API_KEY || process.env.NEXT_PUBLIC_IMAGEBB_API_KEY || "",

  setupSecret: process.env.SETUP_SECRET || "",
  adminName: process.env.ADMIN_NAME || "Platform Admin",
  adminEmail: process.env.ADMIN_EMAIL || "",
  adminPassword: process.env.ADMIN_PASSWORD || "",
};

export function isVercelPreviewOrigin(origin?: string) {
  if (!origin) return false;
  try {
    const u = new URL(origin);
    return u.hostname.endsWith(".vercel.app") || u.hostname === "localhost" || u.hostname === "127.0.0.1";
  } catch {
    return false;
  }
}
