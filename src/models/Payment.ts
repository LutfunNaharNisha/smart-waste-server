import mongoose, { Schema } from "mongoose";

const paymentSchema = new Schema(
  {
    requestId: { type: Schema.Types.ObjectId, ref: "CollectionRequest", required: true, index: true },
    requestNumber: { type: String, default: "" },
    customerId: { type: String, required: true, index: true },
    customerName: { type: String, default: "" },
    customerEmail: { type: String, default: "" },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: "bdt" },
    method: { type: String, default: "" },
    status: { type: String, enum: ["PENDING", "PAID", "FAILED", "CANCELLED"], default: "PENDING", index: true },
    // Stripe checkout session id (unique guard against double processing) and payment intent / transaction id.
    stripeSessionId: { type: String, default: null, unique: true, sparse: true },
    transactionId: { type: String, default: null, unique: true, sparse: true },
    paidAt: { type: Date, default: null },
  },
  { timestamps: true }
);
paymentSchema.index({ customerId: 1, createdAt: -1 });

export default mongoose.models.Payment || mongoose.model("Payment", paymentSchema);
