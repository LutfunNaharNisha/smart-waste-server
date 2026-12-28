import app from "./app";
import { connectDb } from "./config/db";
import { env } from "./config/env";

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

if (require.main === module) {
  void main();
}

export default app;
