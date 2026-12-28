import { Router } from "express";
import { z } from "zod";
import Category from "../../models/Category.js";
import ServiceArea from "../../models/ServiceArea.js";
import RecyclingCenter from "../../models/RecyclingCenter.js";
import CollectionRequest from "../../models/CollectionRequest.js";
import { requireAuth, requireRole } from "../../middlewares/auth.middleware.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { ApiError, badRequest, forbidden, notFound } from "../../utils/ApiError.js";
import { findAuthUser, generateRequestNumber, isObjectId, notify, notifyAdmins, pagedResponse, pagination, round2 } from "../../utils/helpers.js";

export const requestsRouter = Router();
requestsRouter.use(requireAuth);

const timeSlots = ["08:00 AM – 10:00 AM", "10:00 AM – 12:00 PM", "12:00 PM – 02:00 PM", "02:00 PM – 04:00 PM", "04:00 PM – 06:00 PM", "06:00 PM – 08:00 PM"];

function assertAccess(req: { user?: { role: string; id: string } }, doc: { customerId: string; operatorId?: string | null }) {
  const u = req.user!;
  if (u.role === "ADMIN") return;
  if (u.role === "CUSTOMER" && doc.customerId === u.id) return;
  if (u.role === "OPERATOR" && doc.operatorId === u.id) return;
  throw forbidden("This collection request is not available to you.");
}

function scopeFilter(req: { user?: { role: string; id: string } }) {
  const u = req.user!;
  if (u.role === "ADMIN") return {};
  if (u.role === "OPERATOR") return { operatorId: u.id };
  return { customerId: u.id };
}

