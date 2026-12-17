import React, { useMemo, useState } from "react";
import { X, Upload, Trash2, RotateCcw, Ban } from "lucide-react";
import { api, fileToMediaDataUrl, rupee, today } from "../api.js";

const buildInitialForm = (kind, record, prefill = {}, lookups = {}) => {
  const d = record?.data || {};
  const base = {
    date: record?.date || prefill.date || today(),
    serialNo: record?.serialNo || "",
    ...prefill,
    ...d,
  };
  if (record && !base.tractorId && base.tractorName) {
    base.tractorId = "__custom__";
  }
  if (record && !base.supplierId && base.supplierName) {
    base.supplierId = "__custom__";
  }

  if (kind === "sale" && !base.itemId && lookups.items?.length) {
    const firstBrick =
      lookups.items.find((i) => i.data.name.toLowerCase().includes("awaal")) ||
      lookups.items[0];
    if (firstBrick && !record) {
      base.itemId = String(firstBrick._id);
      base.brickType = firstBrick.data.name;
      base.unit = firstBrick.data.unit || "per 1000";
      base.rate = base.rate ?? firstBrick.data.defaultRate ?? "";
      base.godownId = base.godownId || firstBrick.data.defaultGodownId || lookups.godowns?.[0]?._id || "";
    }
  }
  if (kind === "purchase" && !base.itemId && lookups.items?.length && !record) {
    const fuel =
      lookups.items.find((i) => i.data.category === "fuel") || lookups.items[0];
    if (fuel) {
      base.itemId = String(fuel._id);
      base.unit = fuel.data.unit || "Ton";
      base.rate = base.rate ?? fuel.data.defaultRate ?? "";
      base.godownId = base.godownId || fuel.data.defaultGodownId || lookups.godowns?.[0]?._id || "";
    }
  }
  if (kind === "raseed" && !record) {
    base.workType = base.workType || "pather";
    base.wageBasis =
      base.wageBasis ||
      (["bharai", "nikashi"].includes(base.workType) ? "per-line" : "per-1000");
    base.unit = base.unit || "per 1000";
    if (!base.itemId && lookups.items?.length) {
      const kacha =
        lookups.items.find((i) => i.data.name.toLowerCase().includes("kacha")) ||
        lookups.items[0];
      if (kacha) {
        base.itemId = String(kacha._id);
        base.targetGodownId = kacha.data.defaultGodownId || lookups.godowns?.[0]?._id || "";
      }
    }
  }
  if (kind === "jalai" && !record) {
    base.kilnType = base.kilnType || "Zigzag";
    const coal = lookups.items?.find((i) => i.data.name.toLowerCase().includes("coal"));
    const kacha = lookups.items?.find((i) => i.data.name.toLowerCase().includes("kacha"));
    if (coal) {
      base.fuelItemId = String(coal._id);
      base.fuelGodownId = coal.data.defaultGodownId || lookups.godowns?.[0]?._id || "";
    }
    if (kacha) {
      base.kachaItemId = String(kacha._id);
      base.kilnGodownId = lookups.godowns?.[1]?._id || lookups.godowns?.[0]?._id || "";
    }
    base.outputGodownId = lookups.godowns?.[0]?._id || "";
  }
  return base;
};

function PartySelect({ label, required = true, value, parties, onChange, newPartyName, onNewPartyName }) {
  return (
    <div className="field">
      <label>{label}</label>
      <select
        value={value || ""}
        required={required && value !== "__new__"}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">-- Select Party --</option>
        <option value="__new__">+ Quick Create New Party</option>
        {parties.map((p) => (
          <option key={p._id} value={p._id}>
            {p.data.name} ({p.data.partyType})
          </option>
        ))}
      </select>
      {value === "__new__" && (
        <input
          style={{ marginTop: 6 }}
          placeholder="Enter new party name..."
          value={newPartyName}
          onChange={(e) => onNewPartyName(e.target.value)}
          required
        />
      )}
    </div>
  );
}

function TractorSelect({
  label = "Tractor (Optional)",
  value,
  tractorName,
  tractors,
  onChange,
  onTractorNameChange,
  newTractorName,
  onNewTractorName,
  newTractorDriver,
  onNewTractorDriver,
}) {
  return (
    <div className="field">
      <label>{label}</label>
      <select value={value || ""} onChange={(e) => onChange(e.target.value)}>
        <option value="">-- None --</option>
        <option value="__new__">+ Create New Tractor Account</option>
        <option value="__custom__">Enter Tractor Name (One-time)</option>
        {tractors.map((tr) => (
          <option key={tr._id} value={tr._id}>
            {tr.data.name}
            {tr.data.driverName ? ` (${tr.data.driverName})` : ""}
          </option>
        ))}
      </select>
      {value === "__new__" && (
        <div style={{ display: "grid", gap: 6, marginTop: 6 }}>
          <input
            placeholder="New tractor name / reg no. *"
            value={newTractorName}
            onChange={(e) => onNewTractorName(e.target.value)}
            required
          />
          <input
            placeholder="Assigned driver (optional)"
            value={newTractorDriver}
            onChange={(e) => onNewTractorDriver(e.target.value)}
          />
        </div>
      )}
      {value === "__custom__" && (
        <input
          style={{ marginTop: 6 }}
          placeholder="Enter tractor name / number..."
          value={tractorName || ""}
          onChange={(e) => onTractorNameChange(e.target.value)}
          required
        />
      )}
    </div>
  );
}

function ProofField({ proof, onUpload, onRemove }) {
  return (
    <div className="field full">
      <label>Receipt / Slip Photo or Video Proof (Optional)</label>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <label className="btn btn-sm" style={{ margin: 0, cursor: "pointer" }}>
          <Upload size={14} /> Attach Photo/Video
          <input
            type="file"
            accept="image/*,video/*"
            style={{ display: "none" }}
            onChange={onUpload}
          />
        </label>
        {proof && (
          <>
            {proof.startsWith("data:video") ? (
              <span className="badge badge-indigo">Video Attached</span>
            ) : (
              <img src={proof} alt="Proof" className="proof-thumb" />
            )}
            <button
              type="button"
              className="btn btn-sm btn-danger"
              onClick={onRemove}
            >
              Remove
            </button>
          </>
        )}
      </div>
    </div>
  );
}

