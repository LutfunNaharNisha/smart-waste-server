import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../../middlewares/auth.middleware.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { ApiError, badRequest } from "../../utils/ApiError.js";
import { env } from "../../config/env.js";
import { rateLimit } from "../../middlewares/error.middleware.js";

const schema = z.object({
  // base64 string, with or without a data: URL prefix
  image: z.string().min(10, "Image data is required"),
  name: z.string().max(120).default("ecocycle-upload"),
});

const ALLOWED = ["image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif"];

export const uploadsRouter = Router();
uploadsRouter.post("/imagebb", requireAuth, rateLimit(20, 60_000), validate(schema), asyncHandler(async (req, res) => {
  if (!env.imagebbApiKey) throw new ApiError(503, "Image upload is not configured yet (IMAGEBB_API_KEY is missing on the server). You can paste an image URL instead.");
  const body = req.body as z.infer<typeof schema>;
  let mime = "image/png";
  let data = body.image;
  const match = /^data:([^;]+);base64,(.*)$/s.exec(body.image);
  if (match) {
    mime = match[1];
    data = match[2];
  } else if (body.image.startsWith("http")) {
    throw badRequest("Please upload a file instead of an external URL.");
  }
  data = data.replace(/\s+/g, "");
  if (!ALLOWED.includes(mime.toLowerCase())) throw badRequest("Only PNG, JPEG, WEBP or GIF images are allowed.");
  const bytes = Math.floor((data.length * 3) / 4);
  if (bytes > 32 * 1024 * 1024) throw badRequest("Image must be 32 MB or smaller.");
  if (!/^[A-Za-z0-9+/=]+$/.test(data)) throw badRequest("Invalid image data.");

  const form = new FormData();
  form.append("image", data);
  form.append("name", body.name || "ecocycle-upload");
  const upstream = await fetch(`https://api.imgbb.com/1/upload?key=${encodeURIComponent(env.imagebbApiKey)}`, {
    method: "POST",
    body: form,
  });
  const json = (await upstream.json().catch(() => null)) as {
    success?: boolean;
    data?: { url?: string; display_url?: string; delete_url?: string; thumb?: { url?: string } };
    error?: { message?: string };
  } | null;
  if (!upstream.ok || !json?.success || !json.data?.url) {
    throw new ApiError(502, json?.error?.message || "Image hosting rejected the upload. Please try another image.");
  }
  res.status(201).json({
    success: true,
    data: { url: json.data.url, displayUrl: json.data.display_url || json.data.url, deleteUrl: json.data.delete_url || "", thumb: json.data.thumb?.url || "" },
  });
}));
