import mongoose from "mongoose";

const companySchema = new mongoose.Schema(
  {
    businessName: { type: String, default: "My Brickfield", trim: true },
    address: { type: String, default: "" },
    phone: { type: String, default: "" },
    gstin: { type: String, default: "" },
    whatsappNumber: { type: String, default: "" },
    language: { type: String, enum: ["en", "hi"], default: "hi" },
    financialYearStart: { type: String, default: "2026-04-01" },
    activeFinancialYear: { type: String, default: "2026-27" },
    openingCash: { type: Number, default: 0 },
    openingOnline: { type: Number, default: 0 },
    invoicePrefix: { type: String, default: "INV" },
    purchasePrefix: { type: String, default: "PUR" },
    voucherPrefix: { type: String, default: "VCH" },
    raseedPrefix: { type: String, default: "RSD" },
    jalaiPrefix: { type: String, default: "JAL" },
    gedaPrefix: { type: String, default: "GED" },
    lastBackupAt: { type: String, default: "" },
    autoBackupMonthly: { type: Boolean, default: true },
    isDefault: { type: Boolean, default: true },
  },
  { timestamps: true }
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    pinHash: { type: String, required: true },
    role: {
      type: String,
      enum: ["owner", "manager", "accountant", "staff"],
      default: "accountant",
    },
    phone: { type: String, default: "" },
    readOnly: { type: Boolean, default: false },
    permissions: { type: [String], default: ["*"] },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

const recordSchema = new mongoose.Schema(
  {
    companyId: { type: String, default: "default", index: true },
    kind: { type: String, required: true, index: true },
    date: { type: String, required: true, index: true },
    serialNo: { type: String, default: "" },
    data: { type: mongoose.Schema.Types.Mixed, required: true },
    createdBy: { type: String, default: "" },
    createdByName: { type: String, default: "" },
    updatedBy: { type: String, default: "" },
    updatedByName: { type: String, default: "" },
    voided: { type: Boolean, default: false, index: true },
    voidedBy: { type: String, default: "" },
    voidReason: { type: String, default: "" },
  },
  { timestamps: true }
);

const auditSchema = new mongoose.Schema({
  companyId: { type: String, default: "default", index: true },
  actor: { type: String, required: true },
  action: { type: String, required: true },
  recordKind: { type: String, default: "" },
  recordId: { type: String, default: "" },
  detail: { type: String, default: "" },
  at: { type: Date, default: Date.now },
});

export const Business = mongoose.model("Business", companySchema);
export const User = mongoose.model("User", userSchema);
export const Record = mongoose.model("Record", recordSchema);
export const Audit = mongoose.model("Audit", auditSchema);
