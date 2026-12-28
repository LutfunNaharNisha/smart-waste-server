import mongoose from "mongoose";
import { ObjectId } from "mongodb";
import CollectionRequest from "../models/CollectionRequest.js";
import Notification from "../models/Notification.js";

export const round2 = (n: number) => Math.round(n * 100) / 100;

export function pagination(query: Record<string, unknown>) {
  const page = Math.max(1, parseInt(String(query.page || "1")) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(String(query.limit || "20")) || 20));
  return { page, limit, skip: (page - 1) * limit };
}

export function pagedResponse<T>(data: T[], total: number, page: number, limit: number) {
  return { data, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) };
}

export async function generateRequestNumber(): Promise<string> {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  for (let i = 0; i < 8; i++) {
    const rand = Math.floor(100000 + Math.random() * 900000);
    const num = `EC-${ymd}-${rand}`;
    const exists = await CollectionRequest.exists({ requestNumber: num });
    if (!exists) return num;
  }
  return `EC-${ymd}-${Date.now().toString().slice(-6)}`;
}

export async function notify(
  userId: string | null | undefined,
  title: string,
  message: string,
  opts: { type?: string; requestId?: string; requestNumber?: string; link?: string } = {}
) {
  if (!userId) return;
  try {
    await Notification.create({ userId: String(userId), title, message, ...opts });
  } catch {
    /* notifications must never break the main flow */
  }
}

/** Better Auth's Mongo adapter may store _id as ObjectId or string — try both. */
export function idVariants(id: string): unknown[] {
  const variants: unknown[] = [id];
  if (/^[a-f\d]{24}$/i.test(id)) variants.push(new ObjectId(id));
  return variants;
}

export async function authUserCollection() {
  const { connectDb } = await import("../config/db.js");
  await connectDb();
  return mongoose.connection.collection("user");
}

export async function findAuthUser(id?: string, email?: string) {
  const col = await authUserCollection();
  if (id) {
    for (const v of idVariants(id)) {
      const doc = await col.findOne({ _id: v } as never);
      if (doc) return doc;
    }
    const byField = await col.findOne({ id } as never).catch(() => null);
    if (byField) return byField;
  }
  if (email) return col.findOne({ email: email.toLowerCase() });
  return null;
}

export async function updateAuthUser(id: string, fields: Record<string, unknown>) {
  const col = await authUserCollection();
  for (const v of idVariants(id)) {
    const r = await col.updateOne({ _id: v } as never, { $set: { ...fields, updatedAt: new Date() } });
    if (r.matchedCount) return true;
  }
  return false;
}

export async function listAuthUsers(filter: Record<string, unknown>) {
  const col = await authUserCollection();
  const docs = await col.find(filter).sort({ createdAt: -1 }).toArray();
  return docs.map((d) => ({
    id: String((d as never as { _id: unknown })._id),
    name: d.name,
    email: d.email,
    emailVerified: d.emailVerified,
    image: d.image || null,
    phone: d.phone || null,
    role: d.role || "CUSTOMER",
    status: d.status || "ACTIVE",
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
  }));
}

export async function notifyAdmins(title: string, message: string, opts: { requestId?: string; requestNumber?: string; link?: string } = {}) {
  try {
    const admins = await listAuthUsers({ role: "ADMIN" });
    await Promise.all(admins.map((a) => notify(a.id, title, message, opts)));
  } catch {
    /* ignore */
  }
}

export const isObjectId = (v: string) => mongoose.Types.ObjectId.isValid(v);
