import React, { useEffect, useState } from "react";
import { X, Printer, Download, MessageCircle, Edit3, Plus } from "lucide-react";
import { api, exportCsv, rupee } from "../api.js";

export default function PartyLedgerDrawer({
  party,
  records,
  onClose,
  onEditRecord,
  onQuickAction,
}) {
  const [ledger, setLedger] = useState(null);
  const [tab, setTab] = useState("timeline");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  useEffect(() => {
    if (!party?._id) return;
    api(`/ledger/${party._id}`).then(setLedger).catch(() => {});
  }, [party?._id, records]);

  if (!party) return null;

  const filteredTimeline = (ledger?.timeline || []).filter((row) => {
    if (from && row.date < from) return false;
    if (to && row.date > to) return false;
    return true;
  });

  const sendWhatsApp = () => {
    const phone = String(party.data.phone || "").replace(/\D/g, "");
    const balText =
      ledger?.balanceType === "dr"
        ? `Receivable (बाक़ी): ${rupee(ledger.due)}`
        : ledger?.balanceType === "cr"
        ? `Payable / Credit: ${rupee(ledger.payable)}`
        : "Settled (₹0)";
    const msg = encodeURIComponent(
      `Namaste ${party.data.name},\nYour current Khata balance summary:\n${balText}\nTotal Sales: ${rupee(
        ledger?.totalSales
      )}\nTotal Payments: ${rupee(ledger?.totalPayments)}\n— Sent via BrickField Hisab`
    );
    window.open(`https://wa.me/${phone.length === 10 ? "91" + phone : phone}?text=${msg}`, "_blank");
  };

  return (
    <div className="overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog wide">
        <div className="dialog-head">
          <div>
            <h2>{party.data.name} — Party Khata</h2>
            <small style={{ color: "#64748b" }}>
              {party.data.partyType} {party.data.phone ? `· ${party.data.phone}` : ""}{" "}
              {party.data.address ? `· ${party.data.address}` : ""}
            </small>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button className="btn btn-sm" onClick={() => onEditRecord(party)}>
              <Edit3 size={13} /> Edit Party
            </button>
            <button className="btn btn-sm" onClick={sendWhatsApp}>
              <MessageCircle size={13} /> WhatsApp
            </button>
            <button
              className="btn btn-sm"
              onClick={() =>
                exportCsv(
                  `${party.data.name}-ledger.csv`,
                  ["Date", "Serial", "Particulars", "Dr", "Cr", "Balance"],
                  filteredTimeline.map((r) => [
                    r.date,
                    r.serialNo,
                    r.particulars,
                    r.dr || 0,
                    r.cr || 0,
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

        {!ledger ? (
          <div className="empty">Loading synchronized ledger...</div>
        ) : (
          <>
            <div className="kpi-grid" style={{ marginBottom: 14 }}>
              <div className="kpi-card dark">
                <div className="kpi-top">Net Balance</div>
                <div
                  className={`kpi-val ${
                    ledger.balanceType === "dr"
                      ? "c-red"
                      : ledger.balanceType === "cr"
                      ? "c-green"
                      : ""
                  }`}
                >
                  {rupee(ledger.absBalance)}{" "}
                  <span style={{ fontSize: 13 }}>
                    {ledger.balanceType === "dr"
                      ? "Dr (Receivable)"
                      : ledger.balanceType === "cr"
                      ? "Cr (Payable)"
                      : "Settled"}
                  </span>
                </div>
                <div className="kpi-sub">Advance Held: {rupee(ledger.advance)}</div>
              </div>
              <div className="kpi-card">
                <div className="kpi-top">Sales / Purchases</div>
                <div className="kpi-val" style={{ fontSize: 18 }}>
                  {rupee(ledger.totalSales)} / {rupee(ledger.totalPurchases)}
                </div>
                <div className="kpi-sub">Raseed Wages: {rupee(ledger.totalRaseedEarned)}</div>
              </div>
              <div className="kpi-card">
                <div className="kpi-top">Receipts / Paid Out</div>
                <div className="kpi-val" style={{ fontSize: 18 }}>
                  {rupee(ledger.totalPayments)} / {rupee(ledger.totalPayouts)}
                </div>
                <div className="kpi-sub">Live FIFO settled</div>
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
              <div className="subtabs" style={{ margin: 0 }}>
                <button className={`subtab ${tab === "timeline" ? "active" : ""}`} onClick={() => setTab("timeline")}>
                  Dr / Cr Statement ({filteredTimeline.length})
                </button>
                <button className={`subtab ${tab === "charges" ? "active" : ""}`} onClick={() => setTab("charges")}>
                  Receivable Bills ({ledger.charges.length})
                </button>
                <button className={`subtab ${tab === "payables" ? "active" : ""}`} onClick={() => setTab("payables")}>
                  Payables / Raseeds ({ledger.payables.length})
                </button>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button
                  className="btn btn-sm btn-primary"
                  onClick={() =>
                    onQuickAction("payment", "Record Receipt / Payment", {
                      partyId: String(party._id),
                      paymentType:
                        ledger.balanceType === "cr" ? "payout" : "payment",
                    })
                  }
                >
                  <Plus size={13} /> Payment / Receipt
                </button>
                <button
                  className="btn btn-sm"
                  onClick={() =>
                    onQuickAction("sale", "New Sale", { partyId: String(party._id) })
                  }
                >
                  <Plus size={13} /> Sale
                </button>
              </div>
            </div>

            {tab === "timeline" && (
              <>
                <div className="filter-bar">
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
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Ref</th>
                        <th>Particulars</th>
                        <th className="num">Debit (Dr)</th>
                        <th className="num">Credit (Cr)</th>
                        <th className="num">Balance</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredTimeline.length ? (
                        filteredTimeline.map((row, idx) => {
                          const linkedRec = records.find(
                            (x) => String(x._id) === String(row.recordId)
                          );
                          return (
                            <tr key={`${row.recordId}-${idx}`}>
                              <td>{row.date}</td>
                              <td><span className="badge badge-slate">{row.serialNo || row.recordKind}</span></td>
                              <td>{row.particulars}</td>
                              <td className="num c-red">{row.dr ? rupee(row.dr) : "—"}</td>
                              <td className="num c-green">{row.cr ? rupee(row.cr) : "—"}</td>
                              <td className="num">
                                {rupee(Math.abs(row.runningBalance))}{" "}
                                <span className={`badge ${row.runningType === "dr" ? "badge-red" : row.runningType === "cr" ? "badge-green" : "badge-slate"}`}>
                                  {row.runningType.toUpperCase()}
                                </span>
                              </td>
                              <td>
                                {linkedRec && (
                                  <button
                                    className="btn btn-sm"
                                    onClick={() => onEditRecord(linkedRec)}
                                  >
                                    <Edit3 size={12} /> Edit
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      ) : (
                        <tr><td colSpan={7} className="empty">No transactions yet</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            {tab === "charges" && (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Bill</th>
                      <th>Details</th>
                      <th className="num">Total</th>
                      <th className="num">Paid</th>
                      <th className="num">Due</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ledger.charges.length ? (
                      ledger.charges.map((c, idx) => {
                        const rem = Math.max(0, c.amount - c.paid);
                        return (
                          <tr key={idx}>
                            <td>{c.date}</td>
                            <td>{c.serialNo || "—"}</td>
                            <td>{c.label}</td>
                            <td className="num">{rupee(c.amount)}</td>
                            <td className="num c-green">{rupee(c.paid)}</td>
                            <td className="num c-red">{rupee(rem)}</td>
                            <td>
                              <span className={`badge ${rem <= 0 ? "badge-green" : c.paid > 0 ? "badge-amber" : "badge-red"}`}>
                                {rem <= 0 ? "Paid" : c.paid > 0 ? "Partial" : "Unpaid"}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr><td colSpan={7} className="empty">No receivable bills</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {tab === "payables" && (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Ref</th>
                      <th>Details</th>
                      <th className="num">Total</th>
                      <th className="num">Paid</th>
                      <th className="num">Remaining</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ledger.payables.length ? (
                      ledger.payables.map((b, idx) => {
                        const rem = Math.max(0, b.amount - b.paid);
                        return (
                          <tr key={idx}>
                            <td>{b.date}</td>
                            <td>{b.serialNo || "—"}</td>
                            <td>{b.label}</td>
                            <td className="num">{rupee(b.amount)}</td>
                            <td className="num c-green">{rupee(b.paid)}</td>
                            <td className="num c-amber">{rupee(rem)}</td>
                            <td>
                              <span className={`badge ${rem <= 0 ? "badge-green" : b.paid > 0 ? "badge-amber" : "badge-red"}`}>
                                {rem <= 0 ? "Paid" : b.paid > 0 ? "Partial" : "Unpaid"}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr><td colSpan={7} className="empty">No payable bills</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
