import React, { useState } from "react";
import { X, Printer, Download, Edit3, Plus } from "lucide-react";
import { exportCsv, num, rupee } from "../api.js";

export default function LabourLedgerDrawer({
  labour,
  sectionLabel = "Labour",
  records,
  user,
  onClose,
  onEditRecord,
  onPayLabour,
  onAddWork,
}) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  if (!labour) return null;

  const recById = new Map((records || []).map((r) => [String(r._id), r]));
  const filteredTimeline = (labour.timeline || []).filter((row) => {
    if (from && row.date < from) return false;
    if (to && row.date > to) return false;
    return true;
  });

  const isPather = labour.workType === "pather";
  const isLineWork = labour.workType === "bharai" || labour.workType === "nikashi";
  const qtyLabel = isLineWork
    ? `${num(labour.totalQty)} Lines / Qty`
    : labour.totalQty > 0
    ? `${num(labour.totalQty)} Bricks`
    : "";

  return (
    <div className="overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog wide">
        <div className="dialog-head">
          <div>
            <h2>{labour.workerName} — {sectionLabel} Account</h2>
            <small style={{ color: "#64748b" }}>
              {labour.role || sectionLabel}
              {qtyLabel ? ` · ${qtyLabel}` : ""} · Entries: {labour.entriesCount ?? (labour.accruals?.length || 0)} · Payments: {labour.paymentsCount ?? (labour.payments?.length || 0)}
              {labour.lastRate > 0 ? ` · Prev Rate: ${rupee(labour.lastRate)}` : ""}
            </small>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button
              className="btn btn-sm"
              onClick={() =>
                exportCsv(
                  `${labour.workerName}-${sectionLabel}-ledger.csv`,
                  ["Date", "Ref", "Brick Qty / Lines", "Particulars", "Earned (Cr)", "Paid (Dr)", "Balance"],
                  filteredTimeline.map((r) => [
                    r.date,
                    r.serialNo,
                    r.quantity || 0,
                    r.particulars,
                    r.cr || 0,
                    r.dr || 0,
                    `${Math.abs(r.runningBalance)} ${r.runningType.toUpperCase()}`,
                  ])
                )
              }
            >
              <Download size={13} /> CSV
            </button>
            <button className="btn btn-sm" onClick={() => window.print()}>
              <Printer size={13} /> Print / PDF
            </button>
            <button className="btn btn-sm" onClick={onClose}>
              <X size={15} />
            </button>
          </div>
        </div>

        <div className="kpi-grid" style={{ marginBottom: 14 }}>
          <div className="kpi-card">
            <div className="kpi-top">Total Earned (Work Done)</div>
            <div className="kpi-val c-indigo">{rupee(labour.totalEarned)}</div>
            <div className="kpi-sub">{qtyLabel || "All work & wage entries"}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-top">Total Paid</div>
            <div className="kpi-val c-green">{rupee(labour.totalPaid)}</div>
            <div className="kpi-sub">Synced with Kharcha & Cashbook</div>
          </div>
          <div className="kpi-card dark">
            <div className="kpi-top">Remaining Balance</div>
            <div className={`kpi-val ${labour.netPayable > 0 ? "c-amber" : "c-green"}`}>
              {rupee(Math.abs(labour.netPayable))}{" "}
              <span style={{ fontSize: 13 }}>
                {labour.netPayable > 0 ? "Remaining" : labour.netPayable < 0 ? "Advance" : "Settled"}
              </span>
            </div>
            <div className="kpi-sub">Live synchronized balance</div>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
            marginBottom: 12,
          }}
        >
          <div className="filter-bar" style={{ margin: 0, padding: "8px 10px" }}>
            <label>
              From
              <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label>
              To
              <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </label>
            {(from || to) && (
              <button className="btn btn-sm" onClick={() => { setFrom(""); setTo(""); }}>
                Clear
              </button>
            )}
          </div>
          {!user.readOnly && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {onAddWork && (
                <button
                  className="btn btn-primary"
                  onClick={() =>
                    onAddWork({
                      partyId: labour.partyId || "",
                      workType: labour.workType || "pather",
                      wageBasis: isLineWork ? "per-line" : "per-1000",
                      rate: labour.lastRate > 0 ? labour.lastRate : "",
                      prevRate: labour.lastRate || 0,
                      quickPathai: true,
                    })
                  }
                >
                  <Plus size={14} /> {isPather ? "Add Brick Quantity" : isLineWork ? "Add Lines / Work" : "Add Work"}
                </button>
              )}
              <button
                className="btn btn-success"
                onClick={() =>
                  onPayLabour({
                    workerName: labour.workerName,
                    workerId: labour.workerId || "",
                    workType: labour.workType || "",
                    amount: labour.netPayable > 0 ? labour.netPayable : "",
                  })
                }
              >
                <Plus size={14} /> Pay Labour
              </button>
            </div>
          )}
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Ref</th>
                <th className="num">{isLineWork ? "Lines / Qty" : "Brick Quantity"}</th>
                <th>Work / Payment Details</th>
                <th className="num">Earned (Cr)</th>
                <th className="num">Paid (Dr)</th>
                <th className="num">Remaining</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filteredTimeline.length ? (
                filteredTimeline.map((row, idx) => {
                  const linked = recById.get(String(row.recordId));
                  return (
                    <tr key={`${row.recordId}-${idx}`}>
                      <td>{row.date}</td>
                      <td>
                        <span className="badge badge-slate">
                          {row.serialNo || row.recordKind}
                        </span>
                      </td>
                      <td className="num">
                        {row.recordKind === "raseed" && row.quantity > 0 ? (
                          <b>{num(row.quantity)}</b>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>{row.particulars}</td>
                      <td className="num c-indigo">{row.cr ? rupee(row.cr) : "—"}</td>
                      <td className="num c-green">{row.dr ? rupee(row.dr) : "—"}</td>
                      <td className="num">
                        {rupee(Math.abs(row.runningBalance))}{" "}
                        <span
                          className={`badge ${
                            row.runningType === "cr"
                              ? "badge-amber"
                              : row.runningType === "dr"
                              ? "badge-indigo"
                              : "badge-green"
                          }`}
                        >
                          {row.runningType === "cr" ? "DUE" : row.runningType === "dr" ? "ADV" : "PAID"}
                        </span>
                      </td>
                      <td>
                        {!user.readOnly && linked && (
                          <button
                            className="btn btn-sm"
                            onClick={() => onEditRecord(linked)}
                          >
                            <Edit3 size={12} /> Edit
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={8} className="empty">
                    No work entries or payments yet
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
