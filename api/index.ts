// Vercel serverless entrypoint. vercel.json rewrites every path to this file.
// Local development uses src/server.ts instead (which calls listen()).
import app from "../src/app";
// NOTE: do not import src/types/express.d here — it is type-only and emits no JS,
// so a runtime import crashes the Vercel function (FUNCTION_INVOCATION_FAILED).
// Global Express types are picked up via tsconfig `include` instead.

export default app;
