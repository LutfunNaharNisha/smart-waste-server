import { Router } from "express";
import { issueBridgeToken } from "../../auth/token.js";
import { requireSession } from "../../middlewares/auth.middleware.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { env } from "../../config/env.js";

/**
 * Mints the short-lived Bearer JWT used by the frontend for API calls.
 * Route is intentionally under /api/session/* (not /api/auth/*, which Better Auth owns).
 */
export const sessionRouter = Router();
sessionRouter.get("/token", requireSession, asyncHandler(async (req, res) => {
  const { token, expiresIn } = await issueBridgeToken(req.user!);
  res.json({
    success: true,
    data: {
      token,
      expiresIn,
      user: {
        id: req.user!.id, email: req.user!.email, name: req.user!.name,
        role: req.user!.role, phone: req.user!.phone, image: req.user!.image, status: req.user!.status,
      },
      googleEnabled: Boolean(env.googleClientId && env.googleClientSecret),
    },
  });
}));
