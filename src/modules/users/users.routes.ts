import { Router } from "express";
import { z } from "zod";
import { fromNodeHeaders } from "better-auth/node";
import { auth } from "../../auth/auth.js";
import { requireAuth, requireRole } from "../../middlewares/auth.middleware.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { ApiError, badRequest, conflict, notFound } from "../../utils/ApiError.js";
import { findAuthUser, listAuthUsers, updateAuthUser, idVariants, authUserCollection } from "../../utils/helpers.js";
import CollectionRequest from "../../models/CollectionRequest.js";

export const usersRouter = Router();

// ── Current user profile ──────────────────────────────────────────────────────
usersRouter.get("/me", requireAuth, asyncHandler(async (req, res) => {
  const fresh = await findAuthUser(req.user!.id, req.user!.email);
  const data = fresh
    ? {
        id: String((fresh as never as { _id: unknown })._id || req.user!.id),
        name: fresh.name, email: fresh.email, phone: fresh.phone || null,
        image: fresh.image || null, role: fresh.role || req.user!.role,
        status: fresh.status || "ACTIVE", emailVerified: fresh.emailVerified,
        createdAt: fresh.createdAt,
      }
    : req.user;
  res.json({ success: true, data });
}));

const profileSchema = z.object({
  name: z.string().min(2).optional(),
  phone: z.string().min(6).optional(),
  image: z.string().url().or(z.literal("")).optional(),
});
// Never accept role/status/email changes here — role changes are admin-only, by design.
usersRouter.patch("/me", requireAuth, validate(profileSchema), asyncHandler(async (req, res) => {
  const b = req.body as { name?: string; phone?: string; image?: string };
  if (b.name !== undefined || b.phone !== undefined || b.image !== undefined) {
    let updated = false;
    try {
      await auth.api.updateUser({
        headers: fromNodeHeaders(req.headers as never),
        body: { name: b.name, phone: b.phone, image: b.image || undefined },
      });
      updated = true;
    } catch {
      updated = await updateAuthUser(req.user!.id, { name: b.name, phone: b.phone, image: b.image || null });
    }
    if (!updated) {
      const ok = await updateAuthUser(req.user!.id, { name: b.name, phone: b.phone, image: b.image || null });
      if (!ok) throw new ApiError(500, "Could not update profile. Please try again.");
    }
  }
  const fresh = await findAuthUser(req.user!.id, req.user!.email);
  res.json({
    success: true,
    data: fresh
      ? { id: req.user!.id, name: fresh.name, email: fresh.email, phone: fresh.phone || null, image: fresh.image || null, role: fresh.role, status: fresh.status }
      : req.user,
  });
}));

// ── Admin: operators ──────────────────────────────────────────────────────────
const adminOnly = [requireAuth, requireRole("ADMIN")] as const;

usersRouter.get("/admin/operators", ...adminOnly, asyncHandler(async (_req, res) => {
  const operators = await listAuthUsers({ role: "OPERATOR" });
  const enriched = await Promise.all(
    operators.map(async (op) => ({
      ...op,
      assignedCount: await CollectionRequest.countDocuments({ operatorId: op.id }),
      completedCount: await CollectionRequest.countDocuments({ operatorId: op.id, status: "COMPLETED" }),
      collectedCount: await CollectionRequest.countDocuments({ operatorId: op.id, status: { $in: ["COLLECTED", "AWAITING_PAYMENT", "PAID", "COMPLETED"] } }),
    }))
  );
  res.json({ success: true, data: enriched });
}));

const createOperatorSchema = z.object({
  name: z.string().min(2, "Full name is required"),
  email: z.string().email("Valid email is required"),
  phone: z.string().min(6, "Phone number is required"),
  password: z.string().min(6, "Temporary password must be at least 6 characters"),
});

