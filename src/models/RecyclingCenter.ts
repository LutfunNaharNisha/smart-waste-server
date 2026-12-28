import mongoose, { Schema } from "mongoose";

const centerSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, unique: true },
    address: { type: String, default: "", trim: true },
    city: { type: String, default: "", trim: true },
    phone: { type: String, default: "", trim: true },
    description: { type: String, default: "", trim: true },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

export default mongoose.models.RecyclingCenter || mongoose.model("RecyclingCenter", centerSchema);
