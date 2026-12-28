import type { NextFunction, Request, Response } from "express";
import { ApiError } from "../utils/ApiError.js";
import { env } from "../config/env.js";

export function notFoundApi(_req: Request, res: Response) {
  res.status(404).json({ success: false, message: "API route not found" });
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ApiError) {
    return res.status(err.status).json({ success: false, message: err.message });
  }
  const e = err as { name?: string; code?: number; message?: string; issues?: unknown[] };
  if (e?.name === "ZodError") {
    const msg = (e.issues as { message: string }[] | undefined)?.map((i) => i.message).join(", ") || "Validation failed";
    return res.status(400).json({ success: false, message: msg });
  }
  if (e?.code === 11000) {
    return res.status(409).json({ success: false, message: "A record with the same unique value already exists." });
  }
  console.error("[api error]", err);
  const message = env.isProd ? "Something went wrong. Please try again." : e?.message || "Internal server error";
  return res.status(500).json({ success: false, message });
}

/** Best-effort in-memory limiter (per serverless instance). Protects AI/upload/token endpoints. */
export function rateLimit(max = 60, windowMs = 60_000) {
  const hits = new Map<string, { count: number; reset: number }>();
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip}:${req.path}`;
    const now = Date.now();
    const cur = hits.get(key);
    if (!cur || cur.reset < now) hits.set(key, { count: 1, reset: now + windowMs });
    else if (++cur.count > max) return res.status(429).json({ success: false, message: "Too many requests. Please wait a moment and try again." });
    next();
  };
}