// ── List (search / filter / sort / pagination) ────────────────────────────────
requestsRouter.get("/", asyncHandler(async (req, res) => {
  const { page, limit, skip } = pagination(req.query as never);
  const filter: Record<string, unknown> = { ...scopeFilter(req) };
  if (req.query.status) filter.status = String(req.query.status);
  if (req.query.paymentStatus) filter.paymentStatus = String(req.query.paymentStatus);
  if (req.params) void 0;
  if (req.query.search) {
    const rx = new RegExp(String(req.query.search).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.$or = [{ requestNumber: rx }, { customerName: rx }, { customerEmail: rx }];
  }
  const sort: Record<string, 1 | -1> = (req.query.sort as string) === "oldest" ? { createdAt: 1 } : { createdAt: -1 };
  const [data, total] = await Promise.all([
    CollectionRequest.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    CollectionRequest.countDocuments(filter),
  ]);
  res.json({ success: true, ...pagedResponse(data, total, page, limit) });
}));

// ── Create (customer) ─────────────────────────────────────────────────────────
const createSchema = z.object({
  items: z.array(z.object({
    categoryId: z.string(),
    estimatedWeight: z.coerce.number().positive("Estimated weight must be above 0"),
    description: z.string().default(""),
    image: z.string().url().or(z.literal("")).default(""),
  })).min(1, "Select at least one waste category"),
  pickupAddress: z.string().min(5, "Pickup address is required"),
  areaId: z.string(),
  preferredDate: z.string().min(1, "Preferred pickup date is required"),
  preferredTimeSlot: z.string().min(1, "Preferred time slot is required"),
  instructions: z.string().default(""),
});

requestsRouter.post("/", requireRole("CUSTOMER"), validate(createSchema), asyncHandler(async (req, res) => {
  const b = req.body as z.infer<typeof createSchema>;
  if (!isObjectId(b.areaId)) throw badRequest("Please select a valid service area");
  const area = await ServiceArea.findById(b.areaId);
  if (!area || !area.isActive) throw badRequest("Selected service area is not available for pickup");

  const items = [];
  let estimatedFee = 0;
  for (const it of b.items) {
    if (!isObjectId(it.categoryId)) throw badRequest("Invalid waste category selected");
    const cat = await Category.findById(it.categoryId);
    if (!cat || !cat.isActive) throw badRequest(`Category "${it.categoryId}" is not available`);
    const w = Number(it.estimatedWeight);
    estimatedFee += w * cat.pricePerKg;
    items.push({
      categoryId: cat._id, categoryName: cat.name, pricePerKg: cat.pricePerKg,
      estimatedWeight: w, description: it.description || "", image: it.image || "",
    });
  }
  const requestNumber = await generateRequestNumber();
  const created = await CollectionRequest.create({
    requestNumber,
    customerId: req.user!.id, customerName: req.user!.name || "", customerEmail: req.user!.email, customerPhone: req.user!.phone || "",
    items, estimatedFee: round2(estimatedFee),
    pickupAddress: b.pickupAddress, areaId: area._id, areaName: area.name, city: area.city,
    preferredDate: new Date(b.preferredDate), preferredTimeSlot: b.preferredTimeSlot,
    instructions: b.instructions || "",
    status: "REQUESTED", paymentStatus: "UNPAID",
  });
  await notifyAdmins("New collection request", `${req.user!.name || "A customer"} submitted ${requestNumber}. Please review and assign an operator.`, {
    requestId: String(created._id), requestNumber, link: "/admin/requests",
  });
  res.status(201).json({ success: true, data: created });
}));

// ── Detail ────────────────────────────────────────────────────────────────────
requestsRouter.get("/:id", asyncHandler(async (req, res) => {
  if (!isObjectId(req.params.id)) throw notFound("Collection request not found");
  const doc = await CollectionRequest.findById(req.params.id).lean();
  if (!doc) throw notFound("Collection request not found");
  assertAccess(req, doc as never);
  res.json({ success: true, data: doc });
}));

// ── Cancel ────────────────────────────────────────────────────────────────────
const reasonSchema = z.object({ reason: z.string().default("").optional() });
requestsRouter.patch("/:id/cancel", validate(reasonSchema), asyncHandler(async (req, res) => {
  if (!isObjectId(req.params.id)) throw notFound("Collection request not found");
  const doc = await CollectionRequest.findById(req.params.id);
  if (!doc) throw notFound("Collection request not found");
  assertAccess(req, doc as never);
  const role = req.user!.role;
  const cancellable = ["REQUESTED", "APPROVED", "SCHEDULED"];
  if (role === "CUSTOMER" && !cancellable.includes(doc.status)) throw badRequest("This request can no longer be cancelled — collection has already started.");
  if (role === "ADMIN" && ["COLLECTED", "AWAITING_PAYMENT", "PAID", "COMPLETED", "REJECTED", "CANCELLED"].includes(doc.status)) throw badRequest("This request can no longer be cancelled.");
  if (role === "OPERATOR") throw forbidden("Operators cannot cancel requests.");
  doc.status = "CANCELLED";
  doc.cancellationReason = (req.body?.reason as string) || "";
  await doc.save();
  if (role === "CUSTOMER") {
    if (doc.operatorId) await notify(doc.operatorId, "Request cancelled", `${doc.requestNumber} was cancelled by the customer.`, { requestId: String(doc._id), requestNumber: doc.requestNumber, link: "/operator/requests" });
    await notifyAdmins("Request cancelled", `${doc.requestNumber} was cancelled by the customer.`, { requestId: String(doc._id), requestNumber: doc.requestNumber, link: "/admin/requests" });
  } else {
    await notify(doc.customerId, "Request cancelled", `${doc.requestNumber} was cancelled by EcoCycle support.`, { requestId: String(doc._id), requestNumber: doc.requestNumber, link: "/dashboard/requests" });
    if (doc.operatorId) await notify(doc.operatorId, "Request cancelled", `${doc.requestNumber} was cancelled by the admin.`, { requestId: String(doc._id), requestNumber: doc.requestNumber, link: "/operator/requests" });
  }
  res.json({ success: true, data: doc });
}));

// ── Admin: approve / reject / reassign ────────────────────────────────────────
const approveSchema = z.object({ operatorId: z.string().min(1, "Select an operator") });

async function loadActiveOperator(operatorId: string) {
  const op = await findAuthUser(operatorId);
  if (!op || op.role !== "OPERATOR" || op.status === "INACTIVE") throw badRequest("Selected operator is not available");
  return { id: String((op as never as { _id: unknown })._id), name: String(op.name || ""), email: String(op.email || "") };
}

requestsRouter.patch("/:id/approve", requireRole("ADMIN"), validate(approveSchema), asyncHandler(async (req, res) => {
  if (!isObjectId(req.params.id)) throw notFound("Collection request not found");
  const doc = await CollectionRequest.findById(req.params.id);
  if (!doc) throw notFound("Collection request not found");
  if (doc.status !== "REQUESTED") throw badRequest("Only a new (REQUESTED) request can be approved.");
  const op = await loadActiveOperator(req.body.operatorId);
  doc.operatorId = op.id; doc.operatorName = op.name; doc.operatorEmail = op.email; doc.status = "APPROVED";
  await doc.save();
  await notify(doc.customerId, "Request approved", `${doc.requestNumber} was approved. ${op.name} will handle your pickup.`, { requestId: String(doc._id), requestNumber: doc.requestNumber, link: "/dashboard/requests" });
  await notify(op.id, "New pickup assigned", `${doc.requestNumber} was assigned to you. Please schedule the pickup.`, { requestId: String(doc._id), requestNumber: doc.requestNumber, link: "/operator/requests" });
  res.json({ success: true, data: doc });
}));

requestsRouter.patch("/:id/reassign", requireRole("ADMIN"), validate(approveSchema), asyncHandler(async (req, res) => {
  if (!isObjectId(req.params.id)) throw notFound("Collection request not found");
  const doc = await CollectionRequest.findById(req.params.id);
  if (!doc) throw notFound("Collection request not found");
  if (!["APPROVED", "SCHEDULED", "REQUESTED"].includes(doc.status)) throw badRequest("This request can no longer be reassigned — collection has started.");
  const op = await loadActiveOperator(req.body.operatorId);
  const previous = doc.operatorId;
  doc.operatorId = op.id; doc.operatorName = op.name; doc.operatorEmail = op.email;
  if (doc.status === "REQUESTED") doc.status = "APPROVED";
  await doc.save();
  await notify(op.id, "New pickup assigned", `${doc.requestNumber} was assigned to you.`, { requestId: String(doc._id), requestNumber: doc.requestNumber, link: "/operator/requests" });
  if (previous && previous !== op.id) await notify(previous, "Pickup reassigned", `${doc.requestNumber} was reassigned to another operator.`, { requestId: String(doc._id), requestNumber: doc.requestNumber, link: "/operator/requests" });
  await notify(doc.customerId, "Operator assigned", `${op.name} has been assigned to ${doc.requestNumber}.`, { requestId: String(doc._id), requestNumber: doc.requestNumber, link: "/dashboard/requests" });
  res.json({ success: true, data: doc });
}));

const rejectSchema = z.object({ reason: z.string().min(3, "Please give a rejection reason") });
requestsRouter.patch("/:id/reject", requireRole("ADMIN"), validate(rejectSchema), asyncHandler(async (req, res) => {
  if (!isObjectId(req.params.id)) throw notFound("Collection request not found");
  const doc = await CollectionRequest.findById(req.params.id);
  if (!doc) throw notFound("Collection request not found");
  if (!["REQUESTED", "APPROVED"].includes(doc.status)) throw badRequest("This request can no longer be rejected.");
  doc.status = "REJECTED"; doc.rejectionReason = req.body.reason;
  await doc.save();
  await notify(doc.customerId, "Request rejected", `${doc.requestNumber} could not be accepted: ${req.body.reason}`, { requestId: String(doc._id), requestNumber: doc.requestNumber, link: "/dashboard/requests" });
  res.json({ success: true, data: doc });
}));

// ── Operator: schedule ────────────────────────────────────────────────────────
const scheduleSchema = z.object({
  confirmedDate: z.string().min(1, "Pickup date is required"),
  confirmedTimeSlot: z.string().min(1, "Pickup time slot is required"),
});
requestsRouter.patch("/:id/schedule", requireRole("OPERATOR"), validate(scheduleSchema), asyncHandler(async (req, res) => {
  if (!isObjectId(req.params.id)) throw notFound("Collection request not found");
  const doc = await CollectionRequest.findById(req.params.id);
  if (!doc) throw notFound("Collection request not found");
  assertAccess(req, doc as never);
  if (!["APPROVED", "SCHEDULED"].includes(doc.status)) throw badRequest("This request cannot be scheduled now.");
  doc.confirmedDate = new Date(req.body.confirmedDate);
  doc.confirmedTimeSlot = req.body.confirmedTimeSlot;
  doc.status = "SCHEDULED";
  await doc.save();
  await notify(doc.customerId, "Pickup scheduled", `Pickup for ${doc.requestNumber} is scheduled for ${req.body.confirmedDate} (${req.body.confirmedTimeSlot}).`, { requestId: String(doc._id), requestNumber: doc.requestNumber, link: "/dashboard/requests" });
  res.json({ success: true, data: doc });
}));

// ── Operator: record collection (final fee computed on the server) ───────────
const collectSchema = z.object({
  items: z.array(z.object({
    categoryId: z.string(),
    actualWeight: z.coerce.number().positive("Actual weight must be above 0"),
  })).min(1, "Record actual weight for each category"),
  collectionNotes: z.string().default(""),
  collectionProofImage: z.string().url().or(z.literal("")).default(""),
});
requestsRouter.patch("/:id/collect", requireRole("OPERATOR"), validate(collectSchema), asyncHandler(async (req, res) => {
  if (!isObjectId(req.params.id)) throw notFound("Collection request not found");
  const doc = await CollectionRequest.findById(req.params.id);
  if (!doc) throw notFound("Collection request not found");
  assertAccess(req, doc as never);
  if (!["SCHEDULED", "APPROVED"].includes(doc.status)) throw badRequest("Collection can only be recorded after scheduling.");
  const byId = new Map((req.body.items as { categoryId: string; actualWeight: number }[]).map((i) => [String(i.categoryId), Number(i.actualWeight)]));
  let finalFee = 0;
  for (const item of doc.items) {
    const actual = byId.get(String(item.categoryId));
    if (actual === undefined || !(actual > 0)) throw badRequest(`Enter the actual collected weight for ${item.categoryName}.`);
    item.actualWeight = actual;
    finalFee += actual * item.pricePerKg; // saved snapshot price — operator cannot alter it
  }
  doc.finalFee = round2(finalFee);
  doc.collectionNotes = req.body.collectionNotes || "";
  doc.collectionProofImage = req.body.collectionProofImage || "";
  doc.collectedAt = new Date();
  doc.status = "AWAITING_PAYMENT";
  doc.paymentStatus = "UNPAID";
  await doc.save();
  await notify(doc.customerId, "Collection complete — payment due", `We collected your waste for ${doc.requestNumber}. Final fee: ${doc.finalFee}. Please complete payment.`, { requestId: String(doc._id), requestNumber: doc.requestNumber, link: "/dashboard/requests" });
  res.json({ success: true, data: doc });
}));

// ── Operator: recycling records ───────────────────────────────────────────────
const recyclingSchema = z.object({
  items: z.array(z.object({
    categoryId: z.string(),
    recyclableWeight: z.coerce.number().min(0),
    nonRecyclableWeight: z.coerce.number().min(0),
    recyclingCenterId: z.string().optional().or(z.literal("")),
    processingNotes: z.string().default(""),
  })).min(1),
  notes: z.string().default(""),
});
requestsRouter.post("/:id/recycling", requireRole("OPERATOR"), validate(recyclingSchema), asyncHandler(async (req, res) => {
  if (!isObjectId(req.params.id)) throw notFound("Collection request not found");
  const doc = await CollectionRequest.findById(req.params.id);
  if (!doc) throw notFound("Collection request not found");
  assertAccess(req, doc as never);
  if (doc.status !== "PAID") throw badRequest("Recycling can be recorded only after payment is verified.");
  for (const rec of req.body.items as z.infer<typeof recyclingSchema>["items"]) {
    const item = (doc.items as unknown as Record<string, unknown>[]).find((i) => String(i.categoryId) === String(rec.categoryId)) as never as {
      categoryName: string; actualWeight: number | null; recyclingCenterId: unknown; recyclingCenterName: string;
      recyclableWeight: number | null; nonRecyclableWeight: number | null; processingNotes: string; processingStatus: string;
    } | undefined;
    if (!item || item.actualWeight == null) throw badRequest("Recycling item does not match this request.");
    const sum = round2(Number(rec.recyclableWeight) + Number(rec.nonRecyclableWeight));
    if (Math.abs(sum - round2(item.actualWeight)) > 0.01) {
      throw badRequest(`For ${item.categoryName}: recyclable + non-recyclable (${sum} kg) must equal collected weight (${item.actualWeight} kg).`);
    }
    let centerName = "";
    if (rec.recyclingCenterId) {
      if (!isObjectId(rec.recyclingCenterId)) throw badRequest("Invalid recycling center");
      const center = await RecyclingCenter.findById(rec.recyclingCenterId);
      if (!center || !center.isActive) throw badRequest("Selected recycling center is not available");
      centerName = center.name;
      item.recyclingCenterId = center._id as never;
    }
    item.recyclingCenterName = centerName;
    item.recyclableWeight = Number(rec.recyclableWeight);
    item.nonRecyclableWeight = Number(rec.nonRecyclableWeight);
    item.processingNotes = rec.processingNotes || "";
    item.processingStatus = "PROCESSED";
  }
  if (req.body.notes) doc.recyclingNotes = req.body.notes;
  await doc.save();
  const allDone = (doc.items as unknown as { processingStatus: string }[]).every((i) => i.processingStatus === "PROCESSED");
  res.json({ success: true, data: doc, allProcessed: allDone, message: allDone ? "All categories processed — you can now mark this request completed." : "Recycling saved for the selected categories." });
}));

requestsRouter.patch("/:id/complete", requireRole("OPERATOR"), asyncHandler(async (req, res) => {
  if (!isObjectId(req.params.id)) throw notFound("Collection request not found");
  const doc = await CollectionRequest.findById(req.params.id);
  if (!doc) throw notFound("Collection request not found");
  assertAccess(req, doc as never);
  if (doc.status !== "PAID") throw badRequest("Only paid requests can be marked completed.");
  if (!(doc.items as unknown as { processingStatus: string }[]).every((i) => i.processingStatus === "PROCESSED")) throw badRequest("Record recycling for every category before completing this request.");
  doc.status = "COMPLETED";
  await doc.save();
  await notify(doc.customerId, "Collection completed", `${doc.requestNumber} has been fully processed and recycled. Thank you!`, { requestId: String(doc._id), requestNumber: doc.requestNumber, link: "/dashboard/requests" });
  await notifyAdmins("Collection completed", `${doc.requestNumber} was completed and recycling records were saved.`, { requestId: String(doc._id), requestNumber: doc.requestNumber, link: "/admin/requests" });
  res.json({ success: true, data: doc });
}));

export { timeSlots };
export const __internal = { ApiError };
