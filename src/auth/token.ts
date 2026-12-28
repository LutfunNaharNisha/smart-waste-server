import { SignJWT, jwtVerify } from "jose";
import { env } from "../config/env.js";
import { unauthorized } from "../utils/ApiError.js";

export interface BridgeUser {
  id: string;
  email: string;
  name?: string;
  role: string;
  phone?: string | null;
  image?: string | null;
  status?: string;
}

/**
 * Short-lived JWT bridge.
 * Flow: browser logs in with Better Auth (cookie) -> calls GET /api/session/token
 * with credentials (same-origin through the frontend proxy) -> receives a 1h JWT ->
 * sends `Authorization: Bearer <token>` to every protected Express route.
 * Signed with BETTER_AUTH_SECRET and verified on each request, so the live site
 * does not depend solely on cross-site cookies.
 */
const secret = () => new TextEncoder().encode(env.authSecret);

export async function issueBridgeToken(user: BridgeUser) {
  const token = await new SignJWT({
    email: user.email,
    name: user.name || "",
    role: user.role,
    status: user.status || "ACTIVE",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(secret());
  return { token, expiresIn: 60 * 60 };
}

export async function verifyBridgeToken(token: string): Promise<BridgeUser> {
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    if (!payload.sub) throw unauthorized("Invalid token");
    return {
      id: String(payload.sub),
      email: String(payload.email || ""),
      name: (payload.name as string) || undefined,
      role: String(payload.role || "CUSTOMER"),
      status: String(payload.status || "ACTIVE"),
    };
  } catch (e) {
    if (e instanceof Error && (e as { status?: number }).status === 401) throw e;
    throw unauthorized("Invalid or expired token. Please sign in again.");
  }
}
