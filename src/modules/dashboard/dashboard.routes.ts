import { Router } from "express";
import CollectionRequest from "../../models/CollectionRequest.js";
import Payment from "../../models/Payment.js";
import { requireAuth, requireRole } from "../../middlewares/auth.middleware.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { listAuthUsers } from "../../utils/helpers.js";

export const dashboardRouter = Router();
dashboardRouter.use(requireAuth);

const monthKey = { $dateToString: { format: "%Y-%m", date: "$createdAt" } };

async function statusCounts(match: Record<string, unknown>) {
  const rows = await CollectionRequest.aggregate([
    { $match: match },
    { $group: { _id: "$status", count: { $sum: 1 } } },
  ]);
  const out: Record<string, number> = {};
  rows.forEach((r) => (out[String(r._id)] = Number(r.count)));
  return out;
}

async function monthlyRequests(match: Record<string, unknown>) {
  return CollectionRequest.aggregate([
    { $match: match },
    { $group: { _id: monthKey, count: { $sum: 1 } } },
    { $sort: { _id: 1 } },
    { $limit: 12 },
  ]);
}

async function categoryDistribution(match: Record<string, unknown>) {
  return CollectionRequest.aggregate([
    { $match: match },
    { $unwind: "$items" },
    {
      $group: {
        _id: "$items.categoryName",
        actualWeight: { $sum: { $ifNull: ["$items.actualWeight", 0] } },
        estimatedWeight: { $sum: "$items.estimatedWeight" },
        recyclable: { $sum: { $ifNull: ["$items.recyclableWeight", 0] } },
        nonRecyclable: { $sum: { $ifNull: ["$items.nonRecyclableWeight", 0] } },
      },
    },
    { $sort: { actualWeight: -1 } },
  ]);
}

async function weightTotals(match: Record<string, unknown>) {
  const [row] = await CollectionRequest.aggregate([
    { $match: match },
    { $unwind: "$items" },
    {
      $group: {
        _id: null,
        collected: { $sum: { $ifNull: ["$items.actualWeight", "$items.estimatedWeight"] } },
        actualCollected: { $sum: { $ifNull: ["$items.actualWeight", 0] } },
        recycled: { $sum: { $ifNull: ["$items.recyclableWeight", 0] } },
        nonRecycled: { $sum: { $ifNull: ["$items.nonRecyclableWeight", 0] } },
      },
    },
  ]);
  return row || { collected: 0, actualCollected: 0, recycled: 0, nonRecycled: 0 };
}

dashboardRouter.get("/customer", requireRole("CUSTOMER"), asyncHandler(async (req, res) => {
  const match = { customerId: req.user!.id };
  const [statuses, weights, revenue, monthly, recent] = await Promise.all([
    statusCounts(match),
    weightTotals(match),
    Payment.aggregate([{ $match: { customerId: req.user!.id, status: "PAID" } }, { $group: { _id: null, total: { $sum: "$amount" } } }]),
    monthlyRequests(match),
    CollectionRequest.find(match).sort({ createdAt: -1 }).limit(5).lean(),
  ]);
  const totalRequests = Object.values(statuses).reduce((a, b) => a + b, 0);
  res.json({
    success: true,
    data: {
      totalRequests,
      pendingRequests: statuses.REQUESTED || 0,
      scheduledPickups: statuses.SCHEDULED || 0,
      completedCollections: statuses.COMPLETED || 0,
      totalWasteCollected: Math.round((weights.actualCollected || weights.collected || 0) * 100) / 100,
      totalAmountPaid: Math.round((revenue[0]?.total || 0) * 100) / 100,
      statusCounts: statuses,
      monthlyRequests: monthly,
      recentRequests: recent,
    },
  });
}));

dashboardRouter.get("/operator", requireRole("OPERATOR"), asyncHandler(async (req, res) => {
  const match = { operatorId: req.user!.id };
  const [statuses, weights, monthly, categories, recent] = await Promise.all([
    statusCounts(match),
    weightTotals(match),
    monthlyRequests(match),
    categoryDistribution(match),
    CollectionRequest.find(match).sort({ createdAt: -1 }).limit(5).lean(),
  ]);
  const total = Object.values(statuses).reduce((a, b) => a + b, 0);
  res.json({
    success: true,
    data: {
      totalAssigned: total,
      newAssigned: statuses.APPROVED || 0,
      scheduledPickups: statuses.SCHEDULED || 0,
      collectedRequests: (statuses.COLLECTED || 0) + (statuses.AWAITING_PAYMENT || 0),
      completedRequests: statuses.COMPLETED || 0,
      totalCollectedWeight: Math.round((weights.actualCollected || 0) * 100) / 100,
      totalRecycledWeight: Math.round((weights.recycled || 0) * 100) / 100,
      statusCounts: statuses,
      monthlyRequests: monthly,
      categoryDistribution: categories,
      recentRequests: recent,
    },
  });
}));

dashboardRouter.get("/admin", requireRole("ADMIN"), asyncHandler(async (_req, res) => {
  const [customers, operators, statuses, weights, revenueRows, monthly, monthlyRevenue, categories] = await Promise.all([
    listAuthUsers({ role: "CUSTOMER" }),
    listAuthUsers({ role: "OPERATOR" }),
    statusCounts({}),
    weightTotals({}),
    Payment.aggregate([{ $match: { status: "PAID" } }, { $group: { _id: null, total: { $sum: "$amount" } } }]),
    monthlyRequests({}),
    Payment.aggregate([
      { $match: { status: "PAID" } },
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: { $ifNull: ["$paidAt", "$createdAt"] } } }, total: { $sum: "$amount" } } },
      { $sort: { _id: 1 } },
      { $limit: 12 },
    ]),
    categoryDistribution({}),
  ]);
  const areaStats = await CollectionRequest.aggregate([
    { $group: { _id: "$areaName", count: { $sum: 1 } } },
    { $sort: { count: -1 } },
    { $limit: 10 },
  ]);
  const centerStats = await CollectionRequest.aggregate([
    { $unwind: "$items" },
    { $match: { "items.recyclingCenterName": { $nin: ["", null] } } },
    { $group: { _id: "$items.recyclingCenterName", recyclable: { $sum: { $ifNull: ["$items.recyclableWeight", 0] } }, count: { $sum: 1 } } },
    { $sort: { recyclable: -1 } },
    { $limit: 10 },
  ]);
  const totalRequests = Object.values(statuses).reduce((a, b) => a + b, 0);
  res.json({
    success: true,
    data: {
      totalCustomers: customers.length,
      totalOperators: operators.length,
      totalRequests,
      pendingRequests: statuses.REQUESTED || 0,
      scheduledPickups: statuses.SCHEDULED || 0,
      completedRequests: statuses.COMPLETED || 0,
      totalWasteCollected: Math.round((weights.actualCollected || 0) * 100) / 100,
      totalRecycledWaste: Math.round((weights.recycled || 0) * 100) / 100,
      totalNonRecycledWaste: Math.round((weights.nonRecycled || 0) * 100) / 100,
      totalRevenue: Math.round((revenueRows[0]?.total || 0) * 100) / 100,
      statusCounts: statuses,
      monthlyRequests: monthly,
      monthlyRevenue,
      categoryDistribution: categories,
      recycledVsNonRecycled: [
        { name: "Recycled", value: Math.round((weights.recycled || 0) * 100) / 100 },
        { name: "Non-recycled", value: Math.round((weights.nonRecycled || 0) * 100) / 100 },
      ],
      statusDistribution: Object.entries(statuses).map(([name, value]) => ({ name, value })),
      areaStats,
      centerStats,
    },
  });
}));
