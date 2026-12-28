import { Router, type Request, type Response } from "express";
import Stripe from "stripe";
import { z } from "zod";
import CollectionRequest from "../../models/CollectionRequest.js";
import Payment from "../../models/Payment.js";
import { requireAuth, requireRole } from "../../middlewares/auth.middleware.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { ApiError, badRequest, forbidden, notFound } from "../../utils/ApiError.js";
import { env } from "../../config/env.js";
import { isObjectId, notify, pagedResponse, pagination, round2 } from "../../utils/helpers.js";

export const stripeConfigured = () => Boolean(env.stripeSecretKey);
let stripeClient: Stripe | null = null;
function getStripe(): Stripe {
  if (!env.stripeSecretKey) throw new ApiError(503, "Payments are not configured yet (STRIPE_SECRET_KEY is missing on the server).");
  if (!stripeClient) stripeClient = new Stripe(env.stripeSecretKey);
  return stripeClient;
}

async function fulfillPaidSession(session: Stripe.Checkout.Session, paymentDocHint?: InstanceType<typeof Payment>) {
  const requestId = session.metadata?.requestId || paymentDocHint?.requestId;
  const customerId = session.metadata?.customerId || paymentDocHint?.customerId;
  if (!requestId || !isObjectId(String(requestId))) return null;
  const reqDoc = await CollectionRequest.findById(requestId);
  if (!reqDoc) return null;
  // Idempotency: already paid for this request -> never create a second successful payment.
  const existingPaid = await Payment.findOne({ requestId: reqDoc._id, status: "PAID" });
  if (existingPaid) return existingPaid;
  const payment =
    (session.id ? await Payment.findOne({ stripeSessionId: session.id }) : null) ||
    paymentDocHint ||
    (await Payment.create({
      requestId: reqDoc._id, requestNumber: reqDoc.requestNumber, customerId: reqDoc.customerId,
      customerName: reqDoc.customerName, customerEmail: reqDoc.customerEmail,
      amount: reqDoc.finalFee ?? reqDoc.estimatedFee, currency: env.stripeCurrency,
      stripeSessionId: session.id, status: "PENDING",
    }));
  // Server-side verification only: Stripe says paid AND the amount matches the server-computed final fee.
  const expectedMinor = Math.round((reqDoc.finalFee ?? reqDoc.estimatedFee) * 100);
  const verified =
    session.payment_status === "paid" &&
    (session.amount_total == null || session.amount_total === expectedMinor) &&
    session.metadata?.requestId === String(reqDoc._id);
  if (!verified) return payment;
  payment.status = "PAID";
  payment.transactionId = typeof session.payment_intent === "string" ? session.payment_intent : session.id;
  payment.method = session.payment_method_types?.[0] || "card";
  payment.paidAt = new Date();
  if (customerId) payment.customerId = String(customerId);
  await payment.save();
  reqDoc.paymentStatus = "PAID";
  reqDoc.status = "PAID";
  await reqDoc.save();
  await notify(reqDoc.customerId, "Payment successful", `Payment for ${reqDoc.requestNumber} was verified successfully. Thank you!`, { requestId: String(reqDoc._id), requestNumber: reqDoc.requestNumber, link: "/dashboard/payments" });
  if (reqDoc.operatorId) await notify(reqDoc.operatorId, "Payment received", `Payment for ${reqDoc.requestNumber} is verified. You can now record recycling.`, { requestId: String(reqDoc._id), requestNumber: reqDoc.requestNumber, link: "/operator/recycling" });
  return payment;
}

export const paymentsRouter = Router();

// Stripe webhook — registered BEFORE express.json() in app.ts (raw body required for signature verification).
export async function stripeWebhookHandler(req: Request, res: Response) {
  if (!env.stripeWebhookSecret) return res.status(503).json({ success: false, message: "Webhook secret is not configured." });
  const stripe = getStripe();
  const sig = req.headers["stripe-signature"] as string;
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(req.body as Buffer, sig, env.stripeWebhookSecret);
  } catch {
    return res.status(400).json({ success: false, message: "Webhook signature verification failed." });
  }
  try {
    if (event.type === "checkout.session.completed") {
      await fulfillPaidSession(event.data.object as Stripe.Checkout.Session);
    }
  } catch (e) {
    console.error("[stripe webhook]", e);
    return res.status(500).json({ success: false, message: "Webhook processing failed" });
  }
  res.json({ received: true });
}

paymentsRouter.use(requireAuth);

