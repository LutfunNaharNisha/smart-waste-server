import mongoose, { Schema } from "mongoose";

export const REQUEST_STATUSES = [
  "REQUESTED",
  "APPROVED",
  "REJECTED",
  "SCHEDULED",
  "COLLECTED",
  "AWAITING_PAYMENT",
  "PAID",
  "COMPLETED",
  "CANCELLED",
] as const;
export const PAYMENT_STATUSES = ["UNPAID", "PENDING", "PAID", "FAILED"] as const;

const itemSchema = new Schema(
  {
    categoryId: { type: Schema.Types.ObjectId, ref: "Category", required: true },
    categoryName: { type: String, required: true }, // snapshot at request time
    pricePerKg: { type: Number, required: true }, // snapshot at request time
    estimatedWeight: { type: Number, required: true, min: 0 },
    description: { type: String, default: "" },
    image: { type: String, default: "" },
    actualWeight: { type: Number, default: null },
    recyclableWeight: { type: Number, default: null },
    nonRecyclableWeight: { type: Number, default: null },
    recyclingCenterId: { type: Schema.Types.ObjectId, ref: "RecyclingCenter", default: null },
    recyclingCenterName: { type: String, default: "" },
    processingNotes: { type: String, default: "" },
    processingStatus: { type: String, enum: ["PENDING", "PROCESSED"], default: "PENDING" },
  },
  { _id: false }
);

const requestSchema = new Schema(
  {
    requestNumber: { type: String, required: true, unique: true, index: true },
    customerId: { type: String, required: true, index: true },
    customerName: { type: String, default: "" },
    customerEmail: { type: String, default: "" },
    customerPhone: { type: String, default: "" },
    operatorId: { type: String, default: null, index: true },
    operatorName: { type: String, default: "" },
    operatorEmail: { type: String, default: "" },
    items: { type: [itemSchema], required: true },
    estimatedFee: { type: Number, required: true, default: 0 },
    finalFee: { type: Number, default: null },
    pickupAddress: { type: String, required: true },
    areaId: { type: Schema.Types.ObjectId, ref: "ServiceArea", required: true },
    areaName: { type: String, default: "" },
    city: { type: String, default: "" },
    preferredDate: { type: Date, required: true },
    preferredTimeSlot: { type: String, required: true },
    confirmedDate: { type: Date, default: null },
    confirmedTimeSlot: { type: String, default: "" },
    instructions: { type: String, default: "" },
    collectionProofImage: { type: String, default: "" },
    collectionNotes: { type: String, default: "" },
    collectedAt: { type: Date, default: null },
    recyclingNotes: { type: String, default: "" },
    status: { type: String, enum: REQUEST_STATUSES, default: "REQUESTED", index: true },
    paymentStatus: { type: String, enum: PAYMENT_STATUSES, default: "UNPAID", index: true },
    rejectionReason: { type: String, default: "" },
    cancellationReason: { type: String, default: "" },
  },
  { timestamps: true }
);
requestSchema.index({ customerId: 1, createdAt: -1 });
requestSchema.index({ operatorId: 1, createdAt: -1 });
requestSchema.index({ status: 1, createdAt: -1 });

export default mongoose.models.CollectionRequest ||
  mongoose.model("CollectionRequest", requestSchema);
