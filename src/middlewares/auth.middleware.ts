import type { NextFunction, Request, Response } from "express";
import { fromNodeHeaders } from "better-auth/node";
import { auth } from "../auth/auth.js";
import { verifyBridgeToken, type BridgeUser } from "../auth/token.js";
import { forbidden, unauthorized } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { findAuthUser } from "../utils/helpers.js";

function normalizeSessionUser(u: Record<string, unknown>): BridgeUser {
  return {
    id: String(u.id || u._id || ""),
    email: String(u.email || ""),
    name: (u.name as string) || undefined,
    role: String(u.role || "CUSTOMER"),
    phone: (u.phone as string | null) || null,
    image: (u.image as string | null) || null,
    status: String(u.status || "ACTIVE"),
  };
}

/** Resolve the caller from (1) Bearer JWT bridge token, else (2) Better Auth session cookie. */
export async function resolveUser(req: Request): Promise<BridgeUser | null> {
  const header = req.headers.authorization || "";
  const bearer = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (bearer) {
    const user = await verifyBridgeToken(bearer); // throws ApiError 401 if invalid
    // Re-check fresh status/role from DB so deactivation/role changes apply immediately.
    try {
      const fresh = await findAuthUser(user.id, user.email);
      if (fresh) {
        if (fresh.status === "INACTIVE") throw forbidden("This account has been deactivated. Contact the administrator.");
        user.role = String(fresh.role || user.role);
        user.name = String(fresh.name || user.name || "");
        user.phone = (fresh.phone as string) || null;
        user.image = (fresh.image as string) || null;
        user.status = String(fresh.status || "ACTIVE");
      }
    } catch (e) {
      if ((e as { status?: number })?.status === 403) throw e;
      /* DB hiccup: fall back to token claims */
    }
    return user;
  }
  try {
    const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers as never) });
    if (session?.user) {
      const u = normalizeSessionUser(session.user as unknown as Record<string, unknown>);
      if (u.status === "INACTIVE") throw forbidden("This account has been deactivated. Contact the administrator.");
      return u;
    }
  } catch (e) {
    if ((e as { status?: number })?.status === 403) throw e;
    /* no session */
  }
  return null;
}

export const requireAuth = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  const user = await resolveUser(req);
  if (!user || !user.id) throw unauthorized();
  req.user = user;
  next();
});

/** Cookie-session only (used to mint the Bearer bridge token). */
export const requireSession = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  try {
    const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers as never) });
    if (!session?.user) throw unauthorized("No active session. Please sign in again.");
    const u = normalizeSessionUser(session.user as unknown as Record<string, unknown>);
    if (u.status === "INACTIVE") throw forbidden("This account has been deactivated.");
    req.user = u;
    next();
  } catch (e) {
    if ((e as { status?: number })?.status) throw e;
    throw unauthorized("No active session. Please sign in again.");
  }
});

export const optionalAuth = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  try {
    const user = await resolveUser(req);
    if (user) req.user = user;
  } catch {
    /* anonymous is fine */
  }
  next();
});

export const requireRole =
  (...roles: string[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(unauthorized());
    if (!roles.includes(req.user.role)) return next(forbidden("This area is not available for your role."));
    next();
  };
