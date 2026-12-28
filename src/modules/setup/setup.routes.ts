import { Router } from "express";
import { z } from "zod";
import { auth } from "../../auth/auth.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { ApiError, conflict, forbidden } from "../../utils/ApiError.js";
import { env } from "../../config/env.js";
import { findAuthUser, listAuthUsers, updateAuthUser } from "../../utils/helpers.js";

/**
 * One-time first-admin bootstrap.
 * POST /api/setup/first-admin  { setupSecret, name?, email?, password? }
 * Only works while NO admin exists, and only with SETUP_SECRET.
 * Prefer the `npm run create-admin` script locally; this endpoint exists so the
 * very first production admin can be created without shell access.
 */
export const setupRouter = Router();

const schema = z.object({
  setupSecret: z.string().min(1),
  name: z.string().min(2).optional(),
  email: z.string().email().optional(),
  password: z.string().min(6).optional(),
});

setupRouter.post("/first-admin", validate(schema), asyncHandler(async (req, res) => {
  if (!env.setupSecret || req.body.setupSecret !== env.setupSecret) throw forbidden("Invalid setup secret.");
  const admins = await listAuthUsers({ role: "ADMIN" });
  if (admins.length > 0) throw conflict("An admin account already exists. Use the admin dashboard to manage users.");
  const name = req.body.name || env.adminName;
  const email = (req.body.email || env.adminEmail).toLowerCase();
  const password = req.body.password || env.adminPassword;
  if (!email || !password) throw new ApiError(400, "Admin email/password not provided (set ADMIN_EMAIL / ADMIN_PASSWORD or pass them in the body).");
  const existing = await findAuthUser(undefined, email);
  let id: string;
  if (existing) {
    id = String((existing as never as { _id: unknown })._id);
  } else {
    const result = await auth.api.signUpEmail({ body: { name, email, password } });
    id = String((result.user as { id: string }).id);
  }
  await updateAuthUser(id, { role: "ADMIN", status: "ACTIVE", name });
  res.status(201).json({ success: true, message: "Admin account created. Sign in with this email and password.", data: { id, email, role: "ADMIN" } });
}));

setupRouter.get("/status", asyncHandler(async (_req, res) => {
  let hasAdmin = false;
  try {
    hasAdmin = (await listAuthUsers({ role: "ADMIN" })).length > 0;
  } catch { /* db not ready */ }
  res.json({
    success: true,
    data: {
      hasAdmin,
      googleEnabled: Boolean(env.googleClientId && env.googleClientSecret),
      paymentsConfigured: Boolean(env.stripeSecretKey),
      geminiConfigured: Boolean(env.geminiApiKey),
      imageUploadConfigured: Boolean(env.imagebbApiKey),
    },
  });
}));
