import React, { useState } from "react";
import {
  X,
  Edit3,
  Printer,
  Plus,
  MessageCircle,
  ArrowLeftRight,
  ExternalLink,
  Eye,
} from "lucide-react";
import { num, rupee, api } from "../api.js";

export default function KpiDetailModal({
  type,
  selectedDate,
  company,
  summary,
  records,
  ledgerByParty,
  user,
  onClose,
  onSaved,
  onEditRecord,
  onPrintBill,
  onOpenParty,
  onQuickCreate,
  onNavigate,
  onPreviewMedia,
}) {
  const [recTab, setRecTab] = useState("parties");
  const [editingOpen, setEditingOpen] = useState(false);
  const [openCashInput, setOpenCashInput] = useState("");
  const [openOnlineInput, setOpenOnlineInput] = useState("");
  const [savingOpen, setSavingOpen] = useState(false);
  if (!type) return null;

  const live = (records || []).filter((r) => !r.voided);
  const parties = live.filter((r) => r.kind === "party");
  const partyById = new Map(parties.map((p) => [String(p._id), p]));
  const recById = new Map(live.map((r) => [String(r._id), r]));

  const todaysSales = live.filter((r) => r.kind === "sale" && r.date === selectedDate);
  const todaysPurchases = live.filter((r) => r.kind === "purchase" && r.date === selectedDate);
  const cb = summary?.cashbook || {};

  const receivableParties = (summary?.partyLedgers || [])
    .filter((p) => p.due > 0)
    .sort((a, b) => b.due - a.due);

  const payableParties = (summary?.partyLedgers || [])
    .filter((p) => p.payable > 0)
    .sort((a, b) => b.payable - a.payable);

  const openReceivableBills = [];
  for (const pl of receivableParties) {
    for (const ch of pl.charges || []) {
      const rem = Math.max(0, Number(ch.amount || 0) - Number(ch.paid || 0));
      if (rem > 0) {
        const srcRec = recById.get(String(ch.recordId || ch.source || ""));
        openReceivableBills.push({
          ...ch,
          remaining: rem,
          partyId: pl.partyId,
          partyName: pl.partyName,
          phone: pl.phone,
          createdTimestamp: ch.createdAt || srcRec?.createdAt || "",
          srcRec,
        });
      }
    }
  }
  openReceivableBills.sort((a, b) => b.date.localeCompare(a.date));

  const titleMap = {
    receivables: "Total Receivables (Dr) — Full Breakdown",
    todaySales: `Today's Sales — ${selectedDate}`,
    todayPurchases: `Today's Purchases — ${selectedDate}`,
    cashBank: `Cash in Hand & Bank / Online — ${selectedDate}`,
  };

  return (
    <div className="overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog wide">
        <div className="dialog-head">
          <div>
            <h2>{titleMap[type] || "Details"}</h2>
            <small style={{ color: "#64748b" }}>
              Live synchronized breakdown — click Edit or Open Khata on any entry
            </small>
          </div>
          <button className="btn btn-sm" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        {/* 1. RECEIVABLES & PAYABLES */}
        {type === "receivables" && (
          <>
            <div className="kpi-grid">
              <div className="kpi-card dark">
                <div className="kpi-top">Total Receivable (Dr)</div>
                <div className="kpi-val c-red">{rupee(summary?.totalReceivables)}</div>
                <div className="kpi-sub">{receivableParties.length} parties owe us</div>
              </div>
              <div className="kpi-card">
                <div className="kpi-top">Open Unpaid / Partial Bills</div>
                <div className="kpi-val c-indigo">{openReceivableBills.length}</div>
                <div className="kpi-sub">Allocated FIFO oldest-first</div>
              </div>
              <div className="kpi-card">
                <div className="kpi-top">Total Payables (Cr)</div>
                <div className="kpi-val c-green">{rupee(summary?.totalPayables)}</div>
                <div className="kpi-sub">{payableParties.length} parties we owe</div>
              </div>
            </div>

            <div className="subtabs">
              <button className={`subtab ${recTab === "parties" ? "active" : ""}`} onClick={() => setRecTab("parties")}>
                BY PARTY ({receivableParties.length})
              </button>
              <button className={`subtab ${recTab === "bills" ? "active" : ""}`} onClick={() => setRecTab("bills")}>
                ALL UNPAID / PARTIAL BILLS ({openReceivableBills.length})
              </button>
              <button className={`subtab ${recTab === "payables" ? "active" : ""}`} onClick={() => setRecTab("payables")}>
                PAYABLES Cr ({payableParties.length})
              </button>
            </div>

            {recTab === "parties" && (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Party (Whom to Take From)</th>
                      <th>Type & Phone</th>
                      <th>Party Created</th>
                      <th className="num">Total Sales</th>
                      <th className="num">Paid</th>
                      <th className="num">Receivable (Dr)</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {receivableParties.map((pl) => {
                      const pDoc = partyById.get(String(pl.partyId));
                      const phoneClean = String(pl.phone || "").replace(/\D/g, "");
                      return (
                        <tr key={pl.partyId}>
                          <td>
                            <b
                              style={{ color: "#4f46e5", cursor: "pointer" }}
                              onClick={() => {
                                if (pDoc) {
                                  onClose();
                                  onOpenParty(pDoc);
                                }
                              }}
                            >
                              {pl.partyName}
                            </b>
                          </td>
                          <td>
                            <span className="badge badge-slate">{pl.partyType}</span>{" "}
                            <small>{pl.phone || ""}</small>
                          </td>
                          <td>
                            {pDoc?.date || "—"}
                            {pDoc?.createdAt && (
                              <div style={{ fontSize: 11, color: "#64748b" }}>
                                {new Date(pDoc.createdAt).toLocaleString("en-IN")}
                              </div>
                            )}
                          </td>
                          <td className="num">{rupee(pl.totalSales)}</td>
                          <td className="num c-green">{rupee(pl.totalPayments)}</td>
                          <td className="num c-red"><b>{rupee(pl.due)}</b></td>
                          <td>
                            <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                              {pDoc && (
                                <button
                                  className="btn btn-sm btn-primary"
                                  onClick={() => {
                                    onClose();
                                    onOpenParty(pDoc);
                                  }}
                                >
                                  Khata
                                </button>
                              )}
                              {!user.readOnly && (
                                <button
                                  className="btn btn-sm"
                                  onClick={() =>
                                    onQuickCreate("payment", "Record Receipt", {
                                      partyId: String(pl.partyId),
                                      paymentType: "payment",
                                      amount: pl.due,
                                    })
                                  }
                                >
                                  + Receive
                                </button>
                              )}
                              {phoneClean && (
                                <button
                                  className="btn btn-sm"
                                  onClick={() => {
                                    const msg = encodeURIComponent(
                                      `Namaste ${pl.partyName}, your pending BrickField Hisab balance is ${rupee(pl.due)}.`
                                    );
                                    window.open(
                                      `https://wa.me/${phoneClean.length === 10 ? "91" + phoneClean : phoneClean}?text=${msg}`,
                                      "_blank"
                                    );
                                  }}
                                >
                                  <MessageCircle size={12} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {!receivableParties.length && (
                      <tr><td colSpan={7} className="empty">No pending receivables (Dr)</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {recTab === "bills" && (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Bill Date / Created</th>
                      <th>Ref / Bill</th>
                      <th>Party</th>
                      <th>Details</th>
                      <th className="num">Total</th>
                      <th className="num">Paid</th>
                      <th className="num">Due</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {openReceivableBills.map((b, i) => (
                      <tr key={`${b.recordId}-${i}`}>
                        <td>
                          <b>{b.date}</b>
                          {b.createdTimestamp && (
                            <div style={{ fontSize: 11, color: "#64748b" }}>
                              {new Date(b.createdTimestamp).toLocaleString("en-IN")}
                            </div>
                          )}
                        </td>
                        <td><span className="badge badge-indigo">{b.serialNo || b.recordKind}</span></td>
                        <td><b>{b.partyName}</b></td>
                        <td>{b.label}</td>
                        <td className="num">{rupee(b.amount)}</td>
                        <td className="num c-green">{rupee(b.paid)}</td>
                        <td className="num c-red"><b>{rupee(b.remaining)}</b></td>
                        <td>
                          {!user.readOnly && b.srcRec && (
                            <button className="btn btn-sm" onClick={() => onEditRecord(b.srcRec)}>
                              <Edit3 size={12} /> Edit
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                    {!openReceivableBills.length && (
                      <tr><td colSpan={8} className="empty">All receivable bills are settled</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {recTab === "payables" && (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Party (Whom We Owe)</th>
                      <th>Type</th>
                      <th className="num">Purchases / Raseed</th>
                      <th className="num">Paid Out</th>
                      <th className="num">Payable (Cr)</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payableParties.map((pl) => {
                      const pDoc = partyById.get(String(pl.partyId));
                      return (
                        <tr key={pl.partyId}>
                          <td><b>{pl.partyName}</b></td>
                          <td><span className="badge badge-slate">{pl.partyType}</span></td>
                          <td className="num">{rupee(pl.totalPurchases + pl.totalRaseedEarned)}</td>
                          <td className="num c-green">{rupee(pl.totalPayouts)}</td>
                          <td className="num c-amber"><b>{rupee(pl.payable)}</b></td>
                          <td>
                            <div style={{ display: "flex", gap: 5 }}>
                              {pDoc && (
                                <button className="btn btn-sm btn-primary" onClick={() => { onClose(); onOpenParty(pDoc); }}>
                                  Khata
                                </button>
                              )}
                              {!user.readOnly && (
                                <button
                                  className="btn btn-sm"
                                  onClick={() =>
                                    onQuickCreate("payment", "Pay Supplier / Labour", {
                                      partyId: String(pl.partyId),
                                      paymentType: "payout",
                                      amount: pl.payable,
                                    })
                                  }
                                >
                                  Pay
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {!payableParties.length && (
                      <tr><td colSpan={6} className="empty">No pending payables (Cr)</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {/* 2. TODAY'S SALES */}
        {type === "todaySales" && (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
              <div>
                <b>{todaysSales.length}</b> bills · <b>{num(todaysSales.reduce((s, r) => s + Number(r.data.quantity || 0), 0))}</b> bricks · Total{" "}
                <b className="c-indigo">{rupee(summary?.todaySales)}</b>
              </div>
              <div style={{ display: "flex", gap: 6 }}>
                {!user.readOnly && (
                  <button className="btn btn-sm btn-primary" onClick={() => onQuickCreate("sale", "New Sale Bill", { date: selectedDate })}>
                    <Plus size={13} /> Add Sale
                  </button>
                )}
                <button className="btn btn-sm" onClick={() => { onClose(); onNavigate("sales"); }}>
                  <ExternalLink size={13} /> Open Sales Tab
                </button>
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Bill No</th>
                    <th>Created</th>
                    <th>Party</th>
                    <th>Item & Qty</th>
                    <th>Tractor</th>
                    <th className="num">Total</th>
                    <th className="num">Paid</th>
                    <th className="num">Due</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {todaysSales.map((r) => {
                    const l = ledgerByParty?.[String(r.data.partyId)];
                    const ch = l?.charges?.filter((c) => String(c.source) === String(r._id)) || [];
                    const paid = ch.reduce((s, c) => s + Number(c.paid || 0), 0);
                    const total = Number(r.data.total || 0);
                    return (
                      <tr key={r._id}>
                        <td><span className="badge badge-indigo">{r.serialNo || "—"}</span></td>
                        <td style={{ fontSize: 11.5, color: "#64748b" }}>
                          {r.createdAt ? new Date(r.createdAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : r.date}
                        </td>
                        <td><b>{r.data.partyName || "—"}</b></td>
                        <td>{r.data.itemName || r.data.brickType} · {num(r.data.quantity)} @ {rupee(r.data.rate)}</td>
                        <td>{r.data.tractorName || "—"}</td>
                        <td className="num">{rupee(total)}</td>
                        <td className="num c-green">{rupee(paid)}</td>
                        <td className="num c-red">{rupee(Math.max(0, total - paid))}</td>
                        <td>
                          <div style={{ display: "flex", gap: 5 }}>
                            <button className="btn btn-sm" onClick={() => onPrintBill(r)}><Printer size={12} /></button>
                            {!user.readOnly && (
                              <button className="btn btn-sm" onClick={() => onEditRecord(r, "Sale Bill")}><Edit3 size={12} /></button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {!todaysSales.length && <tr><td colSpan={9} className="empty">No sales recorded on {selectedDate}</td></tr>}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* 3. TODAY'S PURCHASES */}
        {type === "todayPurchases" && (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
              <div>
                <b>{todaysPurchases.length}</b> bills · Total{" "}
                <b className="c-amber">{rupee(summary?.todayPurchases)}</b>
              </div>
              <div style={{ display: "flex", gap: 6 }}>
                {!user.readOnly && (
                  <button className="btn btn-sm btn-primary" onClick={() => onQuickCreate("purchase", "New Purchase Bill", { date: selectedDate })}>
                    <Plus size={13} /> Add Purchase
                  </button>
                )}
                <button className="btn btn-sm" onClick={() => { onClose(); onNavigate("purchases"); }}>
                  <ExternalLink size={13} /> Open Purchases Tab
                </button>
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Bill No</th>
                    <th>Created</th>
                    <th>Supplier</th>
                    <th>Material & Qty</th>
                    <th>Godown</th>
                    <th className="num">Total</th>
                    <th className="num">Paid</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {todaysPurchases.map((r) => (
                    <tr key={r._id}>
                      <td><span className="badge badge-amber">{r.serialNo || "—"}</span></td>
                      <td style={{ fontSize: 11.5, color: "#64748b" }}>
                        {r.createdAt ? new Date(r.createdAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : r.date}
                      </td>
                      <td><b>{r.data.partyName || "—"}</b></td>
                      <td>{r.data.itemName} · {num(r.data.quantity)} {r.data.unit} @ {rupee(r.data.rate)}</td>
                      <td>{r.data.godownName || "—"}</td>
                      <td className="num">{rupee(r.data.total)}</td>
                      <td className="num c-green">{rupee(r.data.paidAmount)}</td>
                      <td>
                        <div style={{ display: "flex", gap: 5 }}>
                          <button className="btn btn-sm" onClick={() => onPrintBill(r)}><Printer size={12} /></button>
                          {!user.readOnly && (
                            <button className="btn btn-sm" onClick={() => onEditRecord(r, "Purchase")}><Edit3 size={12} /></button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!todaysPurchases.length && <tr><td colSpan={8} className="empty">No purchases recorded on {selectedDate}</td></tr>}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* 4. CASH IN HAND & BANK / ONLINE */}
        {type === "cashBank" && (() => {
          const yearOpenCash = Number(company?.openingCash || 0);
          const yearOpenOnline = Number(company?.openingOnline || 0);
          const yearOpenTotal = yearOpenCash + yearOpenOnline;
          const fyLabel = company?.activeFinancialYear || "2026-27";
          const canEditOpen = ["owner", "manager"].includes(user?.role);

          const saveYearOpening = async (e) => {
            e.preventDefault();
            setSavingOpen(true);
            try {
              await api("/business", {
                method: "PATCH",
                body: JSON.stringify({
                  openingCash: Number(openCashInput || 0),
                  openingOnline: Number(openOnlineInput || 0),
                }),
              });
              setEditingOpen(false);
              if (onSaved) await onSaved();
            } finally {
              setSavingOpen(false);
            }
          };

          return (
            <>
              <div
                style={{
                  background: "#f8fafc",
                  border: "1px solid #cbd5e1",
                  borderRadius: 12,
                  padding: "12px 14px",
                  marginBottom: 14,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: "#475569", textTransform: "uppercase" }}>
                      Year Starting Opening Balance (FY {fyLabel})
                    </div>
                    <div style={{ fontSize: 14, marginTop: 4, color: "#0f172a" }}>
                      Starting this year with{" "}
                      <b>Cash: {rupee(yearOpenCash)}</b> + <b>Bank / Online: {rupee(yearOpenOnline)}</b> ={" "}
                      <b style={{ color: "#059669" }}>{rupee(yearOpenTotal)}</b>
                    </div>
                    <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 2 }}>
                      All sales, receipts, purchases, expenses & payouts are added/subtracted on top of this opening balance.
                    </div>
                  </div>
                  {canEditOpen && !editingOpen && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        setOpenCashInput(String(yearOpenCash));
                        setOpenOnlineInput(String(yearOpenOnline));
                        setEditingOpen(true);
                      }}
                    >
                      <Edit3 size={13} /> Set / Edit Year Opening
                    </button>
                  )}
                </div>

                {editingOpen && (
                  <form
                    onSubmit={saveYearOpening}
                    style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end", marginTop: 10, paddingTop: 10, borderTop: "1px dashed #cbd5e1" }}
                  >
                    <label style={{ fontSize: 12, fontWeight: 600 }}>
                      Opening Cash (₹)
                      <input
                        type="number"
                        step="any"
                        value={openCashInput}
                        onChange={(e) => setOpenCashInput(e.target.value)}
                        style={{ display: "block", marginTop: 4, padding: "6px 8px", borderRadius: 8, border: "1px solid #cbd5e1", width: 150 }}
                      />
                    </label>
                    <label style={{ fontSize: 12, fontWeight: 600 }}>
                      Opening Bank / Online (₹)
                      <input
                        type="number"
                        step="any"
                        value={openOnlineInput}
                        onChange={(e) => setOpenOnlineInput(e.target.value)}
                        style={{ display: "block", marginTop: 4, padding: "6px 8px", borderRadius: 8, border: "1px solid #cbd5e1", width: 160 }}
                      />
                    </label>
                    <button type="submit" className="btn btn-sm btn-primary" disabled={savingOpen}>
                      {savingOpen ? "Saving..." : "Save Opening Balance"}
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => setEditingOpen(false)}>
                      Cancel
                    </button>
                  </form>
                )}
              </div>

              <div className="kpi-grid">
                <div className="kpi-card">
                  <div className="kpi-top">Cash in Hand (Closing)</div>
                  <div className="kpi-val c-green">{rupee(cb.closing)}</div>
                  <div className="kpi-sub">Day Open: {rupee(cb.opening)} · +In: {rupee(cb.received)} · -Out: {rupee(cb.paid)}</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-top">Online / Bank (Closing)</div>
                  <div className="kpi-val c-indigo">{rupee(cb.closingOnline)}</div>
                  <div className="kpi-sub">Day Open: {rupee(cb.openingOnline)} · +In: {rupee(cb.receivedOnline)} · -Out: {rupee(cb.paidOnline)}</div>
                </div>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                <b>Today's Cash & Bank Movements ({(cb.entries || []).length})</b>
                <div style={{ display: "flex", gap: 6 }}>
                  {!user.readOnly && (
                    <button className="btn btn-sm" onClick={() => onQuickCreate("cash-transfer", "Cash ↔ Bank Contra", { date: selectedDate })}>
                      <ArrowLeftRight size={13} /> Contra Transfer
                    </button>
                  )}
                  <button className="btn btn-sm btn-primary" onClick={() => { onClose(); onNavigate("daybook"); }}>
                    <ExternalLink size={13} /> Open Full Day Book
                  </button>
                </div>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Module / Ref</th>
                      <th>Particulars</th>
                      <th>Mode</th>
                      <th className="num">In (+)</th>
                      <th className="num">Out (-)</th>
                      <th>Proof</th>
                      <th>Edit</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr style={{ background: "#f8fafc" }}>
                      <td><span className="badge badge-slate">FY {fyLabel}</span></td>
                      <td><b>Year Starting Opening Balance (Cash {rupee(yearOpenCash)} + Bank {rupee(yearOpenOnline)})</b></td>
                      <td><span className="badge badge-slate">opening</span></td>
                      <td className="num c-green">{rupee(yearOpenTotal)}</td>
                      <td className="num">—</td>
                      <td>—</td>
                      <td>—</td>
                    </tr>
                    {(cb.entries || []).map((e, idx) => {
                      const rec = recById.get(String(e.recordId));
                      return (
                        <tr key={`${e.recordId}-${idx}`}>
                          <td><span className="badge badge-slate">{e.serialNo || e.recordKind}</span></td>
                          <td><b>{e.label}</b></td>
                          <td><span className="badge badge-indigo">{e.mode}</span></td>
                          <td className="num c-green">{e.in ? rupee(e.in) : "—"}</td>
                          <td className="num c-red">{e.out ? rupee(e.out) : "—"}</td>
                          <td>
                            {e.proof ? (
                              <button className="btn btn-sm" onClick={() => onPreviewMedia(e.proof)}>
                                <Eye size={12} />
                              </button>
                            ) : "—"}
                          </td>
                          <td>
                            {!user.readOnly && rec && (
                              <button className="btn btn-sm" onClick={() => onEditRecord(rec)}>
                                <Edit3 size={12} />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {!(cb.entries || []).length && (
                      <tr><td colSpan={7} className="empty">No cash or online movements on {selectedDate}</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </>
          );
        })()}
      </div>
    </div>
  );
}
