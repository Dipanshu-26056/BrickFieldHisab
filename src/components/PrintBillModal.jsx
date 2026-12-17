import React from "react";
import { Printer, X } from "lucide-react";
import { rupee } from "../api.js";

export default function PrintBillModal({ bill, company, onClose }) {
  if (!bill) return null;
  const d = bill.data || {};
  const isSale = bill.kind === "sale";
  const isPurchase = bill.kind === "purchase";
  const isRaseed = bill.kind === "raseed";

  return (
    <div className="overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" style={{ width: "min(100%, 660px)" }}>
        <div className="dialog-head no-print">
          <h2>Bill / Slip Preview</h2>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn btn-sm btn-primary" onClick={() => window.print()}>
              <Printer size={14} /> Print / Save PDF
            </button>
            <button className="btn btn-sm" onClick={onClose}>
              <X size={15} />
            </button>
          </div>
        </div>

        <div style={{ border: "1px solid #cbd5e1", borderRadius: 12, padding: 20, background: "#fff" }}>
          <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "2px solid #0f172a", paddingBottom: 12, marginBottom: 14 }}>
            <div>
              <h2 style={{ margin: 0 }}>{company?.businessName || "My Brickfield"}</h2>
              <div style={{ fontSize: 12, color: "#475569" }}>
                {company?.address} {company?.phone ? `· ${company.phone}` : ""}
                {company?.gstin ? ` · GSTIN: ${company.gstin}` : ""}
              </div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div style={{ fontWeight: 800, fontSize: 16 }}>
                {isSale ? "TAX / SALES BILL" : isPurchase ? "PURCHASE BILL" : isRaseed ? "RASEED SLIP" : "VOUCHER"}
              </div>
              <div style={{ fontSize: 12, color: "#475569" }}>No: {bill.serialNo || bill._id.slice(-6)}</div>
              <div style={{ fontSize: 12, color: "#475569" }}>Date: {bill.date}</div>
            </div>
          </div>

          <div style={{ marginBottom: 14, fontSize: 13.5 }}>
            <b>Party:</b> {d.partyName || d.workerName || d.personName || "—"}
            {d.supplierName && <span style={{ marginLeft: 14 }}><b>Supplier:</b> {d.supplierName}</span>}
            {d.note && <div style={{ color: "#64748b", marginTop: 4 }}>Note / Location: {d.note}</div>}
          </div>

          <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: 14 }}>
            <thead>
              <tr>
                <th style={{ border: "1px solid #e2e8f0", padding: 8 }}>Particulars</th>
                <th style={{ border: "1px solid #e2e8f0", padding: 8 }} className="num">Qty</th>
                <th style={{ border: "1px solid #e2e8f0", padding: 8 }} className="num">Rate</th>
                <th style={{ border: "1px solid #e2e8f0", padding: 8 }} className="num">Amount</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style={{ border: "1px solid #e2e8f0", padding: 8 }}>
                  {d.itemName || d.brickType || d.workType || d.category || bill.kind}
                </td>
                <td style={{ border: "1px solid #e2e8f0", padding: 8 }} className="num">
                  {Number(d.quantity || 1).toLocaleString("en-IN")} {d.unit || ""}
                </td>
                <td style={{ border: "1px solid #e2e8f0", padding: 8 }} className="num">
                  {rupee(d.rate || d.amount)}
                </td>
                <td style={{ border: "1px solid #e2e8f0", padding: 8 }} className="num">
                  {rupee(d.brickAmount || d.itemAmount || d.totalAmount || d.amount)}
                </td>
              </tr>
              {(Number(d.deliveryCharge || 0) > 0 || Number(d.freightCharge || 0) > 0) && (
                <tr>
                  <td colSpan={3} style={{ border: "1px solid #e2e8f0", padding: 8 }}>
                    Tractor / Geda Freight Charge
                  </td>
                  <td style={{ border: "1px solid #e2e8f0", padding: 8 }} className="num">
                    {rupee(d.deliveryCharge || d.freightCharge)}
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14 }}>
            <div>
              {Number(d.paidAmount || 0) > 0 && (
                <span>Paid Now ({d.paidMode}): <b>{rupee(d.paidAmount)}</b></span>
              )}
            </div>
            <div style={{ fontSize: 17 }}>
              Total: <b>{rupee(d.total || d.totalAmount || d.amount)}</b>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