// ── Initiate checkout ─────────────────────────────────────────────────────────
const initiateSchema = z.object({ requestId: z.string() });
paymentsRouter.post("/initiate", requireRole("CUSTOMER"), validate(initiateSchema), asyncHandler(async (req, res) => {
  if (!isObjectId(req.body.requestId)) throw notFound("Collection request not found");
  const doc = await CollectionRequest.findById(req.body.requestId);
  if (!doc) throw notFound("Collection request not found");
  if (doc.customerId !== req.user!.id) throw forbidden("This request does not belong to you.");
  if (doc.status !== "AWAITING_PAYMENT") throw badRequest("Payment is available after the operator records collection and the final fee is calculated.");
  const amount = round2(doc.finalFee ?? doc.estimatedFee);
  if (!(amount > 0)) throw badRequest("Nothing to pay for this request yet.");
  const alreadyPaid = await Payment.findOne({ requestId: doc._id, status: "PAID" });
  if (alreadyPaid) throw badRequest("This request has already been paid.");
  const activePending = await Payment.findOne({ requestId: doc._id, status: "PENDING" }).sort({ createdAt: -1 });
  if (activePending?.stripeSessionId) {
    try {
      const existing = await getStripe().checkout.sessions.retrieve(activePending.stripeSessionId);
      if (existing.status === "open" && existing.url) {
        return res.json({ success: true, data: { url: existing.url, sessionId: existing.id, paymentId: activePending._id } });
      }
    } catch { /* create a fresh session below */ }
  }
  const stripe = getStripe();
  const successUrl = `${env.clientUrl}/dashboard/payments/success?session_id={CHECKOUT_SESSION_ID}&requestId=${doc._id}`;
  const cancelUrl = `${env.clientUrl}/dashboard/payments/cancel?requestId=${doc._id}`;
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    success_url: successUrl,
    cancel_url: cancelUrl,
    customer_email: doc.customerEmail || req.user!.email,
    metadata: { requestId: String(doc._id), requestNumber: doc.requestNumber, customerId: req.user!.id },
    payment_intent_data: { metadata: { requestId: String(doc._id), requestNumber: doc.requestNumber } },
    line_items: [{
      quantity: 1,
      price_data: {
        currency: env.stripeCurrency,
        unit_amount: Math.round(amount * 100),
        product_data: { name: `EcoCycle waste collection — ${doc.requestNumber}`, description: "Final collection fee (actual weight × saved price per kg)" },
      },
    }],
  });
  const payment = await Payment.create({
    requestId: doc._id, requestNumber: doc.requestNumber, customerId: req.user!.id,
    customerName: doc.customerName, customerEmail: doc.customerEmail,
    amount, currency: env.stripeCurrency, stripeSessionId: session.id, status: "PENDING",
  });
  doc.paymentStatus = "PENDING";
  await doc.save();
  res.status(201).json({ success: true, data: { url: session.url, sessionId: session.id, paymentId: payment._id } });
}));

// ── Verify on return (server-side Stripe lookup — the frontend result is never trusted) ──
const verifySchema = z.object({ sessionId: z.string().min(1) });
paymentsRouter.post("/verify", requireRole("CUSTOMER"), validate(verifySchema), asyncHandler(async (req, res) => {
  const payment = await Payment.findOne({ stripeSessionId: req.body.sessionId });
  if (!payment) throw notFound("Payment session not found");
  if (payment.customerId !== req.user!.id) throw forbidden("This payment does not belong to you.");
  if (payment.status === "PAID") {
    const doc = await CollectionRequest.findById(payment.requestId).lean();
    return res.json({ success: true, data: { payment, request: doc, alreadyVerified: true } });
  }
  const stripe = getStripe();
  const session = await stripe.checkout.sessions.retrieve(req.body.sessionId);
  const fulfilled = await fulfillPaidSession(session, payment);
  const doc = await CollectionRequest.findById(payment.requestId).lean();
  if (!fulfilled || fulfilled.status !== "PAID") {
    return res.json({ success: true, data: { payment: fulfilled || payment, request: doc, verified: false, message: "Payment is not confirmed by Stripe yet. If money was deducted, it will be confirmed shortly — please check Payment History." } });
  }
  res.json({ success: true, data: { payment: fulfilled, request: doc, verified: true } });
}));

// ── Lists / detail ────────────────────────────────────────────────────────────
paymentsRouter.get("/", asyncHandler(async (req, res) => {
  const { page, limit, skip } = pagination(req.query as never);
  const filter: Record<string, unknown> = {};
  if (req.user!.role === "CUSTOMER") filter.customerId = req.user!.id;
  if (req.user!.role === "OPERATOR") {
    const ids = (await CollectionRequest.find({ operatorId: req.user!.id }).select("_id").lean()).map((d) => d._id);
    filter.requestId = { $in: ids };
  }
  if (req.query.status) filter.status = String(req.query.status);
  if (req.query.search) {
    const rx = new RegExp(String(req.query.search).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.$or = [{ requestNumber: rx }, { transactionId: rx }, { stripeSessionId: rx }];
  }
  const [data, total] = await Promise.all([
    Payment.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Payment.countDocuments(filter),
  ]);
  res.json({ success: true, ...pagedResponse(data, total, page, limit) });
}));

paymentsRouter.get("/:id", asyncHandler(async (req, res) => {
  if (!isObjectId(req.params.id)) throw notFound("Payment not found");
  const payment = (await Payment.findById(req.params.id).lean()) as unknown as {
    customerId: string; requestId: unknown; [k: string]: unknown;
  } | null;
  if (!payment) throw notFound("Payment not found");
  const role = req.user!.role;
  if (role === "CUSTOMER" && payment.customerId !== req.user!.id) throw forbidden("This payment is not yours.");
  if (role === "OPERATOR") {
    const doc = await CollectionRequest.findById(payment.requestId as string).select("operatorId").lean();
    if (!doc || (doc as never as { operatorId?: string }).operatorId !== req.user!.id) throw forbidden("This payment is not available to you.");
  }
  res.json({ success: true, data: payment });
}));
