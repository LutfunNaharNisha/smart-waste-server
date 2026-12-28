import { Router } from "express";
import Notification from "../../models/Notification.js";
import { requireAuth } from "../../middlewares/auth.middleware.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { notFound } from "../../utils/ApiError.js";

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

notificationsRouter.get("/", asyncHandler(async (req, res) => {
  const limit = Math.min(100, Number(req.query.limit || 30));
  const data = await Notification.find({ userId: req.user!.id }).sort({ createdAt: -1 }).limit(limit).lean();
  const unread = await Notification.countDocuments({ userId: req.user!.id, isRead: false });
  res.json({ success: true, data, unread });
}));

notificationsRouter.patch("/read-all", asyncHandler(async (req, res) => {
  await Notification.updateMany({ userId: req.user!.id, isRead: false }, { isRead: true });
  res.json({ success: true });
}));

notificationsRouter.patch("/:id/read", asyncHandler(async (req, res) => {
  const updated = await Notification.findOneAndUpdate(
    { _id: req.params.id, userId: req.user!.id },
    { isRead: true },
    { new: true }
  );
  if (!updated) throw notFound("Notification not found");
  res.json({ success: true, data: updated });
}));
