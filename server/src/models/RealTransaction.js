import mongoose from "mongoose";

// A user's REAL crypto trade, recorded for tracking and tax estimates only (no funds or keys are ever handled).
// Quantities in units of 1e-8 coin; money in integer paise (1 INR = 100 paise).
const realTxSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    date: { type: Date, required: true },
    type: { type: String, enum: ["buy", "sell"], required: true },
    symbol: { type: String, required: true, uppercase: true, trim: true, maxlength: 12 },
    units: { type: Number, required: true, min: 1 },
    totalPaise: { type: Number, required: true, min: 0 }, // price x quantity, excluding fees
    feePaise: { type: Number, default: 0, min: 0 },
    tdsPaise: { type: Number, default: 0, min: 0 }, // 1% TDS deducted by the exchange on sells
    exchange: { type: String, trim: true, maxlength: 40 },
    note: { type: String, trim: true, maxlength: 200 },
    source: { type: String, enum: ["csv", "manual"], default: "manual" },
    hash: { type: String, required: true }, // prevents importing the same row twice
  },
  { timestamps: true }
);
realTxSchema.index({ user: 1, hash: 1 }, { unique: true });
realTxSchema.index({ user: 1, date: 1 });

const watchAddressSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    label: { type: String, trim: true, maxlength: 40 },
    address: { type: String, required: true, trim: true },
  },
  { timestamps: true }
);
watchAddressSchema.index({ user: 1, address: 1 }, { unique: true });

export const RealTransaction = mongoose.model("RealTransaction", realTxSchema);
export const WatchAddress = mongoose.model("WatchAddress", watchAddressSchema);
