import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { initDatabase, getDbMode, db } from "./storage.js";
import {
  money,
  active,
  buildLookups,
  enrichRecords,
  partyLedger,
  cashbook,
  computeStock,
  computeWages,
  computeHolders,
  computeTractorKhaatas,
  computeWorkspaceSummary,
  computeReports,
} from "./engine.js";
import { buildVisualBackupHtml } from "./backupHtml.js";

const app = express();
const JWT_SECRET =
  process.env.JWT_SECRET ||
  "brickfield-hisab-local-dev-secret-change-in-production-32chars";

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: process.env.CLIENT_ORIGIN?.split(",") || true }));
app.use(express.json({ limit: "25mb" }));

const ALLOWED_KINDS = [
  "party",
  "item",
  "godown",
  "sale",
  "purchase",
  "payment",
  "expense",
  "holder",
  "holder-tx",
  "tractor",
  "tractor-payment",
  "driver",
  "delivery",
  "geda",
  "worker",
  "attendance",
  "wage",
  "wage-payment",
  "raseed",
  "jalai",
  "stock-tx",
  "cash-transfer",
  "lead",
  "reminder",
];

const SERIAL_PREFIX_MAP = {
  sale: ["invoicePrefix", "INV"],
  purchase: ["purchasePrefix", "PUR"],
  payment: ["voucherPrefix", "VCH"],
  raseed: ["raseedPrefix", "RSD"],
  jalai: ["jalaiPrefix", "JAL"],
  geda: ["gedaPrefix", "GED"],
  delivery: ["gedaPrefix", "GED"],
  "tractor-payment": ["tractorPayPrefix", "TRP"],
};

const todayIso = () => new Date().toLocaleDateString("en-CA");
const dateOK = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || "");
const positive = (n) => Number.isFinite(Number(n)) && Number(n) > 0;
const nonNegative = (n) => Number.isFinite(Number(n)) && Number(n) >= 0;

const sseClients = new Set();

