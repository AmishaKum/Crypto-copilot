import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ["user", "admin"], default: "user" },
    tokenVersion: { type: Number, default: 0 },
    preferences: {
      currency: { type: String, enum: ["USD", "INR"], default: "USD" },
      aiIncludePortfolio: { type: Boolean, default: false },
      emailAlerts: { type: Boolean, default: false },
    },
    watchlist: { type: [String], default: ["bitcoin"] },
    lastLoginAt: Date,
    stats: { riskRuns: { type: Number, default: 0 } },
    // Password reset: only a SHA-256 hash of the emailed token is stored.
    resetTokenHash: { type: String, select: false },
    resetTokenExpires: { type: Date, select: false },
  },
  { timestamps: true }
);

userSchema.methods.toPublic = function () {
  return {
    id: this._id,
    name: this.name,
    email: this.email,
    role: this.role,
    preferences: this.preferences,
    watchlist: this.watchlist,
    createdAt: this.createdAt,
  };
};

export default mongoose.model("User", userSchema);
