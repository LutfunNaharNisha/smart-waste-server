import { Router } from "express";
import { z } from "zod";
import Category from "../../models/Category.js";
import ServiceArea from "../../models/ServiceArea.js";
import RecyclingCenter from "../../models/RecyclingCenter.js";
import CollectionRequest from "../../models/CollectionRequest.js";
import { requireAuth, requireRole } from "../../middlewares/auth.middleware.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { badRequest, conflict, notFound } from "../../utils/ApiError.js";
import { isObjectId } from "../../utils/helpers.js";

const slugify = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

// ── Categories ────────────────────────────────────────────────────────────────
const categorySchema = z.object({
  name: z.string().min(2, "Category name is required"),
  description: z.string().min(5, "Description is required"),
  image: z.string().url("A valid image URL is required"),
  examples: z.array(z.string()).default([]),
  pricePerKg: z.coerce.number().min(0, "Price per kg must be 0 or more"),
  isActive: z.boolean().default(true),
});

export const categoriesRouter = Router();

categoriesRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const adminView = req.query.scope === "all" && req.headers.authorization;
    // Public listing: only active. Admins may pass ?scope=all with a token.
    let onlyActive = true;
    if (req.query.scope === "all") {
      try {
        const { resolveUser } = await import("../../middlewares/auth.middleware.js");
        const u = await resolveUser(req);
        if (u?.role === "ADMIN") onlyActive = false;
      } catch { /* public */ }
    }
    void adminView;
    const data = await Category.find(onlyActive ? { isActive: true } : {}).sort({ name: 1 }).lean();
    res.json({ success: true, data });
  })
);

const adminOnly = [requireAuth, requireRole("ADMIN")];

categoriesRouter.post("/admin", ...adminOnly, validate(categorySchema), asyncHandler(async (req, res) => {
  const b = req.body;
  const slug = slugify(b.name) || `cat-${Date.now()}`;
  const created = await Category.create({ ...b, slug });
  res.status(201).json({ success: true, data: created });
}));

categoriesRouter.patch("/admin/:id", ...adminOnly, validate(categorySchema.partial()), asyncHandler(async (req, res) => {
  if (!isObjectId(req.params.id)) throw notFound("Category not found");
  const b = req.body;
  const update = { ...b, ...(b.name ? { slug: slugify(b.name) } : {}) };
  const updated = await Category.findByIdAndUpdate(req.params.id, update, { new: true, runValidators: true });
  if (!updated) throw notFound("Category not found");
  res.json({ success: true, data: updated });
}));

categoriesRouter.delete("/admin/:id", ...adminOnly, asyncHandler(async (req, res) => {
  if (!isObjectId(req.params.id)) throw notFound("Category not found");
  const used = await CollectionRequest.exists({ "items.categoryId": req.params.id });
  if (used) throw conflict("This category is used in collection records. Deactivate it instead of deleting.");
  const deleted = await Category.findByIdAndDelete(req.params.id);
  if (!deleted) throw notFound("Category not found");
  res.json({ success: true, message: "Category deleted" });
}));

// ── Service areas ─────────────────────────────────────────────────────────────
const areaSchema = z.object({
  name: z.string().min(2, "Area name is required"),
  city: z.string().min(2, "City is required"),
  description: z.string().default(""),
  isActive: z.boolean().default(true),
});

export const areasRouter = Router();
areasRouter.get("/", asyncHandler(async (req, res) => {
  let onlyActive = true;
  if (req.query.scope === "all") {
    try {
      const { resolveUser } = await import("../../middlewares/auth.middleware.js");
      const u = await resolveUser(req);
      if (u?.role === "ADMIN") onlyActive = false;
    } catch { /* public */ }
  }
  const data = await ServiceArea.find(onlyActive ? { isActive: true } : {}).sort({ city: 1, name: 1 }).lean();
  res.json({ success: true, data });
}));
areasRouter.post("/admin", ...adminOnly, validate(areaSchema), asyncHandler(async (req, res) => {
  res.status(201).json({ success: true, data: await ServiceArea.create(req.body) });
}));
areasRouter.patch("/admin/:id", ...adminOnly, validate(areaSchema.partial()), asyncHandler(async (req, res) => {
  if (!isObjectId(req.params.id)) throw notFound("Area not found");
  const updated = await ServiceArea.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
  if (!updated) throw notFound("Area not found");
  res.json({ success: true, data: updated });
}));
areasRouter.delete("/admin/:id", ...adminOnly, asyncHandler(async (req, res) => {
  if (!isObjectId(req.params.id)) throw notFound("Area not found");
  const used = await CollectionRequest.exists({ areaId: req.params.id });
  if (used) throw conflict("This area is used in collection records. Deactivate it instead of deleting.");
  const deleted = await ServiceArea.findByIdAndDelete(req.params.id);
  if (!deleted) throw notFound("Area not found");
  res.json({ success: true, message: "Area deleted" });
}));

// ── Recycling centers ─────────────────────────────────────────────────────────
const centerSchema = z.object({
  name: z.string().min(2, "Center name is required"),
  address: z.string().default(""),
  city: z.string().default(""),
  phone: z.string().default(""),
  description: z.string().default(""),
  isActive: z.boolean().default(true),
});

export const centersRouter = Router();
centersRouter.get("/", asyncHandler(async (_req, res) => {
  const data = await RecyclingCenter.find({ isActive: true }).sort({ name: 1 }).lean();
  res.json({ success: true, data });
}));
centersRouter.get("/admin/all", ...adminOnly, asyncHandler(async (_req, res) => {
  const data = await RecyclingCenter.find({}).sort({ name: 1 }).lean();
  res.json({ success: true, data });
}));
centersRouter.post("/admin", ...adminOnly, validate(centerSchema), asyncHandler(async (req, res) => {
  res.status(201).json({ success: true, data: await RecyclingCenter.create(req.body) });
}));
centersRouter.patch("/admin/:id", ...adminOnly, validate(centerSchema.partial()), asyncHandler(async (req, res) => {
  if (!isObjectId(req.params.id)) throw notFound("Recycling center not found");
  const updated = await RecyclingCenter.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
  if (!updated) throw notFound("Recycling center not found");
  res.json({ success: true, data: updated });
}));
centersRouter.delete("/admin/:id", ...adminOnly, asyncHandler(async (req, res) => {
  if (!isObjectId(req.params.id)) throw notFound("Recycling center not found");
  const used = await CollectionRequest.exists({ "items.recyclingCenterId": req.params.id });
  if (used) throw conflict("This center is used in recycling records. Deactivate it instead of deleting.");
  const deleted = await RecyclingCenter.findByIdAndDelete(req.params.id);
  if (!deleted) throw notFound("Recycling center not found");
  res.json({ success: true, message: "Recycling center deleted" });
}));

// helper reused by other modules (kept here to avoid a cycle)
export const ensureCategory = async (id: string) => {
  if (!isObjectId(id)) throw badRequest("Invalid category");
  const c = await Category.findById(id);
  if (!c) throw notFound("Waste category not found");
  return c;
};
