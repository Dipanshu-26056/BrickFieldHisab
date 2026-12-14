import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import { Business, User, Record, Audit } from "./models.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOCAL_DB_PATH = path.resolve(__dirname, "../data/brickfield-hisab.json");

const newId = () => crypto.randomBytes(12).toString("hex");
const nowIso = () => new Date().toISOString();

const emptyLocalDb = () => ({
  businesses: [],
  users: [],
  records: [],
  audits: [],
});

class LocalFileStore {
  constructor(filePath) {
    this.filePath = filePath;
    this.state = emptyLocalDb();
    this.load();
  }

  load() {
    try {
      if (fs.existsSync(this.filePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.filePath, "utf8"));
        this.state = {
          businesses: Array.isArray(parsed.businesses) ? parsed.businesses : [],
          users: Array.isArray(parsed.users) ? parsed.users : [],
          records: Array.isArray(parsed.records) ? parsed.records : [],
          audits: Array.isArray(parsed.audits) ? parsed.audits : [],
        };
      }
    } catch {
      this.state = emptyLocalDb();
    }
  }

  save() {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), "utf8");
    fs.renameSync(tmp, this.filePath);
  }
}

let mode = "local";
let localStore = null;

export async function initDatabase() {
  const uri = process.env.MONGODB_URI;
  const forceLocal = process.env.USE_LOCAL_DB === "true";

  if (uri && !forceLocal) {
    try {
      await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
      mode = "mongodb";
      return mode;
    } catch (err) {
      const strictMongo =
        process.env.REQUIRE_MONGODB === "true" ||
        process.env.NODE_ENV === "production" ||
        process.env.RENDER === "true";
      if (strictMongo) {
        throw err;
      }
      console.warn(
        `MongoDB unreachable (${err.message}). Falling back to local file store at ${LOCAL_DB_PATH}`
      );
    }
  }

  localStore = new LocalFileStore(process.env.LOCAL_DB_PATH || LOCAL_DB_PATH);
  mode = "local";
  return mode;
}

export const getDbMode = () => mode;

const sortByDateAsc = (a, b) =>
  String(a.date || "").localeCompare(String(b.date || "")) ||
  new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();

const sortByDateDesc = (a, b) => -sortByDateAsc(a, b);

const stripPin = (u) => {
  if (!u) return null;
  const { pinHash, ...rest } = u;
  return rest;
};