export default function RecordModal({
  modal,
  records,
  user,
  t,
  onClose,
  onSaved,
}) {
  const { kind, title, record, prefill } = modal;
  const isEdit = Boolean(record?._id);

  const live = useMemo(() => records.filter((r) => !r.voided), [records]);
  const parties = useMemo(() => live.filter((r) => r.kind === "party"), [live]);
  const items = useMemo(() => live.filter((r) => r.kind === "item"), [live]);
  const godowns = useMemo(() => live.filter((r) => r.kind === "godown"), [live]);
  const tractors = useMemo(() => live.filter((r) => r.kind === "tractor"), [live]);
  const drivers = useMemo(() => live.filter((r) => r.kind === "driver"), [live]);
  const workers = useMemo(() => live.filter((r) => r.kind === "worker"), [live]);
  const holders = useMemo(() => live.filter((r) => r.kind === "holder"), [live]);

  const [form, setForm] = useState(() =>
    buildInitialForm(kind, record, prefill, { items, godowns })
  );
  const [newPartyName, setNewPartyName] = useState("");
  const [newSupplierName, setNewSupplierName] = useState("");
  const [newTractorName, setNewTractorName] = useState("");
  const [newTractorDriver, setNewTractorDriver] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const onSelectItem = (itemId, targetField = "itemId") => {
    const it = items.find((i) => String(i._id) === String(itemId));
    setForm((f) => ({
      ...f,
      [targetField]: itemId,
      ...(targetField === "itemId" && it
        ? {
            brickType: it.data.name,
            unit: it.data.unit || "per 1000",
            rate: f.rate || it.data.defaultRate || "",
            godownId: f.godownId || it.data.defaultGodownId || godowns[0]?._id || "",
            targetGodownId: f.targetGodownId || it.data.defaultGodownId || godowns[0]?._id || "",
          }
        : {}),
    }));
  };

  // Live calculations preview
  const liveCalc = useMemo(() => {
    const qty = Number(form.quantity || 0);
    const rate = Number(form.rate !== "" && form.rate != null ? form.rate : form.prevRate || 0);
    if (kind === "raseed") {
      const basis = form.wageBasis || (["bharai", "nikashi"].includes(form.workType) ? "per-line" : "per-1000");
      const baseAmt =
        basis === "manual" && form.manualTotal
          ? Number(form.totalAmount || 0)
          : basis === "per-1000"
          ? (qty / 1000) * rate
          : qty * rate;
      return {
        baseAmt: Math.round(baseAmt * 100) / 100,
        total: Math.round(baseAmt * 100) / 100,
      };
    }
    const isThousand = String(form.unit || "per 1000").includes("1000");
    const baseAmt = isThousand ? (qty / 1000) * rate : qty * rate;
    const extra = Number(form.deliveryCharge || form.freightCharge || 0);
    return {
      baseAmt: Math.round(baseAmt * 100) / 100,
      total: Math.round((baseAmt + extra) * 100) / 100,
    };
  }, [kind, form.quantity, form.rate, form.prevRate, form.unit, form.wageBasis, form.workType, form.manualTotal, form.totalAmount, form.deliveryCharge, form.freightCharge]);

  const handleProof = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await fileToMediaDataUrl(file);
      set("proof", dataUrl);
      set("proofAt", new Date().toISOString());
    } catch (ex) {
      setErr(ex.message);
    }
  };

  const ensurePartyId = async (defaultType = "customer") => {
    if (form.partyId && form.partyId !== "__new__") return form.partyId;
    const name = newPartyName.trim();
    if (!name) return "";
    const existing = parties.find(
      (p) => p.data.name.trim().toLowerCase() === name.toLowerCase()
    );
    if (existing) return String(existing._id);
    const created = await api("/records/party", {
      method: "POST",
      body: JSON.stringify({
        date: form.date || today(),
        data: { name, partyType: defaultType, openingBalance: 0, openingType: "dr" },
      }),
    });
    return String(created._id);
  };

  const ensureTractorInfo = async () => {
    if (form.tractorId === "__new__") {
      const name = newTractorName.trim();
      if (!name) return { tractorId: "", tractorName: "" };
      const existing = tractors.find(
        (tr) => tr.data.name.trim().toLowerCase() === name.toLowerCase()
      );
      if (existing) {
        return { tractorId: String(existing._id), tractorName: existing.data.name };
      }
      const created = await api("/records/tractor", {
        method: "POST",
        body: JSON.stringify({
          date: form.date || today(),
          data: { name, driverName: newTractorDriver.trim() },
        }),
      });
      return { tractorId: String(created._id), tractorName: name };
    }
    if (form.tractorId === "__custom__") {
      return { tractorId: "", tractorName: String(form.tractorName || "").trim() };
    }
    if (form.tractorId) {
      const hit = tractors.find((tr) => String(tr._id) === String(form.tractorId));
      return { tractorId: String(form.tractorId), tractorName: hit?.data?.name || form.tractorName || "" };
    }
    return { tractorId: "", tractorName: "" };
  };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      const payloadData = { ...form };
      delete payloadData.date;
      delete payloadData.serialNo;

      if (["sale", "purchase", "payment", "raseed", "geda", "delivery"].includes(kind)) {
        const defaultType =
          kind === "purchase"
            ? "supplier"
            : kind === "raseed"
            ? "labour"
            : "customer";
        const pid = await ensurePartyId(defaultType);
        if (pid) {
          payloadData.partyId = pid;
          const matchedParty = parties.find((p) => String(p._id) === String(pid));
          if (matchedParty) payloadData.partyName = matchedParty.data.name;
          else if (newPartyName.trim()) payloadData.partyName = newPartyName.trim();
        }
      }

      if (["sale", "geda", "delivery", "tractor-payment"].includes(kind)) {
        const tInfo = await ensureTractorInfo();
        payloadData.tractorId = tInfo.tractorId;
        payloadData.tractorName = tInfo.tractorName;
      }

      if (kind === "sale") {
        payloadData.paidAmount = Number(payloadData.paidAmount || 0);
        payloadData.deliveryCharge = Number(payloadData.deliveryCharge || 0);
        if (payloadData.paidAmount > 0 && !payloadData.paidMode) {
          payloadData.paidMode = "cash";
        }
        if (form.supplierId === "__new__" && newSupplierName.trim()) {
          const sName = newSupplierName.trim();
          const exSup = parties.find(
            (p) => p.data.name.trim().toLowerCase() === sName.toLowerCase()
          );
          if (exSup) {
            payloadData.supplierId = String(exSup._id);
            payloadData.supplierName = exSup.data.name;
          } else {
            const createdSup = await api("/records/party", {
              method: "POST",
              body: JSON.stringify({
                date: form.date || today(),
                data: { name: sName, partyType: "supplier", openingBalance: 0, openingType: "cr" },
              }),
            });
            payloadData.supplierId = String(createdSup._id);
            payloadData.supplierName = sName;
          }
        } else if (form.supplierId === "__custom__") {
          payloadData.supplierId = "";
          payloadData.supplierName = String(form.supplierName || "").trim();
        } else if (form.supplierId) {
          const hitSup = parties.find((p) => String(p._id) === String(form.supplierId));
          payloadData.supplierName = hitSup?.data?.name || form.supplierName || "";
        } else {
          payloadData.supplierId = "";
          payloadData.supplierName = "";
        }
      }
      if (kind === "purchase") {
        payloadData.paidAmount = Number(payloadData.paidAmount || 0);
        payloadData.freightCharge = Number(payloadData.freightCharge || 0);
        if (payloadData.paidAmount > 0 && !payloadData.paidMode) {
          payloadData.paidMode = "cash";
        }
      }

      if (isEdit) {
        await api(`/records/${record._id}`, {
          method: "PATCH",
          body: JSON.stringify({
            date: form.date,
            serialNo: form.serialNo,
            data: payloadData,
          }),
        });
      } else {
        await api(`/records/${kind}`, {
          method: "POST",
          body: JSON.stringify({
            date: form.date || today(),
            serialNo: form.serialNo || undefined,
            data: payloadData,
          }),
        });
      }
      await onSaved();
      onClose();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  const handleVoid = async () => {
    if (!confirm("Void this record? Balances & stock will immediately recalculate everywhere.")) return;
    setBusy(true);
    try {
      await api(`/records/${record._id}/void`, {
        method: "POST",
        body: JSON.stringify({ reason: "Edited/Voided by user" }),
      });
      await onSaved();
      onClose();
    } catch (ex) {
      setErr(ex.message);
      setBusy(false);
    }
  };

  const handleRestore = async () => {
    setBusy(true);
    try {
      await api(`/records/${record._id}/restore`, { method: "POST" });
      await onSaved();
      onClose();
    } catch (ex) {
      setErr(ex.message);
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!confirm("Permanently delete this record? This cannot be undone.")) return;
    setBusy(true);
    try {
      await api(`/records/${record._id}`, { method: "DELETE" });
      await onSaved();
      onClose();
    } catch (ex) {
      setErr(ex.message);
      setBusy(false);
    }
  };

  const labourParties = parties.filter((p) =>
    ["labour", "contractor", "staff"].includes(p.data.partyType)
  );
  const supplierParties = parties.filter((p) => ["supplier", "dealer"].includes(p.data.partyType));
  const allLabourNames = [
    ...new Set([
      ...labourParties.map((p) => p.data.name),
      ...workers.map((w) => w.data.name),
    ]),
  ];

  const partyProps = {
    value: form.partyId,
    parties: kind === "raseed" ? labourParties : parties,
    onChange: (v) => set("partyId", v),
    newPartyName,
    onNewPartyName: setNewPartyName,
  };
  const tractorProps = {
    value: form.tractorId,
    tractorName: form.tractorName,
    tractors,
    onChange: (v) => set("tractorId", v),
    onTractorNameChange: (v) => set("tractorName", v),
    newTractorName,
    onNewTractorName: setNewTractorName,
    newTractorDriver,
    onNewTractorDriver: setNewTractorDriver,
  };
  const proofProps = {
    proof: form.proof,
    onUpload: handleProof,
    onRemove: () => set("proof", ""),
  };

  return (
    <div className="overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <form className="dialog" onSubmit={submit}>
        <div className="dialog-head">
          <h2>{isEdit ? `${t.edit}: ${title}` : title}</h2>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        {err && (
          <div className="error-banner" onClick={() => setErr("")}>
            <span>{err}</span>
            <span>×</span>
          </div>
        )}

        <div className="form-grid">
          {/* Date & Serial for transactional entries */}
          {!["party", "item", "godown", "tractor", "driver", "worker", "holder"].includes(kind) && (
            <div className="field">
              <label>{t.date}</label>
              <input
                type="date"
                value={form.date || today()}
                onChange={(e) => set("date", e.target.value)}
                required
              />
            </div>
          )}

          {["sale", "purchase", "payment", "raseed", "jalai", "geda", "tractor-payment"].includes(kind) && (
            <div className="field">
              <label>Bill / Serial No. (Auto if blank)</label>
              <input
                value={form.serialNo || ""}
                placeholder="Auto-generated"
                onChange={(e) => set("serialNo", e.target.value)}
              />
            </div>
          )}

          {/* PARTY */}
          {kind === "party" && (
            <>
              <div className="field">
                <label>{form.workSection ? `${form.workSection.toUpperCase()} Labour Name *` : "Party Name *"}</label>
                <input value={form.name || ""} onChange={(e) => set("name", e.target.value)} required />
              </div>
              {!form.workSection ? (
                <div className="field">
                  <label>Party Type</label>
                  <select value={form.partyType || "customer"} onChange={(e) => set("partyType", e.target.value)}>
                    <option value="customer">Customer (ग्राहक)</option>
                    <option value="dealer">Dealer (डीलर)</option>
                    <option value="supplier">Supplier (सप्लायर)</option>
                    <option value="labour">Labour / Jamadar (मजदूर / जमादार)</option>
                    <option value="contractor">Contractor (ठेकेदार)</option>
                    <option value="staff">Staff / Driver (स्टाफ)</option>
                  </select>
                </div>
              ) : (
                <div className="field">
                  <label>Default Rate / 1,000 Bricks (₹ Optional)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={form.defaultRate ?? ""}
                    onChange={(e) => set("defaultRate", e.target.value)}
                    placeholder="Optional default rate"
                  />
                </div>
              )}
              <div className="field">
                <label>Mobile Number</label>
                <input value={form.phone || ""} onChange={(e) => set("phone", e.target.value)} placeholder="10-digit mobile" />
              </div>
              {!form.workSection && (
                <div className="field">
                  <label>GSTIN (Optional)</label>
                  <input value={form.gstin || ""} onChange={(e) => set("gstin", e.target.value)} />
                </div>
              )}
              <div className="field">
                <label>Opening Balance (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  value={form.openingBalance ?? form.openingDue ?? 0}
                  onChange={(e) => set("openingBalance", e.target.value)}
                />
              </div>
              <div className="field">
                <label>Opening Type</label>
                <select value={form.openingType || "dr"} onChange={(e) => set("openingType", e.target.value)}>
                  <option value="dr">Dr — Receivable (पार्टी से लेना है)</option>
                  <option value="cr">Cr — Payable (पार्टी को देना है)</option>
                </select>
              </div>
              <div className="field full">
                <label>Address / Village / Notes</label>
                <input value={form.address || ""} onChange={(e) => set("address", e.target.value)} />
              </div>
            </>
          )}

          {/* ITEM */}
          {kind === "item" && (
            <>
              <div className="field">
                <label>Item Name *</label>
                <input value={form.name || ""} onChange={(e) => set("name", e.target.value)} required />
              </div>
              <div className="field">
                <label>Category</label>
                <select value={form.category || "brick"} onChange={(e) => set("category", e.target.value)}>
                  <option value="brick">Fired Bricks (पक्की ईंट)</option>
                  <option value="kacha">Kacha Bricks (कच्ची ईंट)</option>
                  <option value="fuel">Coal / Bhusa / Diesel (ईंधन)</option>
                  <option value="raw">Soil / Reta / Raw Material</option>
                </select>
              </div>
              <div className="field">
                <label>Unit</label>
                <select value={form.unit || "per 1000"} onChange={(e) => set("unit", e.target.value)}>
                  <option value="per 1000">per 1,000 Bricks</option>
                  <option value="Ton">Ton</option>
                  <option value="Quintal">Quintal</option>
                  <option value="Tractor">Tractor</option>
                  <option value="Litre">Litre</option>
                  <option value="Unit">Unit / Piece</option>
                </select>
              </div>
              <div className="field">
                <label>Default Rate (₹)</label>
                <input type="number" step="0.01" value={form.defaultRate || 0} onChange={(e) => set("defaultRate", e.target.value)} />
              </div>
              <div className="field">
                <label>Opening Stock</label>
                <input type="number" step="0.01" value={form.openingStock || 0} onChange={(e) => set("openingStock", e.target.value)} />
              </div>
              <div className="field">
                <label>Default Godown</label>
                <select value={form.defaultGodownId || ""} onChange={(e) => set("defaultGodownId", e.target.value)}>
                  <option value="">-- Select --</option>
                  {godowns.map((g) => (
                    <option key={g._id} value={g._id}>{g.data.name}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Low Stock Alert Threshold</label>
                <input type="number" value={form.lowStockAlert || 0} onChange={(e) => set("lowStockAlert", e.target.value)} />
              </div>
            </>
          )}

          {/* GODOWN */}
          {kind === "godown" && (
            <>
              <div className="field full">
                <label>Godown / Yard Name *</label>
                <input value={form.name || ""} onChange={(e) => set("name", e.target.value)} required />
              </div>
              <div className="field full">
                <label>Location / Zone</label>
                <input value={form.location || ""} onChange={(e) => set("location", e.target.value)} />
              </div>
            </>
          )}

          {/* SALE */}
          {kind === "sale" && (
            <>
              <PartySelect label="Customer / Dealer *" {...partyProps} />
              <div className="field">
                <label>Brick / Item *</label>
                <select
                  value={form.itemId || ""}
                  onChange={(e) => onSelectItem(e.target.value, "itemId")}
                  required
                >
                  <option value="">-- Select Item --</option>
                  {items.map((i) => (
                    <option key={i._id} value={i._id}>
                      {i.data.name} ({i.data.unit})
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Godown (Stock Deducted From)</label>
                <select value={form.godownId || ""} onChange={(e) => set("godownId", e.target.value)}>
                  <option value="">-- Default --</option>
                  {godowns.map((g) => (
                    <option key={g._id} value={g._id}>{g.data.name}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Quantity *</label>
                <input type="number" step="0.01" value={form.quantity || ""} onChange={(e) => set("quantity", e.target.value)} required />
              </div>
              <div className="field">
                <label>Rate ({form.unit || "per 1000"}) *</label>
                <input type="number" step="0.01" value={form.rate || ""} onChange={(e) => set("rate", e.target.value)} required />
              </div>
              <div className="field">
                <label>Tractor / Geda Rent (₹)</label>
                <input type="number" step="0.01" value={form.deliveryCharge ?? 0} onChange={(e) => set("deliveryCharge", e.target.value)} />
              </div>
              <TractorSelect label="Tractor (Optional)" {...tractorProps} />
              <div className="field">
                <label>Supplier (Optional)</label>
                <select
                  value={form.supplierId || ""}
                  onChange={(e) => set("supplierId", e.target.value)}
                >
                  <option value="">-- None --</option>
                  <option value="__new__">+ Quick Create Supplier</option>
                  <option value="__custom__">Enter Supplier Name (One-time)</option>
                  {supplierParties.map((sp) => (
                    <option key={sp._id} value={sp._id}>
                      {sp.data.name}
                    </option>
                  ))}
                </select>
                {form.supplierId === "__new__" && (
                  <input
                    style={{ marginTop: 6 }}
                    placeholder="Enter new supplier name..."
                    value={newSupplierName}
                    onChange={(e) => setNewSupplierName(e.target.value)}
                    required
                  />
                )}
                {form.supplierId === "__custom__" && (
                  <input
                    style={{ marginTop: 6 }}
                    placeholder="Enter supplier name..."
                    value={form.supplierName || ""}
                    onChange={(e) => set("supplierName", e.target.value)}
                    required
                  />
                )}
              </div>
              <div className="field">
                <label>Paid Now (₹) <button type="button" className="btn btn-sm" style={{ padding: "1px 6px", marginLeft: 6 }} onClick={() => set("paidAmount", liveCalc.total)}>Full</button></label>
                <input type="number" step="0.01" value={form.paidAmount ?? 0} onChange={(e) => set("paidAmount", e.target.value)} />
              </div>
              <div className="field">
                <label>Payment Mode</label>
                <select value={form.paidMode || "cash"} onChange={(e) => set("paidMode", e.target.value)}>
                  <option value="cash">{t.cash}</option>
                  <option value="online">{t.online}</option>
                </select>
              </div>
              <div className="field full">
                <label>Delivery Location / Note</label>
                <input value={form.note || ""} onChange={(e) => set("note", e.target.value)} placeholder="Site location or remarks" />
              </div>
              <div className="calc-preview full">
                <span>Item: <b>{rupee(liveCalc.baseAmt)}</b> + Freight: <b>{rupee(form.deliveryCharge || 0)}</b></span>
                <span style={{ fontSize: 16 }}>Grand Total: <b className="c-indigo">{rupee(liveCalc.total)}</b></span>
              </div>
              <ProofField {...proofProps} />
            </>
          )}

          {/* PURCHASE */}
          {kind === "purchase" && (
            <>
              <PartySelect label="Supplier *" {...partyProps} />
              <div className="field">
                <label>Item / Material *</label>
                <select
                  value={form.itemId || ""}
                  onChange={(e) => onSelectItem(e.target.value, "itemId")}
                  required
                >
                  <option value="">-- Select Material --</option>
                  {items.map((i) => (
                    <option key={i._id} value={i._id}>
                      {i.data.name} ({i.data.unit})
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Godown (Stock Added To)</label>
                <select value={form.godownId || ""} onChange={(e) => set("godownId", e.target.value)}>
                  <option value="">-- Default --</option>
                  {godowns.map((g) => (
                    <option key={g._id} value={g._id}>{g.data.name}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Quantity ({form.unit || "unit"}) *</label>
                <input type="number" step="0.01" value={form.quantity || ""} onChange={(e) => set("quantity", e.target.value)} required />
              </div>
              <div className="field">
                <label>Rate (₹) *</label>
                <input type="number" step="0.01" value={form.rate || ""} onChange={(e) => set("rate", e.target.value)} required />
              </div>
              <div className="field">
                <label>Freight / Geda Charge (₹)</label>
                <input type="number" step="0.01" value={form.freightCharge ?? 0} onChange={(e) => set("freightCharge", e.target.value)} />
              </div>
              <div className="field">
                <label>Paid Now (₹) <button type="button" className="btn btn-sm" style={{ padding: "1px 6px", marginLeft: 6 }} onClick={() => set("paidAmount", liveCalc.total)}>Full</button></label>
                <input type="number" step="0.01" value={form.paidAmount ?? 0} onChange={(e) => set("paidAmount", e.target.value)} />
              </div>
              <div className="field">
                <label>Payment Mode</label>
                <select value={form.paidMode || "cash"} onChange={(e) => set("paidMode", e.target.value)}>
                  <option value="cash">{t.cash}</option>
                  <option value="online">{t.online}</option>
                </select>
              </div>
              <div className="field full">
                <label>Note / Bill Ref</label>
                <input value={form.note || ""} onChange={(e) => set("note", e.target.value)} />
              </div>
              <div className="calc-preview full">
                <span>Material: <b>{rupee(liveCalc.baseAmt)}</b> + Freight: <b>{rupee(form.freightCharge || 0)}</b></span>
                <span style={{ fontSize: 16 }}>Total Payable: <b className="c-amber">{rupee(liveCalc.total)}</b></span>
              </div>
              <ProofField {...proofProps} />
            </>
          )}

          {/* PAYMENT / VOUCHER */}
          {kind === "payment" && (
            <>
              <PartySelect label="Party *" {...partyProps} />
              <div className="field">
                <label>Voucher Type</label>
                <select value={form.paymentType || "payment"} onChange={(e) => set("paymentType", e.target.value)}>
                  <option value="payment">Receipt — Money Received (जमा)</option>
                  <option value="payout">Payout — Paid to Supplier/Labour (भुगतान)</option>
                  <option value="advance">Advance Received (अग्रिम जमा)</option>
                  <option value="advance-adjustment">Advance Adjustment (अग्रिम समायोजन)</option>
                </select>
              </div>
              <div className="field">
                <label>Amount (₹) *</label>
                <input type="number" step="0.01" value={form.amount || ""} onChange={(e) => set("amount", e.target.value)} required />
              </div>
              {form.paymentType !== "advance-adjustment" && (
                <div className="field">
                  <label>Mode</label>
                  <select value={form.mode || "cash"} onChange={(e) => set("mode", e.target.value)}>
                    <option value="cash">{t.cash}</option>
                    <option value="online">{t.online}</option>
                  </select>
                </div>
              )}
              <div className="field full">
                <label>Reference / Received From / Note</label>
                <input value={form.paidBy || form.note || ""} onChange={(e) => { set("paidBy", e.target.value); set("note", e.target.value); }} />
              </div>
              <ProofField {...proofProps} />
            </>
          )}

          {/* RASEED / PATHER / BHARAI / MACHINE */}
          {kind === "raseed" && (
            <>
              <PartySelect label="Labour Name *" {...partyProps} />
              {!form.quickPathai && (
                <>
                  <div className="field">
                    <label>Section / Work Type</label>
                    <select
                      value={form.workType || "pather"}
                      onChange={(e) => {
                        const wt = e.target.value;
                        setForm((f) => ({
                          ...f,
                          workType: wt,
                          wageBasis: ["bharai", "nikashi"].includes(wt) ? "per-line" : "per-1000",
                        }));
                      }}
                    >
                      <option value="pather">Pather / Pathai (कच्ची ईंट पथाई)</option>
                      <option value="bharai">Kachi Bhari / Bharai (भट्ठा भराई)</option>
                      <option value="nikashi">Nikashi (पक्की ईंट निकासी)</option>
                      <option value="machine">Brick Machine / Standing (मशीन)</option>
                    </select>
                  </div>
                  <div className="field">
                    <label>Wage Calculation Basis *</label>
                    <select
                      value={form.wageBasis || "per-1000"}
                      onChange={(e) => set("wageBasis", e.target.value)}
                    >
                      <option value="per-1000">Per 1,000 Bricks (हज़ार के हिसाब से)</option>
                      <option value="per-line">Per Line Filled (लाइन के हिसाब से)</option>
                      <option value="manual">Manual / Custom Basis (अन्य / मैनुअल)</option>
                    </select>
                  </div>
                </>
              )}
              {form.wageBasis === "manual" && (
                <div className="field">
                  <label>Custom Basis Name (e.g. Per Trip / Day / Lump Sum)</label>
                  <input
                    value={form.customBasis || ""}
                    onChange={(e) => set("customBasis", e.target.value)}
                    placeholder="e.g. Per Trip, Daily, Lump Sum"
                  />
                </div>
              )}
              <div className="field">
                <label>Brick Item (Updates Stock)</label>
                <select value={form.itemId || ""} onChange={(e) => onSelectItem(e.target.value, "itemId")}>
                  <option value="">-- Select Item --</option>
                  {items.map((i) => (
                    <option key={i._id} value={i._id}>{i.data.name}</option>
                  ))}
                </select>
              </div>
              {["bharai", "nikashi"].includes(form.workType) && (
                <div className="field">
                  <label>Source Godown (Moved From)</label>
                  <select value={form.sourceGodownId || ""} onChange={(e) => set("sourceGodownId", e.target.value)}>
                    <option value="">-- None --</option>
                    {godowns.map((g) => (
                      <option key={g._id} value={g._id}>{g.data.name}</option>
                    ))}
                  </select>
                </div>
              )}
              <div className="field">
                <label>Target Godown (Moved To)</label>
                <select value={form.targetGodownId || ""} onChange={(e) => set("targetGodownId", e.target.value)}>
                  <option value="">-- Select Godown --</option>
                  {godowns.map((g) => (
                    <option key={g._id} value={g._id}>{g.data.name}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>
                  {form.wageBasis === "per-line"
                    ? "Lines Filled *"
                    : form.wageBasis === "manual"
                    ? "Units / Qty"
                    : "Bricks Quantity *"}
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={form.quantity || ""}
                  onChange={(e) => set("quantity", e.target.value)}
                  required={!(form.wageBasis === "manual" && form.manualTotal)}
                />
              </div>
              <div className="field">
                <label>
                  {form.wageBasis === "per-line"
                    ? "Rate per Line (₹)"
                    : form.wageBasis === "manual"
                    ? "Rate per Unit (₹)"
                    : "Rate per 1,000 Bricks (₹ — blank = previous)"}
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={form.rate ?? ""}
                  placeholder={form.prevRate ? `Prev: ₹${form.prevRate}` : "Uses previous rate if blank"}
                  onChange={(e) => set("rate", e.target.value)}
                />
              </div>
              {form.wageBasis === "manual" && (
                <div className="field">
                  <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <input
                      type="checkbox"
                      style={{ width: "auto" }}
                      checked={Boolean(form.manualTotal)}
                      onChange={(e) => set("manualTotal", e.target.checked)}
                    />
                    Enter Direct Total Wage (₹)
                  </label>
                  {form.manualTotal && (
                    <input
                      type="number"
                      step="0.01"
                      value={form.totalAmount || ""}
                      onChange={(e) => set("totalAmount", e.target.value)}
                      placeholder="Total wage earned"
                      required
                    />
                  )}
                </div>
              )}
              {form.wageBasis !== "per-1000" && (
                <div className="field">
                  <label>Bricks Qty for Stock Update (Optional)</label>
                  <input
                    type="number"
                    value={form.stockQuantity ?? ""}
                    onChange={(e) => set("stockQuantity", e.target.value)}
                    placeholder="Leave blank if lines only"
                  />
                </div>
              )}
              <div className="field full">
                <label>Note / Pather Plot / Chamber Line</label>
                <input value={form.note || ""} onChange={(e) => set("note", e.target.value)} />
              </div>
              <div className="calc-preview full">
                <span>Stock & Labour Khata sync automatically</span>
                <span>Wages Earned: <b className="c-indigo">{rupee(liveCalc.baseAmt)}</b></span>
              </div>
              <ProofField {...proofProps} />
            </>
          )}

          {/* JALAI REGISTER */}
          {kind === "jalai" && (
            <>
              <div className="field">
                <label>Batch / Gher / Paya Name *</label>
                <input value={form.batchName || ""} onChange={(e) => set("batchName", e.target.value)} placeholder="e.g. Gher #12 - Paya 3" required />
              </div>
              <div className="field">
                <label>Kiln Type</label>
                <select value={form.kilnType || "Zigzag"} onChange={(e) => set("kilnType", e.target.value)}>
                  <option value="Zigzag">Zigzag Kiln</option>
                  <option value="Hoffmann">Hoffmann Kiln</option>
                  <option value="Fixed Chimney">Fixed Chimney</option>
                </select>
              </div>
              <div className="field">
                <label>Fuel Item (e.g. Coal)</label>
                <select value={form.fuelItemId || ""} onChange={(e) => set("fuelItemId", e.target.value)}>
                  <option value="">-- None --</option>
                  {items.filter((i) => i.data.category === "fuel" || i.data.category === "raw").map((i) => (
                    <option key={i._id} value={i._id}>{i.data.name} ({i.data.unit})</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Fuel Qty Consumed</label>
                <input type="number" step="0.01" value={form.fuelQty ?? 0} onChange={(e) => set("fuelQty", e.target.value)} />
              </div>
              <div className="field">
                <label>Fuel Godown</label>
                <select value={form.fuelGodownId || ""} onChange={(e) => set("fuelGodownId", e.target.value)}>
                  <option value="">-- Select --</option>
                  {godowns.map((g) => (
                    <option key={g._id} value={g._id}>{g.data.name}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Kacha Bricks Fired (Deducted)</label>
                <input type="number" value={form.kachaQty ?? 0} onChange={(e) => set("kachaQty", e.target.value)} />
              </div>
              <div className="field">
                <label>Awaal Output (Added to Stock)</label>
                <input type="number" value={form.awaalQty ?? 0} onChange={(e) => set("awaalQty", e.target.value)} />
              </div>
              <div className="field">
                <label>Doem Output (Added to Stock)</label>
                <input type="number" value={form.doemQty ?? 0} onChange={(e) => set("doemQty", e.target.value)} />
              </div>
              <div className="field">
                <label>Teem Output (Added to Stock)</label>
                <input type="number" value={form.teemQty ?? 0} onChange={(e) => set("teemQty", e.target.value)} />
              </div>
              <div className="field">
                <label>Output Godown</label>
                <select value={form.outputGodownId || ""} onChange={(e) => set("outputGodownId", e.target.value)}>
                  <option value="">-- Select --</option>
                  {godowns.map((g) => (
                    <option key={g._id} value={g._id}>{g.data.name}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Direct Cash/Online Jalai Expense (₹)</label>
                <input type="number" step="0.01" value={form.cashExpense ?? 0} onChange={(e) => set("cashExpense", e.target.value)} />
              </div>
              <div className="field">
                <label>Expense Mode</label>
                <select value={form.expenseMode || "cash"} onChange={(e) => set("expenseMode", e.target.value)}>
                  <option value="cash">{t.cash}</option>
                  <option value="online">{t.online}</option>
                </select>
              </div>
              <div className="field full">
                <label>Notes / Coal Quality / Firing Log</label>
                <input value={form.note || ""} onChange={(e) => set("note", e.target.value)} />
              </div>
              <ProofField {...proofProps} />
            </>
          )}

          {/* EXPENSE */}
          {kind === "expense" && (
            <>
              <div className="field">
                <label>Category *</label>
                <select value={form.category || "Diesel"} onChange={(e) => set("category", e.target.value)}>
                  {["Diesel", "Coal", "Bhusa", "Soil", "Repair", "Electricity", "Food & Tea", "Rent", "Jalai Misc", "Other"].map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Amount (₹) *</label>
                <input type="number" step="0.01" value={form.amount || ""} onChange={(e) => set("amount", e.target.value)} required />
              </div>
              <div className="field">
                <label>Status</label>
                <select value={form.status || "paid"} onChange={(e) => set("status", e.target.value)}>
                  <option value="paid">{t.paid}</option>
                  <option value="unpaid">{t.unpaid} (Credit)</option>
                </select>
              </div>
              <div className="field">
                <label>Mode</label>
                <select value={form.mode || "cash"} onChange={(e) => set("mode", e.target.value)}>
                  <option value="cash">{t.cash}</option>
                  <option value="online">{t.online}</option>
                </select>
              </div>
              <div className="field">
                <label>Paid To / Vendor</label>
                <input value={form.paidTo || ""} onChange={(e) => set("paidTo", e.target.value)} />
              </div>
              <div className="field">
                <label>Linked Supplier Party (if unpaid credit)</label>
                <select value={form.partyId || ""} onChange={(e) => set("partyId", e.target.value)}>
                  <option value="">-- Optional --</option>
                  {parties.map((p) => (
                    <option key={p._id} value={p._id}>{p.data.name}</option>
                  ))}
                </select>
              </div>
              <div className="field full">
                <label>Note</label>
                <input value={form.note || ""} onChange={(e) => set("note", e.target.value)} />
              </div>
              <ProofField {...proofProps} />
            </>
          )}

          {/* HOLDER & HOLDER-TX */}
          {kind === "holder" && (
            <div className="field full">
              <label>Person / Munshi Name *</label>
              <input value={form.name || ""} onChange={(e) => set("name", e.target.value)} required />
            </div>
          )}

          {kind === "holder-tx" && (
            <>
              <div className="field">
                <label>Person / Holder Name *</label>
                <input
                  list="holder-names"
                  value={form.personName || ""}
                  onChange={(e) => set("personName", e.target.value)}
                  required
                />
                <datalist id="holder-names">
                  {holders.map((h) => (
                    <option key={h._id} value={h.data.name} />
                  ))}
                </datalist>
              </div>
              <div className="field">
                <label>Transaction Type</label>
                <select value={form.type || "give"} onChange={(e) => set("type", e.target.value)}>
                  <option value="give">Give Cash to Holder (दिया)</option>
                  <option value="spent">Holder Spent on Expense (खर्च किया — Syncs Expenses)</option>
                  <option value="return">Holder Returned Cash (वापस दिया)</option>
                </select>
              </div>
              <div className="field">
                <label>Amount (₹) *</label>
                <input type="number" step="0.01" value={form.amount || ""} onChange={(e) => set("amount", e.target.value)} required />
              </div>
              <div className="field">
                <label>Mode</label>
                <select value={form.mode || "cash"} onChange={(e) => set("mode", e.target.value)}>
                  <option value="cash">{t.cash}</option>
                  <option value="online">{t.online}</option>
                </select>
              </div>
              <div className="field full">
                <label>Expense Category / Note</label>
                <input value={form.category || ""} onChange={(e) => set("category", e.target.value)} placeholder="e.g. Diesel, Labour Tea, Repair" />
              </div>
              <ProofField {...proofProps} />
            </>
          )}

          {/* GEDA / TRACTOR / DRIVER */}
          {kind === "tractor" && (
            <>
              <div className="field">
                <label>Tractor Name / Reg No. *</label>
                <input value={form.name || ""} onChange={(e) => set("name", e.target.value)} required />
              </div>
              <div className="field">
                <label>Assigned Driver / Owner</label>
                <input value={form.driverName || ""} onChange={(e) => set("driverName", e.target.value)} />
              </div>
              <div className="field">
                <label>Phone (Optional)</label>
                <input value={form.phone || ""} onChange={(e) => set("phone", e.target.value)} />
              </div>
              <div className="field">
                <label>Opening Bhada Balance (₹)</label>
                <input type="number" step="0.01" value={form.openingBalance ?? 0} onChange={(e) => set("openingBalance", e.target.value)} />
              </div>
              <div className="field">
                <label>Opening Balance Type</label>
                <select value={form.openingType || "cr"} onChange={(e) => set("openingType", e.target.value)}>
                  <option value="cr">Cr — Payable to Tractor (देना है)</option>
                  <option value="dr">Dr — Advance Given (लेना है)</option>
                </select>
              </div>
            </>
          )}

          {kind === "tractor-payment" && (
            <>
              <TractorSelect label="Tractor *" {...tractorProps} />
              <div className="field">
                <label>Bhada Paid Amount (₹) *</label>
                <input type="number" step="0.01" value={form.amount || ""} onChange={(e) => set("amount", e.target.value)} required />
              </div>
              <div className="field">
                <label>Payment Mode</label>
                <select value={form.mode || "cash"} onChange={(e) => set("mode", e.target.value)}>
                  <option value="cash">{t.cash}</option>
                  <option value="online">{t.online}</option>
                </select>
              </div>
              <div className="field">
                <label>Paid To (Driver / Owner)</label>
                <input value={form.paidTo || ""} onChange={(e) => set("paidTo", e.target.value)} />
              </div>
              <div className="field full">
                <label>Note / Settlement Remarks (Goes to Bhatta Kharcha)</label>
                <input value={form.note || ""} onChange={(e) => set("note", e.target.value)} placeholder="e.g. Settled 5 trips bhada" />
              </div>
              <ProofField {...proofProps} />
            </>
          )}

          {kind === "driver" && (
            <>
              <div className="field">
                <label>Driver Name *</label>
                <input value={form.name || ""} onChange={(e) => set("name", e.target.value)} required />
              </div>
              <div className="field">
                <label>Monthly Salary (₹)</label>
                <input type="number" value={form.monthlySalary || 0} onChange={(e) => set("monthlySalary", e.target.value)} />
              </div>
            </>
          )}

          {(kind === "geda" || kind === "delivery") && (
            <>
              <PartySelect label="Party / Contractor *" {...partyProps} />
              <div className="field">
                <label>Trip Direction</label>
                <select value={form.direction || "receivable"} onChange={(e) => set("direction", e.target.value)}>
                  <option value="receivable">Customer Delivery Charge (Receivable Dr)</option>
                  <option value="payable">Hired Geda / Reta Trip (Payable Cr)</option>
                </select>
              </div>
              <TractorSelect label="Tractor" {...tractorProps} />
              <div className="field">
                <label>Driver</label>
                <select value={form.driverId || ""} onChange={(e) => set("driverId", e.target.value)}>
                  <option value="">-- Select Driver --</option>
                  {drivers.map((dr) => (
                    <option key={dr._id} value={dr._id}>{dr.data.name}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Location / Route</label>
                <input value={form.location || ""} onChange={(e) => set("location", e.target.value)} />
              </div>
              <div className="field">
                <label>Quantity (Bricks / Trips)</label>
                <input type="number" value={form.quantity ?? 0} onChange={(e) => set("quantity", e.target.value)} />
              </div>
              <div className="field">
                <label>Transport / Geda Charge (₹) *</label>
                <input type="number" step="0.01" value={form.charge ?? 0} onChange={(e) => set("charge", e.target.value)} required />
              </div>
              <div className="field">
                <label>Paid Amount (₹)</label>
                <input type="number" step="0.01" value={form.paidAmount ?? 0} onChange={(e) => set("paidAmount", e.target.value)} />
              </div>
              <div className="field">
                <label>Payment Mode</label>
                <select value={form.paidMode || "cash"} onChange={(e) => set("paidMode", e.target.value)}>
                  <option value="cash">{t.cash}</option>
                  <option value="online">{t.online}</option>
                </select>
              </div>
              <ProofField {...proofProps} />
            </>
          )}

          {/* WORKER / WAGE / WAGE PAYMENT */}
          {kind === "worker" && (
            <>
              <div className="field">
                <label>Worker / Staff Name *</label>
                <input value={form.name || ""} onChange={(e) => set("name", e.target.value)} required />
              </div>
              <div className="field">
                <label>Role</label>
                <select value={form.role || "labour"} onChange={(e) => set("role", e.target.value)}>
                  <option value="labour">Kiln Labour</option>
                  <option value="pather">Pather / Pathai</option>
                  <option value="driver">Driver</option>
                  <option value="munshi">Munshi / Staff</option>
                </select>
              </div>
              <div className="field">
                <label>Pay Type</label>
                <select value={form.wageType || "daily"} onChange={(e) => set("wageType", e.target.value)}>
                  <option value="daily">Daily Wage</option>
                  <option value="fixed-weekly">Fixed Weekly</option>
                  <option value="monthly-salary">Monthly Salary</option>
                  <option value="per-1000">Per 1,000 Bricks</option>
                </select>
              </div>
              <div className="field">
                <label>Default Daily / Unit Rate (₹)</label>
                <input type="number" step="0.01" value={form.defaultRate || 0} onChange={(e) => set("defaultRate", e.target.value)} />
              </div>
            </>
          )}

          {kind === "wage" && (
            <>
              <div className="field">
                <label>Worker Name *</label>
                <input list="worker-names" value={form.workerName || ""} onChange={(e) => set("workerName", e.target.value)} required />
                <datalist id="worker-names">
                  {workers.map((w) => <option key={w._id} value={w.data.name} />)}
                </datalist>
              </div>
              <div className="field">
                <label>Wage Type</label>
                <select value={form.wageType || "fixed-weekly"} onChange={(e) => set("wageType", e.target.value)}>
                  <option value="fixed-weekly">Fixed Weekly</option>
                  <option value="per-1000">Per 1,000</option>
                  <option value="work-based">Work Based</option>
                </select>
              </div>
              <div className="field">
                <label>Work Quantity</label>
                <input type="number" value={form.quantity ?? 0} onChange={(e) => set("quantity", e.target.value)} />
              </div>
              <div className="field">
                <label>Total Wage Owed (₹) *</label>
                <input type="number" step="0.01" value={form.rate || ""} onChange={(e) => set("rate", e.target.value)} required />
              </div>
            </>
          )}

          {kind === "wage-payment" && (
            <>
              <div className="field">
                <label>Labour / Worker Name *</label>
                <input list="worker-names-p" value={form.workerName || ""} onChange={(e) => set("workerName", e.target.value)} required />
                <datalist id="worker-names-p">
                  {allLabourNames.map((n) => <option key={n} value={n} />)}
                </datalist>
              </div>
              <div className="field">
                <label>Section (Optional)</label>
                <select value={form.workType || ""} onChange={(e) => set("workType", e.target.value)}>
                  <option value="">General / Majdoori (All)</option>
                  <option value="pather">Pather / Pathai</option>
                  <option value="bharai">Bharai</option>
                  <option value="nikashi">Nikashi</option>
                  <option value="machine">Brick Machine</option>
                </select>
              </div>
              <div className="field">
                <label>Amount Paid (₹) *</label>
                <input type="number" step="0.01" value={form.amount || ""} onChange={(e) => set("amount", e.target.value)} required />
              </div>
              <div className="field">
                <label>Mode</label>
                <select value={form.mode || "cash"} onChange={(e) => set("mode", e.target.value)}>
                  <option value="cash">{t.cash}</option>
                  <option value="online">{t.online}</option>
                </select>
              </div>
              <div className="field full">
                <label>Note (Goes to Kharcha & Cashbook)</label>
                <input value={form.note || ""} onChange={(e) => set("note", e.target.value)} placeholder="e.g. Weekly majdoori settled" />
              </div>
              <ProofField {...proofProps} />
            </>
          )}

          {/* STOCK TRANSFER / ADJUSTMENT */}
          {kind === "stock-tx" && (
            <>
              <div className="field">
                <label>Stock Action</label>
                <select value={form.txType || "transfer"} onChange={(e) => set("txType", e.target.value)}>
                  <option value="transfer">Godown Transfer (Between Yards)</option>
                  <option value="add">Manual Add (+ Stock)</option>
                  <option value="reduce">Manual Reduce / Wastage (- Stock)</option>
                </select>
              </div>
              <div className="field">
                <label>Item *</label>
                <select value={form.itemId || ""} onChange={(e) => set("itemId", e.target.value)} required>
                  <option value="">-- Select Item --</option>
                  {items.map((i) => <option key={i._id} value={i._id}>{i.data.name}</option>)}
                </select>
              </div>
              {form.txType === "transfer" ? (
                <>
                  <div className="field">
                    <label>From Godown *</label>
                    <select value={form.fromGodownId || ""} onChange={(e) => set("fromGodownId", e.target.value)} required>
                      <option value="">-- Select --</option>
                      {godowns.map((g) => <option key={g._id} value={g._id}>{g.data.name}</option>)}
                    </select>
                  </div>
                  <div className="field">
                    <label>To Godown *</label>
                    <select value={form.toGodownId || ""} onChange={(e) => set("toGodownId", e.target.value)} required>
                      <option value="">-- Select --</option>
                      {godowns.map((g) => <option key={g._id} value={g._id}>{g.data.name}</option>)}
                    </select>
                  </div>
                </>
              ) : (
                <div className="field">
                  <label>Godown *</label>
                  <select value={form.godownId || ""} onChange={(e) => set("godownId", e.target.value)} required>
                    <option value="">-- Select --</option>
                    {godowns.map((g) => <option key={g._id} value={g._id}>{g.data.name}</option>)}
                  </select>
                </div>
              )}
              <div className="field">
                <label>Quantity *</label>
                <input type="number" step="0.01" value={form.quantity || ""} onChange={(e) => set("quantity", e.target.value)} required />
              </div>
              <div className="field full">
                <label>Reason / Note</label>
                <input value={form.note || ""} onChange={(e) => set("note", e.target.value)} />
              </div>
            </>
          )}

          {/* CASH <-> BANK CONTRA TRANSFER */}
          {kind === "cash-transfer" && (
            <>
              <div className="field">
                <label>Transfer Direction</label>
                <select value={form.direction || "cash-to-online"} onChange={(e) => set("direction", e.target.value)}>
                  <option value="cash-to-online">Deposit Cash into Bank / Online</option>
                  <option value="online-to-cash">Withdraw Cash from Bank / Online</option>
                </select>
              </div>
              <div className="field">
                <label>Amount (₹) *</label>
                <input type="number" step="0.01" value={form.amount || ""} onChange={(e) => set("amount", e.target.value)} required />
              </div>
              <div className="field full">
                <label>Note</label>
                <input value={form.note || ""} onChange={(e) => set("note", e.target.value)} />
              </div>
            </>
          )}

          {/* LEAD */}
          {kind === "lead" && (
            <>
              <div className="field">
                <label>Lead / Customer Name *</label>
                <input value={form.name || ""} onChange={(e) => set("name", e.target.value)} required />
              </div>
              <div className="field">
                <label>Mobile Number</label>
                <input value={form.phone || ""} onChange={(e) => set("phone", e.target.value)} />
              </div>
              <div className="field">
                <label>Location / Site</label>
                <input value={form.location || ""} onChange={(e) => set("location", e.target.value)} />
              </div>
              <div className="field">
                <label>Estimated Bricks Needed</label>
                <input value={form.requirement || ""} onChange={(e) => set("requirement", e.target.value)} placeholder="e.g. 10,000 Awaal" />
              </div>
              <div className="field">
                <label>Stage</label>
                <select value={form.stage || "New"} onChange={(e) => set("stage", e.target.value)}>
                  <option value="New">New</option>
                  <option value="Contacted">Contacted</option>
                  <option value="Quoted">Quoted</option>
                  <option value="Won">Won</option>
                  <option value="Lost">Lost</option>
                </select>
              </div>
              <div className="field full">
                <label>Notes</label>
                <input value={form.note || ""} onChange={(e) => set("note", e.target.value)} />
              </div>
            </>
          )}

          {/* REMINDER */}
          {kind === "reminder" && (
            <>
              <div className="field full">
                <label>Reminder Title *</label>
                <input value={form.title || ""} onChange={(e) => set("title", e.target.value)} placeholder="e.g. Collect ₹25,000 from Ramesh Tiles" required />
              </div>
              <div className="field">
                <label>Due Date</label>
                <input type="date" value={form.dueDate || form.date || today()} onChange={(e) => set("dueDate", e.target.value)} />
              </div>
              <div className="field">
                <label>Linked Party</label>
                <select value={form.partyId || ""} onChange={(e) => set("partyId", e.target.value)}>
                  <option value="">-- Optional --</option>
                  {parties.map((p) => <option key={p._id} value={p._id}>{p.data.name}</option>)}
                </select>
              </div>
              <div className="field">
                <label>Priority</label>
                <select value={form.priority || "Normal"} onChange={(e) => set("priority", e.target.value)}>
                  <option value="Normal">Normal</option>
                  <option value="High">High</option>
                </select>
              </div>
              <div className="field">
                <label>Status</label>
                <select value={form.status || "pending"} onChange={(e) => set("status", e.target.value)}>
                  <option value="pending">Pending</option>
                  <option value="done">Completed</option>
                </select>
              </div>
            </>
          )}
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginTop: 18, flexWrap: "wrap" }}>
          <div style={{ display: "flex", gap: 6 }}>
            {isEdit && ["owner", "manager"].includes(user.role) && !record.voided && (
              <button type="button" className="btn btn-sm btn-danger" onClick={handleVoid} disabled={busy}>
                <Ban size={13} /> {t.void}
              </button>
            )}
            {isEdit && ["owner", "manager"].includes(user.role) && record.voided && (
              <button type="button" className="btn btn-sm" onClick={handleRestore} disabled={busy}>
                <RotateCcw size={13} /> {t.restore}
              </button>
            )}
            {isEdit && user.role === "owner" && (
              <button type="button" className="btn btn-sm btn-danger" onClick={handleDelete} disabled={busy}>
                <Trash2 size={13} /> {t.delete}
              </button>
            )}
          </div>
          <div style={{ display: "flex", gap: 8, marginLeft: "auto" }}>
            <button type="button" className="btn" onClick={onClose}>{t.cancel}</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? "Saving..." : t.save}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