const broadcastSync = (companyId = "default", reason = "updated") => {
  const payload = `data: ${JSON.stringify({ companyId: String(companyId), reason, at: Date.now() })}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(payload);
    } catch {
      sseClients.delete(res);
    }
  }
};

const auth = async (req, res, next) => {
  try {
    const rawHeader = req.headers.authorization || "";
    const token = rawHeader ? rawHeader.replace(/^Bearer /, "") : String(req.query.token || "");
    if (!token) return res.status(401).json({ error: "Please login again" });
    const payload = jwt.verify(token, JWT_SECRET);
    const user = await db.findUserById(payload.uid);
    if (!user || !user.active) {
      return res.status(401).json({ error: "Account inactive" });
    }
    req.user = user;
    next();
  } catch {
    return res.status(401).json({ error: "Please login again" });
  }
};

const ownerOrManager = (req, res, next) =>
  ["owner", "manager"].includes(req.user.role)
    ? next()
    : res.status(403).json({ error: "Owner or manager permission required" });

const ownerOnly = (req, res, next) =>
  req.user.role === "owner"
    ? next()
    : res.status(403).json({ error: "Owner permission required" });

const canWrite = (req, res, next) =>
  req.user.readOnly
    ? res.status(403).json({ error: "Read-only account cannot modify data" })
    : next();

const audit = (companyId, actor, action, recordKind = "", recordId = "", detail = "") =>
  db.addAudit({
    companyId: companyId || "default",
    actor,
    action,
    recordKind,
    recordId: String(recordId || ""),
    detail: String(detail || "").slice(0, 800),
  });

async function seedDefaultsForCompany(companyId, actorName = "System") {
  const existing = await db.listRecords({ companyId });
  if (existing.length > 0) return;

  const d = todayIso();
  const mainGodown = await db.createRecord({
    companyId,
    kind: "godown",
    date: d,
    data: { name: "Main Brick Yard", location: "Kiln Yard" },
    createdByName: actorName,
  });
  const kilnGodown = await db.createRecord({
    companyId,
    kind: "godown",
    date: d,
    data: { name: "Kiln Chamber (Bhatta)", location: "Firing Zone" },
    createdByName: actorName,
  });
  const patherGodown = await db.createRecord({
    companyId,
    kind: "godown",
    date: d,
    data: { name: "Pather Site", location: "Moulding Field" },
    createdByName: actorName,
  });

  const defaultItems = [
    { name: "Awaal Bricks", category: "brick", unit: "per 1000", defaultRate: 7000, defaultGodownId: String(mainGodown._id), lowStockAlert: 10000 },
    { name: "Doem Bricks", category: "brick", unit: "per 1000", defaultRate: 5500, defaultGodownId: String(mainGodown._id), lowStockAlert: 10000 },
    { name: "Teem Bricks", category: "brick", unit: "per 1000", defaultRate: 4200, defaultGodownId: String(mainGodown._id), lowStockAlert: 5000 },
    { name: "Kacha Bricks", category: "kacha", unit: "per 1000", defaultRate: 1200, defaultGodownId: String(patherGodown._id), lowStockAlert: 0 },
    { name: "Coal (Koyla)", category: "fuel", unit: "Ton", defaultRate: 14000, defaultGodownId: String(kilnGodown._id), lowStockAlert: 5 },
    { name: "Bhusa", category: "fuel", unit: "Quintal", defaultRate: 750, defaultGodownId: String(kilnGodown._id), lowStockAlert: 20 },
    { name: "Soil (Mitti)", category: "raw", unit: "Tractor", defaultRate: 1200, defaultGodownId: String(patherGodown._id), lowStockAlert: 0 },
    { name: "Diesel", category: "fuel", unit: "Litre", defaultRate: 92, defaultGodownId: String(mainGodown._id), lowStockAlert: 50 },
    { name: "Reta (Sand)", category: "raw", unit: "Tractor", defaultRate: 1800, defaultGodownId: String(mainGodown._id), lowStockAlert: 0 },
  ];

  for (const it of defaultItems) {
    await db.createRecord({
      companyId,
      kind: "item",
      date: d,
      data: { ...it, openingStock: 0 },
      createdByName: actorName,
    });
  }
}

async function generateSerial(company, kind) {
  const mapping = SERIAL_PREFIX_MAP[kind];
  if (!mapping) return "";
  const [field, fallback] = mapping;
  const prefix = (company?.[field] || fallback).toUpperCase();
  const existing = await db.listRecords({ companyId: String(company._id), kind });
  let maxNum = existing.length;
  for (const r of existing) {
    const m = String(r.serialNo || "").match(/(\d+)$/);
    if (m) maxNum = Math.max(maxNum, Number(m[1]));
  }
  return `${prefix}-${String(maxNum + 1).padStart(4, "0")}`;
}

function normalizeAndValidateRecord(kind, rawData) {
  if (!ALLOWED_KINDS.includes(kind)) {
    return { error: "Unsupported record type" };
  }
  const data = { ...rawData };

  if (kind === "party") {
    if (!String(data.name || "").trim()) return { error: "Party name is required" };
    const bal = Number(data.openingBalance ?? data.openingDue ?? 0);
    if (!nonNegative(bal)) return { error: "Opening balance cannot be negative" };
    data.name = String(data.name).trim();
    data.partyType = data.partyType || "customer";
    data.openingBalance = money(bal);
    data.openingDue = money(bal);
    data.openingType = data.openingType === "cr" ? "cr" : "dr";
  }

  if (kind === "item") {
    if (!String(data.name || "").trim()) return { error: "Item name is required" };
    data.name = String(data.name).trim();
    data.unit = data.unit || "per 1000";
    data.category = data.category || "brick";
    data.openingStock = Number(data.openingStock || 0);
    data.defaultRate = money(data.defaultRate || 0);
    data.lowStockAlert = Number(data.lowStockAlert || 0);
  }

  if (kind === "godown") {
    if (!String(data.name || "").trim()) return { error: "Godown name is required" };
    data.name = String(data.name).trim();
  }

  if (kind === "sale") {
    const qty = Number(data.quantity);
    const rate = Number(data.rate);
    const delCharge = Number(data.deliveryCharge || 0);
    const paidAmount = Number(data.paidAmount || 0);
    if (!data.partyId || !positive(qty) || !positive(rate) || !nonNegative(delCharge) || !nonNegative(paidAmount)) {
      return { error: "Sale needs party, positive quantity & rate, and valid charges" };
    }
    const unit = String(data.unit || "per 1000");
    const isPerThousand = unit.includes("1000") || ["Awaal", "Doem", "Teem"].includes(data.brickType);
    const itemAmount = money(isPerThousand ? (qty / 1000) * rate : qty * rate);
    data.quantity = qty;
    data.rate = money(rate);
    data.brickAmount = itemAmount;
    data.itemAmount = itemAmount;
    data.deliveryCharge = money(delCharge);
    data.total = money(itemAmount + delCharge);
    if (paidAmount > data.total) {
      return { error: "Paid amount cannot exceed sale total" };
    }
    if (paidAmount > 0 && !["cash", "online"].includes(data.paidMode)) {
      return { error: "Choose cash or online for sale payment" };
    }
    data.paidAmount = money(paidAmount);
    data.paidMode = paidAmount > 0 ? data.paidMode : "";
  }

  if (kind === "purchase") {
    const qty = Number(data.quantity);
    const rate = Number(data.rate);
    const freight = Number(data.freightCharge || 0);
    const paidAmount = Number(data.paidAmount || 0);
    if (!data.partyId || !positive(qty) || !positive(rate) || !nonNegative(freight) || !nonNegative(paidAmount)) {
      return { error: "Purchase needs supplier, positive quantity & rate, and valid charges" };
    }
    const unit = String(data.unit || "unit");
    const isPerThousand = unit.includes("1000");
    const amount = money(isPerThousand ? (qty / 1000) * rate : qty * rate);
    data.quantity = qty;
    data.rate = money(rate);
    data.amount = amount;
    data.freightCharge = money(freight);
    data.total = money(amount + freight);
    if (paidAmount > data.total) {
      return { error: "Paid amount cannot exceed purchase total" };
    }
    if (paidAmount > 0 && !["cash", "online"].includes(data.paidMode)) {
      return { error: "Choose cash or online for purchase payment" };
    }
    data.paidAmount = money(paidAmount);
    data.paidMode = paidAmount > 0 ? data.paidMode : "";
  }

  if (kind === "payment") {
    if (!data.partyId || !positive(data.amount)) {
      return { error: "Payment requires party and positive amount" };
    }
    data.amount = money(data.amount);
    data.paymentType = data.paymentType || "payment";
    if (data.paymentType !== "advance-adjustment" && !["cash", "online"].includes(data.mode || "cash")) {
      return { error: "Choose cash or online mode" };
    }
    data.mode = data.paymentType === "advance-adjustment" ? "adjustment" : data.mode || "cash";
  }

  if (kind === "expense") {
    if (!positive(data.amount)) return { error: "Expense amount must be greater than zero" };
    data.amount = money(data.amount);
    data.category = data.category || "Other";
    data.status = data.status === "unpaid" ? "unpaid" : "paid";
    data.mode = data.mode === "online" ? "online" : "cash";
  }

  if (kind === "holder") {
    if (!String(data.name || "").trim()) return { error: "Person name required" };
    data.name = String(data.name).trim();
  }

  if (kind === "holder-tx") {
    if (!String(data.personName || "").trim() || !positive(data.amount)) {
      return { error: "Holder name and positive amount required" };
    }
    data.personName = String(data.personName).trim();
    data.amount = money(data.amount);
    data.type = ["give", "return", "spent"].includes(data.type) ? data.type : "give";
    data.mode = data.mode === "online" ? "online" : "cash";
  }

  if (kind === "raseed") {
    const qty = Number(data.quantity || 0);
    const rate = Number(data.rate || 0);
    const basis = ["per-1000", "per-line", "manual"].includes(data.wageBasis)
      ? data.wageBasis
      : ["bharai", "nikashi"].includes(data.workType)
      ? "per-line"
      : "per-1000";
    data.wageBasis = basis;
    if (basis === "manual" && Number(data.totalAmount || 0) > 0 && data.manualTotal) {
      data.totalAmount = money(data.totalAmount);
      data.quantity = Number.isFinite(qty) && qty >= 0 ? qty : 1;
      data.rate = nonNegative(rate) ? money(rate) : data.totalAmount;
    } else {
      if (!positive(qty) || !nonNegative(rate)) {
        return { error: "Raseed needs positive quantity/lines and non-negative rate" };
      }
      const calc = money(basis === "per-1000" ? (qty / 1000) * rate : qty * rate);
      data.quantity = qty;
      data.rate = money(rate);
      data.totalAmount = calc;
    }
    data.workType = ["pather", "bharai", "machine", "nikashi"].includes(data.workType)
      ? data.workType
      : "pather";
  }

  if (kind === "jalai") {
    if (!String(data.batchName || data.roundNo || "").trim()) {
      return { error: "Jalai round / batch name required" };
    }
    data.fuelQty = Number(data.fuelQty || 0);
    data.kachaQty = Number(data.kachaQty || 0);
    data.awaalQty = Number(data.awaalQty || 0);
    data.doemQty = Number(data.doemQty || 0);
    data.teemQty = Number(data.teemQty || 0);
    data.cashExpense = money(data.cashExpense || 0);
  }

  if (kind === "delivery" || kind === "geda") {
    const charge = Number(data.charge || 0);
    const paidAmount = Number(data.paidAmount || 0);
    if (!nonNegative(charge) || !nonNegative(paidAmount) || paidAmount > charge) {
      return { error: "Valid transport charge and paid amount required" };
    }
    data.quantity = Number(data.quantity || 0);
    data.charge = money(charge);
    data.paidAmount = money(paidAmount);
    data.paidMode = paidAmount > 0 ? data.paidMode || "cash" : "";
    data.direction = data.direction === "payable" ? "payable" : "receivable";
  }

  if (kind === "tractor") {
    if (!String(data.name || "").trim()) return { error: "Tractor name / reg no. required" };
    data.name = String(data.name).trim();
    data.openingBalance = money(data.openingBalance || 0);
    data.openingType = data.openingType === "dr" ? "dr" : "cr";
  }

  if (kind === "tractor-payment") {
    if (!data.tractorId && !String(data.tractorName || "").trim()) {
      return { error: "Select or enter a tractor" };
    }
    if (!positive(data.amount)) {
      return { error: "Tractor bhada payment amount must be greater than zero" };
    }
    data.tractorName = String(data.tractorName || "").trim();
    data.amount = money(data.amount);
    data.mode = data.mode === "online" ? "online" : "cash";
  }

  if (kind === "worker") {
    if (!String(data.name || "").trim()) return { error: "Worker name required" };
    data.name = String(data.name).trim();
    data.defaultRate = money(data.defaultRate || 0);
  }

  if (kind === "attendance") {
    if (!String(data.workerName || "").trim()) return { error: "Worker name required" };
    data.workerName = String(data.workerName).trim();
    data.status = ["present", "half", "absent"].includes(data.status) ? data.status : "present";
    data.dailyRate = money(data.dailyRate || 0);
    if (data.manualEarned && data.earnedAmount != null) {
      data.earnedAmount = money(data.earnedAmount);
    } else {
      data.earnedAmount =
        data.status === "present"
          ? data.dailyRate
          : data.status === "half"
          ? money(data.dailyRate / 2)
          : 0;
    }
  }

  if (kind === "wage") {
    if (!String(data.workerName || "").trim() || !positive(data.rate)) {
      return { error: "Worker name and wage amount required" };
    }
    data.workerName = String(data.workerName).trim();
    data.rate = money(data.rate);
    data.quantity = Number(data.quantity || 0);
  }

  if (kind === "wage-payment") {
    if (!String(data.workerName || "").trim() || !positive(data.amount)) {
      return { error: "Worker name and payment amount required" };
    }
    data.workerName = String(data.workerName).trim();
    data.amount = money(data.amount);
    data.mode = data.mode === "online" ? "online" : "cash";
  }

  if (kind === "stock-tx") {
    if (!data.itemId || !positive(data.quantity)) {
      return { error: "Item and positive quantity required" };
    }
    data.quantity = Number(data.quantity);
  }

  if (kind === "cash-transfer") {
    if (!positive(data.amount)) return { error: "Transfer amount must be greater than zero" };
    data.amount = money(data.amount);
    data.direction = data.direction === "online-to-cash" ? "online-to-cash" : "cash-to-online";
  }

  if (kind === "lead") {
    if (!String(data.name || "").trim()) return { error: "Lead name required" };
    data.name = String(data.name).trim();
    data.stage = data.stage || "New";
  }

  if (kind === "reminder") {
    if (!String(data.title || "").trim()) return { error: "Reminder title required" };
    data.title = String(data.title).trim();
    data.status = data.status === "done" ? "done" : "pending";
  }

  return { data };
}

async function hydrateForeignKeys(companyId, kind, rawData) {
  const data = { ...rawData };
  const all = await db.listRecords({ companyId });
  const byId = new Map(all.map((r) => [String(r._id), r]));

  if (data.partyId && byId.has(String(data.partyId))) {
    data.partyName = byId.get(String(data.partyId)).data.name;
  }
  if (data.supplierId && byId.has(String(data.supplierId))) {
    data.supplierName = byId.get(String(data.supplierId)).data.name;
  }
  if (data.itemId && byId.has(String(data.itemId))) {
    const it = byId.get(String(data.itemId));
    data.itemName = it.data.name;
    data.brickType = it.data.name;
    if (!data.unit || kind === "sale" || kind === "purchase") {
      data.unit = it.data.unit || data.unit || "per 1000";
    }
  }
  if (data.fuelItemId && byId.has(String(data.fuelItemId))) {
    data.fuelItemName = byId.get(String(data.fuelItemId)).data.name;
  }
  if (data.godownId && byId.has(String(data.godownId))) {
    data.godownName = byId.get(String(data.godownId)).data.name;
  }
  if (data.sourceGodownId && byId.has(String(data.sourceGodownId))) {
    data.sourceGodownName = byId.get(String(data.sourceGodownId)).data.name;
  }
  if (data.targetGodownId && byId.has(String(data.targetGodownId))) {
    data.targetGodownName = byId.get(String(data.targetGodownId)).data.name;
  }
  if (data.fromGodownId && byId.has(String(data.fromGodownId))) {
    data.fromGodownName = byId.get(String(data.fromGodownId)).data.name;
  }
  if (data.toGodownId && byId.has(String(data.toGodownId))) {
    data.toGodownName = byId.get(String(data.toGodownId)).data.name;
  }
  if (data.tractorId && byId.has(String(data.tractorId))) {
    data.tractorName = byId.get(String(data.tractorId)).data.name;
  }
  if (data.driverId && byId.has(String(data.driverId))) {
    data.driverName = byId.get(String(data.driverId)).data.name;
  }
  if (data.workerId && byId.has(String(data.workerId))) {
    data.workerName = byId.get(String(data.workerId)).data.name;
  }
  if (data.holderId && byId.has(String(data.holderId))) {
    data.personName = byId.get(String(data.holderId)).data.name;
  }
  if (kind === "raseed" && (data.rate === "" || data.rate === undefined || data.rate === null)) {
    const wt = data.workType || "pather";
    const prevRaseeds = all
      .filter(
        (r) =>
          !r.voided &&
          r.kind === "raseed" &&
          (r.data?.workType || "pather") === wt &&
          ((data.partyId && String(r.data?.partyId) === String(data.partyId)) ||
            (data.partyName &&
              String(r.data?.partyName || "").trim().toLowerCase() ===
                String(data.partyName).trim().toLowerCase())) &&
          Number(r.data?.rate || 0) > 0
      )
      .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
    if (prevRaseeds.length) {
      data.rate = Number(prevRaseeds[0].data.rate);
    } else if (data.partyId && byId.has(String(data.partyId))) {
      data.rate = Number(byId.get(String(data.partyId)).data?.defaultRate || 0);
    }
  }
  return data;
}

async function cascadeEntityRename(existing, updated) {
  const oldName = String(existing.data?.name || "").trim();
  const newName = String(updated.data?.name || "").trim();
  const id = String(existing._id);
  const masterKinds = ["party", "item", "godown", "tractor", "driver", "worker", "holder"];
  if (!masterKinds.includes(existing.kind) || !newName) return;

  const all = await db.listRecords({ companyId: existing.companyId });
  for (const r of all) {
    if (String(r._id) === id) continue;
    const d = { ...(r.data || {}) };
    let changed = false;

    if (existing.kind === "party") {
      if (String(d.partyId) === id && d.partyName !== newName) {
        d.partyName = newName;
        changed = true;
      }
      if (String(d.supplierId) === id && d.supplierName !== newName) {
        d.supplierName = newName;
        changed = true;
      }
    }
    if (existing.kind === "item") {
      if (String(d.itemId) === id) {
        d.itemName = newName;
        d.brickType = newName;
        if (updated.data?.unit) d.unit = updated.data.unit;
        changed = true;
      }
      if (String(d.fuelItemId) === id && d.fuelItemName !== newName) {
        d.fuelItemName = newName;
        changed = true;
      }
    }
    if (existing.kind === "godown") {
      for (const [idKey, nameKey] of [
        ["godownId", "godownName"],
        ["sourceGodownId", "sourceGodownName"],
        ["targetGodownId", "targetGodownName"],
        ["fromGodownId", "fromGodownName"],
        ["toGodownId", "toGodownName"],
        ["defaultGodownId", "defaultGodownName"],
      ]) {
        if (String(d[idKey]) === id && d[nameKey] !== newName) {
          d[nameKey] = newName;
          changed = true;
        }
      }
    }
    if (existing.kind === "tractor" && String(d.tractorId) === id && d.tractorName !== newName) {
      d.tractorName = newName;
      changed = true;
    }
    if (existing.kind === "driver" && String(d.driverId) === id && d.driverName !== newName) {
      d.driverName = newName;
      changed = true;
    }
    if (existing.kind === "worker") {
      if (
        String(d.workerId) === id ||
        (oldName && String(d.workerName || "").trim().toLowerCase() === oldName.toLowerCase())
      ) {
        d.workerId = id;
        d.workerName = newName;
        changed = true;
      }
    }
    if (existing.kind === "holder") {
      if (
        String(d.holderId) === id ||
        (oldName && String(d.personName || "").trim().toLowerCase() === oldName.toLowerCase())
      ) {
        d.holderId = id;
        d.personName = newName;
        changed = true;
      }
    }

    if (changed) {
      await db.updateRecord(String(r._id), { data: d });
    }
  }
}

async function resolveCompany(req) {
  const requested = req.query.companyId || req.body?.companyId || req.headers["x-company-id"];
  let company = await db.findCompanyById(requested);
  if (!company) {
    company = await db.createCompany({ businessName: "My Brickfield" });
    await seedDefaultsForCompany(String(company._id));
  }
  return company;
}

const isEphemeralProd = () =>
  getDbMode() === "local" && Boolean(process.env.RENDER || process.env.NODE_ENV === "production");

// Public endpoints
app.get("/api/health", (_, res) =>
  res.json({
    ok: true,
    service: "BrickField Hisab API",
    dbMode: getDbMode(),
    ephemeralWarning: isEphemeralProd(),
  })
);

app.get("/api/setup-status", async (_, res) =>
  res.json({
    setup: (await db.countUsers()) > 0,
    dbMode: getDbMode(),
    ephemeralWarning: isEphemeralProd(),
  })
);

app.post("/api/setup", async (req, res) => {
  if ((await db.countUsers()) > 0) {
    return res.status(409).json({ error: "Owner already created" });
  }
  const { name, pin, businessName, openingCash, openingOnline, language } = req.body;
  if (!name || !/^\d{4,6}$/.test(String(pin))) {
    return res.status(400).json({ error: "Name and 4–6 digit PIN required" });
  }

  const user = await db.createUser({
    name: String(name).trim(),
    role: "owner",
    pinHash: await bcrypt.hash(String(pin), 12),
    permissions: ["*"],
    readOnly: false,
  });

  const company = await db.createCompany({
    businessName: String(businessName || "My Brickfield").trim(),
    openingCash: money(openingCash || 0),
    openingOnline: money(openingOnline || 0),
    language: language === "en" ? "en" : "hi",
    isDefault: true,
  });

  await seedDefaultsForCompany(String(company._id), user.name);

  const token = jwt.sign({ uid: user._id }, JWT_SECRET, { expiresIn: "30d" });
  await audit(String(company._id), user.name, "Initial owner setup", "system", user._id, company.businessName);
  res.json({ token, user: { id: user._id, name: user.name, role: user.role, permissions: user.permissions, readOnly: user.readOnly }, company });
});

app.post("/api/login", async (req, res) => {
  const user = await db.findUserByName(req.body.name);
  if (!user || !(await bcrypt.compare(String(req.body.pin || ""), user.pinHash))) {
    return res.status(401).json({ error: "Incorrect name or PIN" });
  }
  const token = jwt.sign({ uid: user._id }, JWT_SECRET, { expiresIn: "30d" });
  await audit("default", user.name, "Login", "user", user._id);
  res.json({
    token,
    user: {
      id: user._id,
      name: user.name,
      role: user.role,
      permissions: user.permissions || ["*"],
      readOnly: !!user.readOnly,
    },
  });
});

app.use("/api", (req, res, next) =>
  ["/health", "/setup-status", "/setup", "/login"].includes(req.path) ? next() : auth(req, res, next)
);

app.get("/api/events", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();
  res.write(`data: ${JSON.stringify({ connected: true })}\n\n`);
  sseClients.add(res);
  req.on("close", () => sseClients.delete(res));
});

app.get("/api/me", (req, res) =>
  res.json({
    id: req.user._id,
    name: req.user.name,
    role: req.user.role,
    permissions: req.user.permissions || ["*"],
    readOnly: !!req.user.readOnly,
  })
);

// Companies / Multi-Site
app.get("/api/companies", async (_, res) => {
  let list = await db.listCompanies();
  if (!list.length) {
    const c = await db.createCompany({ businessName: "My Brickfield" });
    await seedDefaultsForCompany(String(c._id));
    list = [c];
  }
  res.json(list);
});

app.post("/api/companies", ownerOnly, async (req, res) => {
  if (!String(req.body.businessName || "").trim()) {
    return res.status(400).json({ error: "Company name is required" });
  }
  const c = await db.createCompany({
    businessName: String(req.body.businessName).trim(),
    address: req.body.address || "",
    phone: req.body.phone || "",
    gstin: req.body.gstin || "",
    whatsappNumber: req.body.whatsappNumber || "",
    openingCash: money(req.body.openingCash || 0),
    openingOnline: money(req.body.openingOnline || 0),
    activeFinancialYear: req.body.activeFinancialYear || "2026-27",
    financialYearStart: req.body.financialYearStart || "2026-04-01",
    language: req.body.language === "en" ? "en" : "hi",
    isDefault: false,
  });
  await seedDefaultsForCompany(String(c._id), req.user.name);
  await audit(String(c._id), req.user.name, "Company created", "company", c._id, c.businessName);
  res.status(201).json(c);
});

app.get("/api/business", async (req, res) => {
  res.json(await resolveCompany(req));
});

app.patch("/api/business", ownerOrManager, async (req, res) => {
  const current = await resolveCompany(req);
  const allowedUpdates = {};
  for (const k of [
    "businessName",
    "address",
    "phone",
    "gstin",
    "whatsappNumber",
    "language",
    "financialYearStart",
    "activeFinancialYear",
    "openingCash",
    "openingOnline",
    "invoicePrefix",
    "purchasePrefix",
    "voucherPrefix",
    "raseedPrefix",
    "jalaiPrefix",
    "gedaPrefix",
    "autoBackupMonthly",
    "lastBackupAt",
  ]) {
    if (req.body[k] !== undefined) allowedUpdates[k] = req.body[k];
  }
  const updated = await db.updateCompany(String(current._id), allowedUpdates);
  await audit(String(current._id), req.user.name, "Company settings updated", "company", current._id);
  broadcastSync(current._id, "business-updated");
  res.json(updated);
});

// Team & Permissions
app.get("/api/users", ownerOrManager, async (_, res) => res.json(await db.listUsers()));

app.post("/api/users", ownerOnly, async (req, res) => {
  const { name, pin, role, permissions, readOnly, phone } = req.body;
  if (!name || !/^\d{4,6}$/.test(String(pin))) {
    return res.status(400).json({ error: "Name and 4–6 digit PIN required" });
  }
  const u = await db.createUser({
    name: String(name).trim(),
    pinHash: await bcrypt.hash(String(pin), 12),
    role: ["manager", "accountant", "staff"].includes(role) ? role : "accountant",
    permissions: Array.isArray(permissions) && permissions.length ? permissions : ["*"],
    readOnly: !!readOnly,
    phone: phone || "",
  });
  await audit("default", req.user.name, "Team member added", "user", u._id, `${u.name} (${u.role})`);
  res.status(201).json(u);
});

app.patch("/api/users/:id", ownerOnly, async (req, res) => {
  const target = await db.findUserById(req.params.id);
  if (!target || target.role === "owner") {
    return res.status(404).json({ error: "Team member not found" });
  }
  const updates = {};
  if (req.body.active !== undefined) updates.active = !!req.body.active;
  if (req.body.readOnly !== undefined) updates.readOnly = !!req.body.readOnly;
  if (Array.isArray(req.body.permissions)) updates.permissions = req.body.permissions;
  if (["manager", "accountant", "staff"].includes(req.body.role)) updates.role = req.body.role;
  if (req.body.pin && /^\d{4,6}$/.test(String(req.body.pin))) {
    updates.pinHash = await bcrypt.hash(String(req.body.pin), 12);
  }
  const u = await db.updateUser(req.params.id, updates);
  await audit("default", req.user.name, "Team member updated", "user", req.params.id, target.name);
  res.json(u);
});

// Unified Workspace Snapshot (keeps UI 100% synchronized after any edit anywhere)
app.get("/api/workspace", async (req, res) => {
  const company = await resolveCompany(req);
  const companies = await db.listCompanies();
  const rows = await db.listRecords({ companyId: String(company._id), sort: "desc" });
  const enriched = enrichRecords(rows, buildLookups(rows));
  const summary = computeWorkspaceSummary(rows, company, req.query.date || todayIso());
  res.json({ company, companies, records: enriched, summary });
});

// Records CRUD
app.get("/api/records", async (req, res) => {
  const company = await resolveCompany(req);
  const rows = await db.listRecords({
    companyId: String(company._id),
    kind: req.query.kind,
    from: req.query.from,
    to: req.query.to,
    sort: "desc",
  });
  res.json(enrichRecords(rows, buildLookups(rows)));
});

app.post("/api/records/:kind", canWrite, async (req, res) => {
  const company = await resolveCompany(req);
  const companyId = String(company._id);
  const kind = req.params.kind;
  const date = req.body.date || todayIso();
  const rawData = req.body.data;

  if (!dateOK(date) || !rawData || typeof rawData !== "object") {
    return res.status(400).json({ error: "Valid date and data are required" });
  }

  // Enforce advance-adjustment balance check
  if (kind === "payment" && rawData.paymentType === "advance-adjustment") {
    const allRows = await db.listRecords({ companyId });
    const l = partyLedger(rawData.partyId, allRows);
    if (Number(rawData.amount || 0) > l.advance + 0.01) {
      return res.status(400).json({
        error: `Available advance is ₹${l.advance}. Cannot adjust ₹${rawData.amount}.`,
      });
    }
  }

  const hydrated = await hydrateForeignKeys(companyId, kind, rawData);
  const check = normalizeAndValidateRecord(kind, hydrated);
  if (check.error) return res.status(400).json({ error: check.error });

  const serialNo = req.body.serialNo || check.data.billNo || (await generateSerial(company, kind));
  const rec = await db.createRecord({
    companyId,
    kind,
    date,
    serialNo,
    data: check.data,
    createdBy: String(req.user._id),
    createdByName: req.user.name,
  });

  await audit(companyId, req.user.name, `${kind} created`, kind, rec._id, serialNo || check.data.name || check.data.partyName || "");
  broadcastSync(companyId, `${kind}-created`);
  res.status(201).json(rec);
});

const handleUpdateRecord = async (req, res) => {
  const existing = await db.findRecordById(req.params.id);
  if (!existing) return res.status(404).json({ error: "Record not found" });

  const date = req.body.date || existing.date;
  if (!dateOK(date)) return res.status(400).json({ error: "Valid YYYY-MM-DD date required" });

  const mergedData = { ...(existing.data || {}), ...(req.body.data || {}) };
  const hydrated = await hydrateForeignKeys(existing.companyId, existing.kind, mergedData);
  const check = normalizeAndValidateRecord(existing.kind, hydrated);
  if (check.error) return res.status(400).json({ error: check.error });

  // Advance adjustment check excluding current record
  if (existing.kind === "payment" && check.data.paymentType === "advance-adjustment") {
    const allRows = (await db.listRecords({ companyId: existing.companyId })).filter(
      (r) => String(r._id) !== String(existing._id)
    );
    const l = partyLedger(check.data.partyId, allRows);
    if (Number(check.data.amount || 0) > l.advance + 0.01) {
      return res.status(400).json({
        error: `Available advance is ₹${l.advance}. Cannot adjust ₹${check.data.amount}.`,
      });
    }
  }

  const serialNo = req.body.serialNo !== undefined ? req.body.serialNo : existing.serialNo;
  const updated = await db.updateRecord(req.params.id, {
    date,
    serialNo,
    data: check.data,
    updatedBy: String(req.user._id),
    updatedByName: req.user.name,
  });

  await cascadeEntityRename(existing, updated);

  await audit(
    existing.companyId,
    req.user.name,
    `${existing.kind} updated`,
    existing.kind,
    existing._id,
    `Date ${date} · ${serialNo || check.data.name || check.data.partyName || ""}`
  );
  broadcastSync(existing.companyId, `${existing.kind}-updated`);
  res.json(updated);
};

app.patch("/api/records/:id", canWrite, handleUpdateRecord);
app.put("/api/records/:id", canWrite, handleUpdateRecord);

app.post("/api/records/:id/void", ownerOrManager, async (req, res) => {
  const existing = await db.findRecordById(req.params.id);
  if (!existing) return res.status(404).json({ error: "Record not found" });
  if (existing.voided) return res.status(409).json({ error: "Already voided" });
  const r = await db.updateRecord(req.params.id, {
    voided: true,
    voidedBy: req.user.name,
    voidReason: String(req.body.reason || "Correction"),
  });
  await audit(existing.companyId, req.user.name, `${existing.kind} voided`, existing.kind, existing._id, r.voidReason);
  broadcastSync(existing.companyId, `${existing.kind}-voided`);
  res.json(r);
});

app.post("/api/records/:id/restore", ownerOrManager, async (req, res) => {
  const existing = await db.findRecordById(req.params.id);
  if (!existing) return res.status(404).json({ error: "Record not found" });
  const r = await db.updateRecord(req.params.id, {
    voided: false,
    voidedBy: "",
    voidReason: "",
  });
  await audit(existing.companyId, req.user.name, `${existing.kind} restored`, existing.kind, existing._id);
  broadcastSync(existing.companyId, `${existing.kind}-restored`);
  res.json(r);
});

app.delete("/api/records/:id", ownerOnly, async (req, res) => {
  const existing = await db.findRecordById(req.params.id);
  if (!existing) return res.status(404).json({ error: "Record not found" });
  await db.deleteRecord(req.params.id);
  await audit(existing.companyId, req.user.name, `${existing.kind} deleted`, existing.kind, existing._id, existing.serialNo || existing.data?.name || "");
  broadcastSync(existing.companyId, `${existing.kind}-deleted`);
  res.json({ ok: true, id: req.params.id });
});

// Bulk daily attendance update (idempotent per worker + date)
app.post("/api/attendance/bulk", canWrite, async (req, res) => {
  const company = await resolveCompany(req);
  const companyId = String(company._id);
  const date = req.body.date || todayIso();
  const entries = Array.isArray(req.body.entries) ? req.body.entries : [];
  if (!dateOK(date)) return res.status(400).json({ error: "Valid date required" });

  const existingAtt = await db.listRecords({ companyId, kind: "attendance", from: date, to: date, includeVoided: false });
  const results = [];

  for (const item of entries) {
    const workerName = String(item.workerName || "").trim();
    if (!workerName) continue;
    const match = existingAtt.find(
      (a) =>
        (item.workerId && String(a.data.workerId) === String(item.workerId)) ||
        String(a.data.workerName || "").trim().toLowerCase() === workerName.toLowerCase()
    );
    const check = normalizeAndValidateRecord("attendance", item);
    if (check.error) continue;

    if (match) {
      results.push(await db.updateRecord(String(match._id), { data: check.data, updatedByName: req.user.name }));
    } else {
      results.push(
        await db.createRecord({
          companyId,
          kind: "attendance",
          date,
          data: check.data,
          createdBy: String(req.user._id),
          createdByName: req.user.name,
        })
      );
    }
  }
  await audit(companyId, req.user.name, "Attendance saved", "attendance", date, `${results.length} workers`);
  broadcastSync(companyId, "attendance-updated");
  res.json({ ok: true, count: results.length });
});

// Module Queries
app.get("/api/ledger/:partyId", async (req, res) => {
  const company = await resolveCompany(req);
  const rows = await db.listRecords({ companyId: String(company._id), sort: "asc" });
  res.json(partyLedger(req.params.partyId, rows, req.query.asOf || "9999-12-31"));
});

app.get("/api/cashbook", async (req, res) => {
  const company = await resolveCompany(req);
  const rows = await db.listRecords({ companyId: String(company._id), sort: "asc" });
  res.json(
    cashbook(
      rows,
      company.openingCash || 0,
      req.query.date || todayIso(),
      company.openingOnline || 0
    )
  );
});

app.get("/api/stock", async (req, res) => {
  const company = await resolveCompany(req);
  const rows = await db.listRecords({ companyId: String(company._id), sort: "asc" });
  res.json(computeStock(rows, req.query.asOf || "9999-12-31"));
});

app.get("/api/wages/summary", async (req, res) => {
  const company = await resolveCompany(req);
  const rows = await db.listRecords({ companyId: String(company._id), sort: "asc" });
  res.json(computeWages(rows));
});

app.get("/api/holders/summary", async (req, res) => {
  const company = await resolveCompany(req);
  const rows = await db.listRecords({ companyId: String(company._id), sort: "asc" });
  res.json(computeHolders(rows));
});

app.get("/api/tractors/khaata", async (req, res) => {
  const company = await resolveCompany(req);
  const rows = await db.listRecords({ companyId: String(company._id), sort: "asc" });
  res.json(computeTractorKhaatas(rows, req.query.asOf || "9999-12-31"));
});

app.get("/api/dashboard", async (req, res) => {
  const company = await resolveCompany(req);
  const rows = await db.listRecords({ companyId: String(company._id), sort: "asc" });
  res.json(computeWorkspaceSummary(rows, company, req.query.date || todayIso()));
});

app.get("/api/reports/summary", async (req, res) => {
  const company = await resolveCompany(req);
  const rows = await db.listRecords({ companyId: String(company._id), sort: "asc" });
  res.json(
    computeReports(rows, company, req.query.from || "0000-00-00", req.query.to || "9999-12-31")
  );
});

app.get("/api/period-summary", async (req, res) => {
  const company = await resolveCompany(req);
  const from = req.query.from || todayIso();
  const to = req.query.to || todayIso();
  const rows = await db.listRecords({ companyId: String(company._id), sort: "asc" });
  const enriched = enrichRecords(active(rows), buildLookups(rows)).filter(
    (r) => !["item", "godown"].includes(r.kind) && r.date >= from && r.date <= to
  );
  const rep = computeReports(rows, company, from, to);

  const sales = enriched.filter((r) => r.kind === "sale");
  const itemBreakdownMap = new Map();
  for (const s of sales) {
    const key = s.data.itemName || s.data.brickType || "Bricks";
    const cur = itemBreakdownMap.get(key) || { item: key, quantity: 0, amount: 0, count: 0 };
    cur.quantity += Number(s.data.quantity || 0);
    cur.amount = money(cur.amount + Number(s.data.brickAmount || s.data.itemAmount || 0));
    cur.count += 1;
    itemBreakdownMap.set(key, cur);
  }

  res.json({
    from,
    to,
    pnl: rep.pnl,
    itemBreakdown: [...itemBreakdownMap.values()],
    records: enriched,
  });
});

app.get("/api/whatsapp-summary", async (req, res) => {
  const company = await resolveCompany(req);
  const date = req.query.date || todayIso();
  const lang = req.query.lang || company.language || "hi";
  const rows = await db.listRecords({ companyId: String(company._id), sort: "asc" });
  const ws = computeWorkspaceSummary(rows, company, date);
  const live = active(rows);
  const dayRaseeds = live.filter((r) => r.kind === "raseed" && r.date === date);
  const dayJalai = live.filter((r) => r.kind === "jalai" && r.date === date);

  const inr = (n) => "₹" + Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 });
  const topDues = [...ws.partyLedgers]
    .filter((p) => p.due > 0)
    .sort((a, b) => b.due - a.due)
    .slice(0, 5)
    .map((p) => `• ${p.partyName}: ${inr(p.due)}`)
    .join("\n");

  const text =
    lang === "hi"
      ? `*${company.businessName} — दैनिक हिसाब (${date})*\n` +
        `━━━━━━━━━━━━━━━\n` +
        `🧱 आज की बिक्री: *${inr(ws.todaySales)}*\n` +
        `🛒 आज की खरीद: *${inr(ws.todayPurchases)}*\n` +
        `💰 आज प्राप्त (Receipt): *${inr(ws.todayReceipts)}*\n` +
        `💸 आज भुगतान (Paid): *${inr(ws.todayPayments)}*\n` +
        `💵 नकद शेष (Cash): *${inr(ws.cashbook.closing)}*\n` +
        `🏦 ऑनलाइन/बैंक: *${inr(ws.cashbook.closingOnline)}*\n` +
        `📊 कुल बाज़ार बकाया (Dr): *${inr(ws.totalReceivables)}*\n` +
        `📉 कुल देय (Cr): *${inr(ws.totalPayables)}*\n` +
        `🏭 रसीद / पथाई: ${dayRaseeds.length} प्रविष्टि · जलाई: ${dayJalai.length}\n` +
        (topDues ? `\n*मुख्य बकाया:*\n${topDues}` : "")
      : `*${company.businessName} — Day Book (${date})*\n` +
        `━━━━━━━━━━━━━━━\n` +
        `🧱 Today Sales: *${inr(ws.todaySales)}*\n` +
        `🛒 Today Purchases: *${inr(ws.todayPurchases)}*\n` +
        `💰 Receipts: *${inr(ws.todayReceipts)}*\n` +
        `💸 Paid Out: *${inr(ws.todayPayments)}*\n` +
        `💵 Closing Cash: *${inr(ws.cashbook.closing)}*\n` +
        `🏦 Closing Online: *${inr(ws.cashbook.closingOnline)}*\n` +
        `📊 Total Receivable (Dr): *${inr(ws.totalReceivables)}*\n` +
        `📉 Total Payable (Cr): *${inr(ws.totalPayables)}*\n` +
        `🏭 Raseed Entries: ${dayRaseeds.length} · Jalai: ${dayJalai.length}\n` +
        (topDues ? `\n*Top Receivables:*\n${topDues}` : "");

  res.json({ date, text, whatsappNumber: company.whatsappNumber || "" });
});

app.get("/api/audit", ownerOrManager, async (req, res) => {
  const company = await resolveCompany(req);
  res.json(await db.listAudits(String(company._id), 500));
});

app.get("/api/backup", ownerOnly, async (req, res) => {
  const company = await resolveCompany(req);
  const now = new Date().toISOString();
  await db.updateCompany(String(company._id), { lastBackupAt: now });
  res.json(await db.exportBackup());
});

app.get("/api/backup/visual", ownerOnly, async (req, res) => {
  const company = await resolveCompany(req);
  const cid = String(company._id);
  const rows = await db.listRecords({ companyId: cid, sort: "asc" });
  const today = todayIso();
  const summary = computeWorkspaceSummary(rows, company, today);
  const reports = computeReports(rows, company, "2000-01-01", "2099-12-31");
  const enriched = enrichRecords(active(rows));
  const backupPayload = await db.exportBackup();
  const generatedAt = new Date().toISOString();
  await db.updateCompany(cid, { lastBackupAt: generatedAt });
  const html = buildVisualBackupHtml({
    company,
    summary,
    reports,
    records: enriched,
    backupPayload,
    generatedAt,
  });
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="brickfield-hisab-backup-${today}.html"`
  );
  res.send(html);
});

app.post("/api/restore", ownerOnly, async (req, res) => {
  if (!req.body || !Array.isArray(req.body.records)) {
    return res.status(400).json({ error: "Invalid backup JSON format" });
  }
  const result = await db.restoreBackup(req.body);
  await audit("default", req.user.name, "Backup restored", "system", "", `${result.records} records`);
  res.json({ ok: true, ...result });
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
app.use(express.static(path.resolve(__dirname, "../dist")));
app.get("*", (_, res) => {
  res.sendFile(path.resolve(__dirname, "../dist/index.html"));
});

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: err.message || "Server error. Check server logs." });
});

const port = process.env.PORT || 4000;
const dbMode = await initDatabase();
app.listen(port, () =>
  console.log(`BrickField Hisab API listening on ${port} (db: ${dbMode})`)
);