usersRouter.post("/admin/operators", ...adminOnly, validate(createOperatorSchema), asyncHandler(async (req, res) => {
  const b = req.body as z.infer<typeof createOperatorSchema>;
  const existing = await findAuthUser(undefined, b.email);
  if (existing) throw conflict("An account with this email already exists.");
  let createdId = "";
  try {
    const result = await auth.api.signUpEmail({
      body: { name: b.name, email: b.email.toLowerCase(), password: b.password, phone: b.phone },
    });
    createdId = String((result.user as { id: string }).id);
  } catch (e) {
    const msg = (e as Error)?.message || "";
    if (/exist|already|duplicate/i.test(msg)) throw conflict("An account with this email already exists.");
    throw badRequest(msg || "Could not create operator account.");
  }
  // Server-side promotion — the only path that can set OPERATOR role.
  await updateAuthUser(createdId, { role: "OPERATOR", status: "ACTIVE", phone: b.phone });
  const fresh = await findAuthUser(createdId, b.email);
  res.status(201).json({
    success: true,
    data: fresh
      ? { id: createdId, name: fresh.name, email: fresh.email, phone: fresh.phone, role: "OPERATOR", status: "ACTIVE" }
      : { id: createdId, name: b.name, email: b.email, phone: b.phone, role: "OPERATOR", status: "ACTIVE" },
  });
}));

usersRouter.get("/admin/operators/:id", ...adminOnly, asyncHandler(async (req, res) => {
  const op = await findAuthUser(req.params.id);
  if (!op || op.role !== "OPERATOR") throw notFound("Operator not found");
  const [assigned, completed] = await Promise.all([
    CollectionRequest.countDocuments({ operatorId: req.params.id }),
    CollectionRequest.countDocuments({ operatorId: req.params.id, status: "COMPLETED" }),
  ]);
  res.json({
    success: true,
    data: { id: req.params.id, name: op.name, email: op.email, phone: op.phone || null, image: op.image || null, role: op.role, status: op.status, assignedCount: assigned, completedCount: completed, createdAt: op.createdAt },
  });
}));

const updateOperatorSchema = z.object({
  name: z.string().min(2).optional(),
  phone: z.string().min(6).optional(),
  image: z.string().url().or(z.literal("")).optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
});

usersRouter.patch("/admin/operators/:id", ...adminOnly, validate(updateOperatorSchema), asyncHandler(async (req, res) => {
  const op = await findAuthUser(req.params.id);
  if (!op || op.role !== "OPERATOR") throw notFound("Operator not found");
  const b = req.body as z.infer<typeof updateOperatorSchema>;
  const fields: Record<string, unknown> = {};
  if (b.name !== undefined) fields.name = b.name;
  if (b.phone !== undefined) fields.phone = b.phone;
  if (b.image !== undefined) fields.image = b.image || null;
  if (b.status !== undefined) fields.status = b.status;
  await updateAuthUser(req.params.id, fields);
  const fresh = await findAuthUser(req.params.id);
  res.json({ success: true, data: fresh ? { id: req.params.id, name: fresh.name, email: fresh.email, phone: fresh.phone, image: fresh.image, role: fresh.role, status: fresh.status } : null });
}));

usersRouter.delete("/admin/operators/:id", ...adminOnly, asyncHandler(async (req, res) => {
  const op = await findAuthUser(req.params.id);
  if (!op || op.role !== "OPERATOR") throw notFound("Operator not found");
  const used = await CollectionRequest.countDocuments({ operatorId: req.params.id });
  if (used > 0) throw conflict("This operator has collection records. Deactivate the account instead of deleting it.");
  const col = await authUserCollection();
  for (const v of idVariants(req.params.id)) {
    await col.deleteOne({ _id: v } as never);
  }
  res.json({ success: true, message: "Operator deleted" });
}));

// Admin: customer list (read-only directory)
usersRouter.get("/admin/customers", ...adminOnly, asyncHandler(async (_req, res) => {
  res.json({ success: true, data: await listAuthUsers({ role: "CUSTOMER" }) });
}));
