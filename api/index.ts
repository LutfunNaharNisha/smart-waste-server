// Vercel serverless entrypoint. vercel.json rewrites every path to this file.
// Local development uses src/server.ts instead (which calls listen()).
//
// The app is loaded lazily inside the handler so that any startup failure is
// reported as a readable JSON error instead of an opaque
// FUNCTION_INVOCATION_FAILED from the platform. (A static import of
// src/types/express.d previously crashed every invocation: it is type-only
// and emits no JS.)
type Handler = (req: unknown, res: unknown) => unknown;

let cachedApp: Handler | null = null;
let bootError: { name: string; message: string; stack: string } | null = null;

export default async function handler(req: unknown, res: unknown) {
  if (!cachedApp && !bootError) {
    try {
      const mod = (await import("../src/app.js")) as unknown as { default?: Handler } & Handler;
      cachedApp = (mod.default || mod) as Handler;
    } catch (e) {
      const err = e as Error;
      bootError = {
        name: err?.name || "Error",
        message: err?.message || String(e),
        stack: (err?.stack || "").split("\n").slice(0, 6).join("\n"),
      };
      console.error("[boot] failed to load app:", e);
    }
  }

  if (bootError) {
    const r = res as {
      statusCode: number;
      setHeader: (k: string, v: string) => void;
      end: (body: string) => void;
    };
    r.statusCode = 500;
    r.setHeader("content-type", "application/json");
    r.end(
      JSON.stringify({
        success: false,
        error: "BOOT_ERROR",
        name: bootError.name,
        message: bootError.message,
        stack: bootError.stack,
        env: {
          mongoUriSet: Boolean(process.env.MONGODB_URI),
          mongoUriHasPlaceholder: /[<>]/.test(process.env.MONGODB_URI || ""),
          authSecretSet: Boolean(process.env.BETTER_AUTH_SECRET),
          node: process.version,
          vercelEnv: process.env.VERCEL_ENV || null,
          vercelRegion: process.env.VERCEL_REGION || null,
        },
      })
    );
    return;
  }

  return cachedApp!(req, res);
}
