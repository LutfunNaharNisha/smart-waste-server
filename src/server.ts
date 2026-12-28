import path from "node:path";
import { fileURLToPath } from "node:url";
import app from "./app.js";
import { connectDb } from "./config/db.js";
import { env } from "./config/env.js";

// Local / long-running servers only. On Vercel the function handler (api/index.ts) is used.
async function main() {
  if (!env.mongoUri) {
    console.warn("[warn] MONGODB_URI is not set — auth and data routes will fail until .env is configured (see .env.example).");
  } else {
    await connectDb()
      .then(() => console.log("[db] MongoDB connected"))
      .catch((e) => console.error("[db] connection failed:", (e as Error)?.message));
  }
  app.listen(env.port, () => {
    console.log(`[ecocycle-api] listening on http://localhost:${env.port} (NODE_ENV=${env.nodeEnv})`);
  });
}

const isMainModule = Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMainModule) {
  void main();
}

export default app;