export const db = {
  async countUsers() {
    if (mode === "mongodb") return User.countDocuments();
    return localStore.state.users.length;
  },

  async findUserByName(name) {
    if (mode === "mongodb") {
      return User.findOne({ name, active: true }).lean();
    }
    return (
      localStore.state.users.find(
        (u) => u.name.toLowerCase() === String(name || "").trim().toLowerCase() && u.active
      ) || null
    );
  },

  async findUserById(id) {
    if (mode === "mongodb") {
      return User.findById(id).lean();
    }
    return localStore.state.users.find((u) => String(u._id) === String(id)) || null;
  },

  async listUsers() {
    if (mode === "mongodb") {
      return User.find().select("-pinHash").sort({ createdAt: 1 }).lean();
    }
    return localStore.state.users.map(stripPin);
  },

  async createUser(payload) {
    if (mode === "mongodb") {
      const u = await User.create(payload);
      return stripPin(u.toObject());
    }
    const ts = nowIso();
    const doc = {
      _id: newId(),
      role: "accountant",
      phone: "",
      readOnly: false,
      permissions: ["*"],
      active: true,
      ...payload,
      createdAt: ts,
      updatedAt: ts,
    };
    localStore.state.users.push(doc);
    localStore.save();
    return stripPin(doc);
  },

  async updateUser(id, updates) {
    if (mode === "mongodb") {
      return User.findByIdAndUpdate(id, { $set: updates }, { new: true })
        .select("-pinHash")
        .lean();
    }
    const idx = localStore.state.users.findIndex((u) => String(u._id) === String(id));
    if (idx === -1) return null;
    localStore.state.users[idx] = {
      ...localStore.state.users[idx],
      ...updates,
      updatedAt: nowIso(),
    };
    localStore.save();
    return stripPin(localStore.state.users[idx]);
  },

  async listCompanies() {
    if (mode === "mongodb") {
      return Business.find().sort({ createdAt: 1 }).lean();
    }
    return [...localStore.state.businesses];
  },

  async findCompanyById(id) {
    if (mode === "mongodb") {
      if (!id || id === "default") return Business.findOne().sort({ createdAt: 1 }).lean();
      return Business.findById(id).lean();
    }
    if (!id || id === "default") return localStore.state.businesses[0] || null;
    return (
      localStore.state.businesses.find((b) => String(b._id) === String(id)) ||
      localStore.state.businesses[0] ||
      null
    );
  },

  async createCompany(payload) {
    if (mode === "mongodb") {
      const c = await Business.create(payload);
      return c.toObject();
    }
    const ts = nowIso();
    const doc = {
      _id: newId(),
      businessName: "My Brickfield",
      address: "",
      phone: "",
      gstin: "",
      whatsappNumber: "",
      language: "hi",
      financialYearStart: "2026-04-01",
      activeFinancialYear: "2026-27",
      openingCash: 0,
      openingOnline: 0,
      invoicePrefix: "INV",
      purchasePrefix: "PUR",
      voucherPrefix: "VCH",
      raseedPrefix: "RSD",
      jalaiPrefix: "JAL",
      gedaPrefix: "GED",
      isDefault: localStore.state.businesses.length === 0,
      ...payload,
      createdAt: ts,
      updatedAt: ts,
    };
    localStore.state.businesses.push(doc);
    localStore.save();
    return doc;
  },

  async updateCompany(id, updates) {
    if (mode === "mongodb") {
      if (!id || id === "default") {
        return Business.findOneAndUpdate({}, { $set: updates }, { new: true, upsert: true }).lean();
      }
      return Business.findByIdAndUpdate(id, { $set: updates }, { new: true }).lean();
    }
    let idx =
      !id || id === "default"
        ? 0
        : localStore.state.businesses.findIndex((b) => String(b._id) === String(id));
    if (idx === -1 || !localStore.state.businesses[idx]) {
      return this.createCompany(updates);
    }
    localStore.state.businesses[idx] = {
      ...localStore.state.businesses[idx],
      ...updates,
      updatedAt: nowIso(),
    };
    localStore.save();
    return localStore.state.businesses[idx];
  },

  async listRecords({ companyId, kind, from, to, includeVoided = true, sort = "desc" } = {}) {
    if (mode === "mongodb") {
      const q = {};
      if (companyId) {
        const defaultComp = await Business.findOne().sort({ createdAt: 1 }).lean();
        if (defaultComp && String(defaultComp._id) === String(companyId)) {
          q.$or = [{ companyId: String(companyId) }, { companyId: "default" }, { companyId: { $exists: false } }];
        } else {
          q.companyId = String(companyId);
        }
      }
      if (kind) q.kind = kind;
      if (!includeVoided) q.voided = { $ne: true };
      if (from || to) q.date = {};
      if (from) q.date.$gte = from;
      if (to) q.date.$lte = to;
      const dir = sort === "asc" ? 1 : -1;
      return Record.find(q).sort({ date: dir, createdAt: dir }).lean();
    }

    const defaultCompId = localStore.state.businesses[0]?._id;
    let rows = localStore.state.records.filter((r) => {
      if (companyId) {
        const recCid = r.companyId || "default";
        const matchesDefault =
          defaultCompId &&
          String(companyId) === String(defaultCompId) &&
          (recCid === "default" || recCid === String(defaultCompId));
        if (!matchesDefault && String(recCid) !== String(companyId)) return false;
      }
      if (kind && r.kind !== kind) return false;
      if (!includeVoided && r.voided) return false;
      if (from && r.date < from) return false;
      if (to && r.date > to) return false;
      return true;
    });
    rows = [...rows].sort(sort === "asc" ? sortByDateAsc : sortByDateDesc);
    return rows;
  },

  async findRecordById(id) {
    if (mode === "mongodb") {
      return Record.findById(id).lean();
    }
    return localStore.state.records.find((r) => String(r._id) === String(id)) || null;
  },

  async createRecord(payload) {
    if (mode === "mongodb") {
      const r = await Record.create(payload);
      return r.toObject();
    }
    const ts = nowIso();
    const doc = {
      _id: newId(),
      companyId: "default",
      serialNo: "",
      voided: false,
      voidedBy: "",
      voidReason: "",
      ...payload,
      createdAt: ts,
      updatedAt: ts,
    };
    localStore.state.records.push(doc);
    localStore.save();
    return doc;
  },

  async updateRecord(id, updates) {
    if (mode === "mongodb") {
      return Record.findByIdAndUpdate(id, { $set: updates }, { new: true }).lean();
    }
    const idx = localStore.state.records.findIndex((r) => String(r._id) === String(id));
    if (idx === -1) return null;
    localStore.state.records[idx] = {
      ...localStore.state.records[idx],
      ...updates,
      updatedAt: nowIso(),
    };
    localStore.save();
    return localStore.state.records[idx];
  },

  async deleteRecord(id) {
    if (mode === "mongodb") {
      return Record.findByIdAndDelete(id).lean();
    }
    const idx = localStore.state.records.findIndex((r) => String(r._id) === String(id));
    if (idx === -1) return null;
    const [removed] = localStore.state.records.splice(idx, 1);
    localStore.save();
    return removed;
  },

  async addAudit(entry) {
    if (mode === "mongodb") {
      return Audit.create(entry);
    }
    const doc = {
      _id: newId(),
      companyId: "default",
      recordKind: "",
      recordId: "",
      detail: "",
      at: nowIso(),
      ...entry,
    };
    localStore.state.audits.push(doc);
    localStore.save();
    return doc;
  },

  async listAudits(companyId, limit = 500) {
    if (mode === "mongodb") {
      const q = {};
      if (companyId) {
        const defaultComp = await Business.findOne().sort({ createdAt: 1 }).lean();
        if (defaultComp && String(defaultComp._id) === String(companyId)) {
          q.$or = [{ companyId: String(companyId) }, { companyId: "default" }, { companyId: { $exists: false } }];
        } else {
          q.companyId = String(companyId);
        }
      }
      return Audit.find(q).sort({ at: -1 }).limit(limit).lean();
    }
    const defaultCompId = localStore.state.businesses[0]?._id;
    return localStore.state.audits
      .filter((a) => {
        if (!companyId) return true;
        const acid = a.companyId || "default";
        if (
          defaultCompId &&
          String(companyId) === String(defaultCompId) &&
          (acid === "default" || acid === String(defaultCompId))
        ) {
          return true;
        }
        return String(acid) === String(companyId);
      })
      .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
      .slice(0, limit);
  },

  async exportBackup() {
    const [businesses, users, records, auditLog] = await Promise.all([
      this.listCompanies(),
      this.listUsers(),
      this.listRecords({ includeVoided: true, sort: "asc" }),
      this.listAudits(null, 5000),
    ]);
    return {
      version: 2,
      exportedAt: nowIso(),
      businesses,
      users,
      records,
      auditLog,
    };
  },

  async restoreBackup(payload) {
    const businesses = Array.isArray(payload.businesses)
      ? payload.businesses
      : Array.isArray(payload.business)
      ? payload.business
      : [];
    const records = Array.isArray(payload.records) ? payload.records : [];
    const audits = Array.isArray(payload.auditLog) ? payload.auditLog : [];

    if (mode === "mongodb") {
      if (businesses.length) {
        await Business.deleteMany({});
        await Business.insertMany(businesses);
      }
      await Record.deleteMany({});
      if (records.length) await Record.insertMany(records);
      if (audits.length) {
        await Audit.deleteMany({});
        await Audit.insertMany(audits);
      }
      return { businesses: businesses.length, records: records.length };
    }

    if (businesses.length) localStore.state.businesses = businesses;
    localStore.state.records = records;
    if (audits.length) localStore.state.audits = audits;
    localStore.save();
    return { businesses: businesses.length, records: records.length };
  },
};
