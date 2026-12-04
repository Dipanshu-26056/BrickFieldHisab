import "dotenv/config";
import express from "express";
import mongoose from "mongoose";
import cors from "cors";
import helmet from "helmet";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { Business, User, Record, Audit } from "./models.js";
import { partyLedger, cashbook, active, money } from "./accounting.js";

const app = express();

app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_ORIGIN?.split(",") || true }));
app.use(express.json({ limit: "5mb" }));

const auth = async (req, res, next) => {
  try {
    const token = (req.headers.authorization || "").replace(/^Bearer /, "");
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(payload.uid);

    if (!user || !user.active) {
      return res.status(401).json({ error: "Account inactive" });
    }

    req.user = user;
    next();
  } catch {
    return res.status(401).json({ error: "Please login again" });
  }
};

const owner = (req, res, next) =>
  req.user.role === "owner"
    ? next()
    : res.status(403).json({ error: "Owner permission required" });

const audit = (actor, action, recordId = "", detail = "") =>
  Audit.create({ actor, action, recordId, detail });

const allRecords = () => Record.find().sort({ date: 1, createdAt: 1 }).lean();
const dateOK = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || "");
const positive = (n) => Number.isFinite(Number(n)) && Number(n) > 0;

const createRecord = async (req, kind, date, data) =>
  Record.create({ kind, date, data, createdBy: req.user._id });

app.get("/api/health", (_, res) =>
  res.json({ ok: true, service: "Bhatta Hisab API" })
);

app.get("/api/setup-status", async (_, res) =>
  res.json({ setup: (await User.countDocuments()) > 0 })
);

app.post("/api/setup", async (req, res) => {
  if (await User.countDocuments()) {
    return res.status(409).json({ error: "Owner already created" });
  }

  const { name, pin, businessName } = req.body;

  if (!name || !/^\d{4,6}$/.test(String(pin))) {
    return res.status(400).json({ error: "Name and 4–6 digit PIN required" });
  }

  const user = await User.create({
    name,
    role: "owner",
    pinHash: await bcrypt.hash(String(pin), 12),
  });

  await Business.create({ businessName: businessName || "My Brickfield" });

  const token = jwt.sign({ uid: user._id }, process.env.JWT_SECRET, {
    expiresIn: "12h",
  });

  await audit(name, "Initial owner setup");

  res.json({ token, user: { id: user._id, name: user.name, role: user.role } });
});

app.post("/api/login", async (req, res) => {
  const user = await User.findOne({ name: req.body.name, active: true });

  if (
    !user ||
    !(await bcrypt.compare(String(req.body.pin || ""), user.pinHash))
  ) {
    return res.status(401).json({ error: "Incorrect name or PIN" });
  }

  const token = jwt.sign({ uid: user._id }, process.env.JWT_SECRET, {
    expiresIn: "12h",
  });

  await audit(user.name, "Login");

  res.json({ token, user: { id: user._id, name: user.name, role: user.role } });
});

app.use("/api", (req, res, next) =>
  ["/health", "/setup-status", "/setup", "/login"].includes(req.path)
    ? next()
    : auth(req, res, next)
);

app.get("/api/me", (req, res) =>
  res.json({ id: req.user._id, name: req.user.name, role: req.user.role })
);

app.get("/api/business", async (_, res) =>
  res.json(await Business.findOne().lean())
);

app.patch("/api/business", owner, async (req, res) => {
  const b = await Business.findOneAndUpdate(
    {},
    { $set: req.body },
    { new: true, upsert: true }
  );

  await audit(req.user.name, "Business settings changed");
  res.json(b);
});

app.get("/api/users", owner, async (_, res) =>
  res.json(await User.find().select("-pinHash").lean())
);

app.post("/api/users", owner, async (req, res) => {
  const { name, pin } = req.body;

  if (!name || !/^\d{4,6}$/.test(String(pin))) {
    return res.status(400).json({ error: "Name and 4–6 digit PIN required" });
  }

  const u = await User.create({
    name,
    pinHash: await bcrypt.hash(String(pin), 12),
    role: "accountant",
  });

  await audit(req.user.name, "Accountant added", u.id, name);
  res.status(201).json({ id: u.id, name: u.name, role: u.role });
});

app.patch("/api/users/:id", owner, async (req, res) => {
  const u = await User.findById(req.params.id);

  if (!u || u.role === "owner") {
    return res.status(404).json({ error: "Account not found" });
  }

  u.active = !!req.body.active;
  await u.save();

  await audit(req.user.name, "Account status changed", u.id, String(u.active));
  res.json({ ok: true });
});

