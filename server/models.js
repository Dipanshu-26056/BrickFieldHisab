import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    businessName: { type: String, default: "My Brickfield" },
    financialYearStart: {
      type: Date,
      default: () => new Date("2027-04-01T00:00:00.000Z"),
    },
    language: { type: String, enum: ["en", "hi"], default: "hi" },
    openingCash: { type: Number, default: 0 },
  },
  { timestamps: true }
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    pinHash: { type: String, required: true },
    role: { type: String, enum: ["owner", "accountant"], default: "accountant" },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

const recordSchema = new mongoose.Schema(
  {
    kind: { type: String, required: true, index: true },
    date: { type: String, required: true, index: true },
    data: { type: mongoose.Schema.Types.Mixed, required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    voided: { type: Boolean, default: false },
    voidedBy: String,
    voidReason: String,
  },
  { timestamps: true }
);

const auditSchema = new mongoose.Schema({
  actor: String,
  action: String,
  recordId: String,
  detail: String,
  at: { type: Date, default: Date.now },
});

export const Business = mongoose.model("Business", schema);
export const User = mongoose.model("User", userSchema);
export const Record = mongoose.model("Record", recordSchema);
export const Audit = mongoose.model("Audit", auditSchema);
