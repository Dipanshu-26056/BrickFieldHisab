import React, { useState } from "react";
import { X, Printer, Download, Edit3, Plus } from "lucide-react";
import { exportCsv, rupee } from "../api.js";

export default function TractorKhaataDrawer({
  khaata,
  tractorRecord,
  records,
  user,
  onClose,
  onEditRecord,
  onPayBhada,
}) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  if (!khaata) return null;

  const recById = new Map((records || []).map((r) => [String(r._id), r]));
  const filteredTimeline = (khaata.timeline || []).filter((row) => {
    if (from && row.date < from) return false;
    if (to && row.date > to) return false;
    return true;
  });

  return (
    <div className="overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog wide">
        <div className="dialog-head">
          <div>
            <h2>{khaata.tractorName} — Tractor Bhada Khaata</h2>
            <small style={{ color: "#64748b" }}>
              {khaata.driverName ? `Driver: ${khaata.driverName}` : "Tractor Account"}
              {khaata.phone ? ` · ${khaata.phone}` : ""} · Trips: {khaata.totalTrips}
            </small>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {!user.readOnly && tractorRecord && (
              <button className="btn btn-sm" onClick={() => onEditRecord(tractorRecord, "Tractor")}>
                <Edit3 size={13} /> Edit Tractor
              </button>
            )}
            <button
              className="btn btn-sm"
              onClick={() =>
                exportCsv(
                  `${khaata.tractorName}-bhada-khaata.csv`,
                  ["Date", "Ref", "Particulars", "Credit (Cr)", "Debit (Dr)", "Balance"],
                  filteredTimeline.map((r) => [
                    r.date,
                    r.serialNo,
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
          <div className="kpi-card dark">
            <div className="kpi-top">Net Bhada Balance</div>
            <div
              className={`kpi-val ${
                khaata.balanceType === "cr"
                  ? "c-amber"
                  : khaata.balanceType === "dr"
                  ? "c-indigo"
                  : "c-green"
              }`}
            >
              {rupee(khaata.absBalance)}{" "}
              <span style={{ fontSize: 13 }}>
                {khaata.balanceType === "cr"
                  ? "Cr (Payable)"
                  : khaata.balanceType === "dr"
                  ? "Dr (Advance)"
                  : "Settled"}
              </span>
            </div>
            <div className="kpi-sub">Total Trips: {khaata.totalTrips}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-top">Total Bhada Credited (Cr)</div>
            <div className="kpi-val c-green">{rupee(khaata.totalCredited)}</div>
            <div className="kpi-sub">Earned from Sales & Geda trips</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-top">Total Paid / Debited (Dr)</div>
            <div className="kpi-val c-red">{rupee(khaata.totalDebited)}</div>
            <div className="kpi-sub">Synced to Bhatta Kharcha & Cashbook</div>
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
            <button
              className="btn btn-primary"
              onClick={() =>
                onPayBhada({
                  tractorId: khaata.tractorId || "__custom__",
                  tractorName: khaata.tractorName,
                  amount: khaata.payable > 0 ? khaata.payable : "",
                  paidTo: khaata.driverName || "",
                })
              }
            >
              <Plus size={14} /> Pay Tractor Bhada
            </button>
          )}
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Ref / Bill</th>
                <th>Particulars</th>
                <th className="num">Credited (Cr)</th>
                <th className="num">Paid / Debited (Dr)</th>
                <th className="num">Balance</th>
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
                      <td>{row.particulars}</td>
                      <td className="num c-green">{row.cr ? rupee(row.cr) : "—"}</td>
                      <td className="num c-red">{row.dr ? rupee(row.dr) : "—"}</td>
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
                          {row.runningType.toUpperCase()}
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
                  <td colSpan={7} className="empty">
                    No trips or bhada payments yet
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