app.get("/api/records", async (req, res) => {
  const q = {};

  if (req.query.kind) q.kind = req.query.kind;

  if (req.query.from || req.query.to) q.date = {};
  if (req.query.from) q.date.$gte = req.query.from;
  if (req.query.to) q.date.$lte = req.query.to;

  res.json(await Record.find(q).sort({ date: -1, createdAt: -1 }).lean());
});

app.post("/api/records/:kind", async (req, res) => {
  const { date, data } = req.body;
  const kind = req.params.kind;

  if (!dateOK(date) || !data || typeof data !== "object") {
    return res.status(400).json({ error: "Valid date and data are required" });
  }

  const allowed = [
    "party",
    "sale",
    "payment",
    "expense",
    "holder",
    "holder-tx",
    "tractor",
    "driver",
    "wage",
    "wage-payment",
    "delivery",
    "supplier",
    "purchase",
  ];

  if (!allowed.includes(kind)) {
    return res.status(400).json({ error: "Unsupported record type" });
  }

  if (kind === "sale") {
    const paidAmount = Number(data.paidAmount || 0);

    if (
      !data.partyId ||
      !["Awaal", "Doem", "Teem"].includes(data.brickType) ||
      !positive(data.quantity) ||
      !positive(data.rate) ||
      !Number.isFinite(Number(data.deliveryCharge || 0)) ||
      Number(data.deliveryCharge || 0) < 0 ||
      !Number.isFinite(paidAmount) ||
      paidAmount < 0
    ) {
      return res.status(400).json({
        error:
          "Sale needs party, brick type, quantity, rate, non-negative delivery charge and paid amount",
      });
    }

    data.brickAmount = money(
      (Number(data.quantity) / 1000) * Number(data.rate)
    );
    data.total = money(data.brickAmount + Number(data.deliveryCharge || 0));

    if (paidAmount > data.total) {
      return res.status(400).json({
        error: "Paid amount cannot exceed sale total",
      });
    }

    if (paidAmount > 0 && !["cash", "online"].includes(data.paidMode)) {
      return res.status(400).json({
        error: "Choose cash or online for the sale payment",
      });
    }

    data.paidAmount = money(paidAmount);
    data.paidMode = paidAmount > 0 ? data.paidMode : "";
  }

  if (
    ["payment", "expense", "holder-tx", "wage-payment"].includes(kind) &&
    !positive(data.amount)
  ) {
    return res.status(400).json({ error: "Amount must be greater than zero" });
  }

  if (kind === "party" && (!data.name || Number(data.openingDue || 0) < 0)) {
    return res.status(400).json({
      error: "Party name and non-negative opening due required",
    });
  }

  if (kind === "wage") {
    if (!String(data.workerName || "").trim() || !positive(data.rate)) {
      return res.status(400).json({
        error: "Worker name and wage amount owed are required",
      });
    }

    data.workerName = String(data.workerName).trim();
    data.rate = money(data.rate);
    data.quantity = Number(data.quantity || 0);
  }

  if (kind === "wage-payment") {
    if (!String(data.workerName || "").trim()) {
      return res.status(400).json({ error: "Worker name is required" });
    }

    if (!["cash", "online"].includes(data.mode)) {
      return res.status(400).json({ error: "Choose cash or online payment mode" });
    }

    data.workerName = String(data.workerName).trim();
    data.amount = money(data.amount);
  }

  if (kind === "delivery") {
    const charge = Number(data.charge || 0);
    const paidAmount = Number(data.paidAmount || 0);

    if (
      !data.partyId ||
      !Number.isFinite(charge) ||
      charge < 0 ||
      !Number.isFinite(paidAmount) ||
      paidAmount < 0 ||
      paidAmount > charge
    ) {
      return res.status(400).json({
        error:
          "Delivery needs a party, non-negative charge, and paid amount no greater than the charge",
      });
    }

    if (paidAmount > 0 && !["cash", "online"].includes(data.paidMode)) {
      return res.status(400).json({
        error: "Choose cash or online for the delivery payment",
      });
    }

    data.charge = money(charge);
    data.paidAmount = money(paidAmount);
    data.paidMode = paidAmount > 0 ? data.paidMode : "";
    data.partyName = String(data.partyName || "").trim();
  }

  const rec = await createRecord(req, kind, date, data);

  await audit(
    req.user.name,
    `${kind} created`,
    rec.id,
    JSON.stringify(data).slice(0, 500)
  );

  res.status(201).json(rec);
});

