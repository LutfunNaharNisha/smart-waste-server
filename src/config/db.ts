import mongoose from "mongoose";
import { MongoClient } from "mongodb";
import dns from "node:dns";
import { env } from "./env.js";

// Optional DNS override for networks whose resolver refuses MongoDB SRV queries
// (symptom: `querySrv ECONNREFUSED _mongodb._tcp.<cluster>...`). Local dev only —
// never applied on Vercel, whose resolver handles SRV correctly.
if (env.mongoDnsServers.length && !process.env.VERCEL) {
  try {
    dns.setServers(env.mongoDnsServers);
  } catch {
    console.warn("[db] Could not apply MONGODB_DNS_SERVERS — continuing with the system resolver.");
  }
}

// Shared native client (used by Better Auth MongoDB adapter). Cached for serverless reuse.
let mongoClientPromise: Promise<MongoClient> | null = null;

/** Fail fast with an actionable message instead of a cryptic DNS/connection error. */
export function assertMongoUriConfigured(): string {
  if (!env.mongoUri) {
    throw new Error(
      "MONGODB_URI is not set. Copy .env.example to .env and paste your MongoDB Atlas connection string (Atlas → your cluster → Connect → Drivers)."
    );
  }
  if (/[<>]/.test(env.mongoUri)) {
    throw new Error(
      "MONGODB_URI still contains a placeholder such as <cluster> or <password>. Replace the whole host segment — everything between '@' and the '/' before the database name — with your real Atlas cluster host, e.g. cluster0.abc12.mongodb.net (Atlas → your cluster → Connect → Drivers shows the full string)."
    );
  }
  try {
    // eslint-disable-next-line no-new
    new URL(env.mongoUri);
  } catch {
    throw new Error("MONGODB_URI is not a valid connection string. Expected something like mongodb+srv://<user>:<password>@<cluster-host>/smart-waste?retryWrites=true&w=majority");
  }
  return env.mongoUri;
}

export function getMongoClient(): MongoClient {
  if (!globalThis.__ecoMongoClient) {
    let uri: string;
    try {
      uri = assertMongoUriConfigured();
    } catch (e) {
      // Never crash function startup (which would 500 even / and /api/health).
      // Fall back to a dummy client; real connections fail cleanly via
      // ensureMongoClient's assertion until MONGODB_URI is fixed in env vars.
      console.error(`[db] ${(e as Error).message} Using a placeholder client so the API can still start.`);
      uri = "mongodb://127.0.0.1:27017/smart-waste";
    }
    globalThis.__ecoMongoClient = new MongoClient(uri, {
      maxPoolSize: 10,
      minPoolSize: 0,
    });
  }
  return globalThis.__ecoMongoClient;
}

export async function ensureMongoClient(): Promise<MongoClient> {
  assertMongoUriConfigured();
  const client = getMongoClient();
  await client.connect();
  return client;
}

// Mongoose (app data) — cached connection promise across warm serverless invocations.
let mongoosePromise: Promise<typeof mongoose> | null = null;
let lastDbError: string | null = null;
export function getLastDbError(): string | null {
  return lastDbError;
}

export async function connectDb(): Promise<void> {
  if (!env.mongoUri) {
    if (env.isProd) console.error("[db] MONGODB_URI is not set — API will fail until it is configured.");
    return;
  }
  assertMongoUriConfigured();
  if (mongoose.connection.readyState === 1) return;
  if (!mongoosePromise) {
    mongoosePromise = mongoose.connect(env.mongoUri, {
      dbName: env.mongoDbName,
      maxPoolSize: 10,
      minPoolSize: 0,
      serverSelectionTimeoutMS: 15000,
    });
  }
  try {
    await mongoosePromise;
    lastDbError = null;
  } catch (e) {
    mongoosePromise = null;
    lastDbError = (e as Error)?.message?.slice(0, 400) || String(e).slice(0, 400);
    console.error("[db] connection failed:", lastDbError);
    throw e;
  }
}

declare global {
  // eslint-disable-next-line no-var
  var __ecoMongoClient: MongoClient | undefined;
}