app.post("/api/records/:id/void", owner, async (req, res) => {
  const r = await Record.findById(req.params.id);

  if (!r) return res.status(404).json({ error: "Record not found" });
  if (r.voided) return res.status(409).json({ error: "Already voided" });

  r.voided = true;
  r.voidedBy = req.user.name;
  r.voidReason = String(req.body.reason || "Correction");
  await r.save();

  await audit(req.user.name, "Record voided", r.id, r.voidReason);
  res.json(r);
});

app.get("/api/ledger/:partyId", async (req, res) => {
  const rows = await allRecords();
  res.json(
    partyLedger(req.params.partyId, rows, req.query.asOf || "9999-12-31")
  );
});

app.get("/api/cashbook", async (req, res) => {
  const b = await Business.findOne().lean();
  const rows = await allRecords();

  res.json(
    cashbook(
      rows,
      b?.openingCash || 0,
      req.query.date || new Date().toISOString().slice(0, 10)
    )
  );
});

app.get("/api/dashboard", async (req, res) => {
  const date = req.query.date || new Date().toISOString().slice(0, 10);
  const rows = await allRecords();
  const live = active(rows);

  const todays = live.filter((r) => r.kind === "sale" && r.date === date);

  const types = ["Awaal", "Doem", "Teem"].map((type) => ({
    type,
    quantity: todays
      .filter((x) => x.data.brickType === type)
      .reduce((sum, x) => sum + Number(x.data.quantity), 0),
    amount: money(
      todays
        .filter((x) => x.data.brickType === type)
        .reduce((sum, x) => sum + Number(x.data.brickAmount), 0)
    ),
  }));

  const parties = live.filter((r) => r.kind === "party");
  const ledgers = parties.map((p) => ({
    id: p._id,
    name: p.data.name,
    ...partyLedger(p._id, rows, date),
  }));

  const unpaid = live
    .filter((r) => r.kind === "expense" && r.data.status === "unpaid")
    .reduce((sum, x) => sum + Number(x.data.amount), 0);

  res.json({
    date,
    types,
    totalSales: money(todays.reduce((sum, x) => sum + Number(x.data.total), 0)),
    outstanding: money(ledgers.reduce((sum, x) => sum + x.due, 0)),
    advances: money(ledgers.reduce((sum, x) => sum + x.advance, 0)),
    unpaidExpenses: money(unpaid),
    parties: ledgers,
  });
});

app.get("/api/reports/summary", async (req, res) => {
  const from = req.query.from || "0000-00-00";
  const to = req.query.to || "9999-12-31";
  const rows = active(await allRecords());
  const inRange = rows.filter((r) => r.date >= from && r.date <= to);

  const sum = (kind, fn) =>
    money(
      inRange
        .filter((r) => r.kind === kind)
        .reduce((total, r) => total + fn(r), 0)
    );

  res.json({
    from,
    to,
    sales: sum("sale", (r) => r.data.total || 0),
    brickSales: sum("sale", (r) => r.data.brickAmount || 0),
    deliveryIncome: sum("sale", (r) => r.data.deliveryCharge || 0),
    receipts: sum("payment", (r) =>
      r.data.paymentType === "payment" ? r.data.amount : 0
    ),
    advances: sum("payment", (r) =>
      r.data.paymentType === "advance" ? r.data.amount : 0
    ),
    expenses: sum("expense", (r) =>
      r.data.status === "paid" ? r.data.amount : 0
    ),
    unpaidExpenses: sum("expense", (r) =>
      r.data.status === "unpaid" ? r.data.amount : 0
    ),
  });
});

app.get("/api/backup", owner, async (_, res) => {
  const [business, users, records, auditLog] = await Promise.all([
    Business.find().lean(),
    User.find().select("-pinHash").lean(),
    Record.find().lean(),
    Audit.find().sort({ at: 1 }).lean(),
  ]);

  res.json({
    exportedAt: new Date().toISOString(),
    business,
    users,
    records,
    auditLog,
  });
});

app.get("/api/audit", owner, async (_, res) =>
  res.json(await Audit.find().sort({ at: -1 }).limit(500).lean())
);

const path = await import("node:path");
const { fileURLToPath } = await import("node:url");
const __dirname = path.dirname(fileURLToPath(import.meta.url));

app.use(express.static(path.resolve(__dirname, "../dist")));

app.get("*", (req, res) => {
  res.sendFile(path.resolve(__dirname, "../dist/index.html"));
});

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: "Server error. Check server logs." });
});

const port = process.env.PORT || 4000;

await mongoose.connect(process.env.MONGODB_URI);
app.listen(port, () => console.log(`Bhatta Hisab API listening on ${port}`));
