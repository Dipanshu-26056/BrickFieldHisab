import { money } from "./engine.js";

const esc = (v) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const inr = (n) =>
  "₹" + Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });

const num = (n) =>
  Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });

const renderTable = (headers, rows, emptyText = "No records") => {
  const ths = headers.map((h) => `<th>${esc(h)}</th>`).join("");
  const trs = rows.length
    ? rows
        .map(
          (r) =>
            `<tr>${r
              .map((c) =>
                typeof c === "object" && c !== null && "html" in c
                  ? `<td>${c.html}</td>`
                  : `<td>${esc(c)}</td>`
              )
              .join("")}</tr>`
        )
        .join("")
    : `<tr><td colspan="${headers.length}" class="empty">${esc(emptyText)}</td></tr>`;
  return `<div class="table-wrap"><table><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></div>`;
};

export function buildVisualBackupHtml({
  company,
  summary,
  reports,
  records,
  backupPayload,
  generatedAt,
}) {
  const activeRecords = [...records].sort((a, b) =>
    String(b.date || "").localeCompare(String(a.date || ""))
  );

  const sales = activeRecords.filter((r) => r.kind === "sale");
  const purchases = activeRecords.filter((r) => r.kind === "purchase");
  const payments = activeRecords.filter((r) => r.kind === "payment");
  const raseeds = activeRecords.filter((r) => r.kind === "raseed");
  const jalais = activeRecords.filter((r) => r.kind === "jalai");
  const expenses = activeRecords.filter(
    (r) =>
      r.kind === "expense" ||
      (r.kind === "holder-tx" && r.data?.type === "spent")
  );
  const tractorPayments = activeRecords.filter((r) => r.kind === "tractor-payment");
  const wagePayments = activeRecords.filter((r) => r.kind === "wage-payment");

  const cb = summary?.cashbook || {};
  const pnl = reports?.pnl || {};
  const partyLedgers = Array.isArray(summary?.partyLedgers) ? summary.partyLedgers : [];
  const tractorKhaatas = Array.isArray(summary?.tractorKhaatas?.tractors)
    ? summary.tractorKhaatas.tractors
    : [];
  const stockSummary = Array.isArray(summary?.stock?.items) ? summary.stock.items : [];
  const byWork = summary?.wages?.byWorkType || {};
  const labourAccounts = [
    ...(Array.isArray(byWork.pather) ? byWork.pather : []),
    ...(Array.isArray(byWork.bharai) ? byWork.bharai : []),
    ...(Array.isArray(byWork.nikashi) ? byWork.nikashi : []),
    ...(Array.isArray(summary?.wages?.workers) ? summary.wages.workers : []),
  ];

  const safeJson = JSON.stringify(backupPayload).replace(/<\/script/gi, "<\\/script");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${esc(company?.businessName || "BrickField Hisab")} — App Backup (${esc(generatedAt.slice(0, 10))})</title>
<style>
  :root {
    --bg: #f8fafc;
    --card: #ffffff;
    --ink: #0f172a;
    --muted: #64748b;
    --border: #e2e8f0;
    --brand: #b45309;
    --brand-soft: #fffbeb;
    --green: #15803d;
    --red: #b91c1c;
  }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background: var(--bg); color: var(--ink); font-size: 14px; }
  .topbar { background: #0f172a; color: #fff; padding: 16px 24px; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; }
  .topbar h1 { margin: 0; font-size: 20px; display: flex; align-items: center; gap: 10px; }
  .topbar small { display: block; color: #cbd5e1; font-size: 12px; margin-top: 3px; }
  .btn { background: #ea580c; color: #fff; border: none; padding: 8px 14px; border-radius: 8px; font-weight: 600; cursor: pointer; font-size: 13px; }
  .btn:hover { opacity: 0.92; }
  .tabs { display: flex; flex-wrap: wrap; gap: 8px; padding: 14px 24px; background: #fff; border-bottom: 1px solid var(--border); position: sticky; top: 0; z-index: 10; }
  .tab { background: #f1f5f9; color: #334155; border: 1px solid var(--border); padding: 7px 13px; border-radius: 8px; cursor: pointer; font-weight: 600; font-size: 13px; }
  .tab.active { background: #0f172a; color: #fff; border-color: #0f172a; }
  .wrap { max-width: 1280px; margin: 20px auto; padding: 0 20px 40px; }
  .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 14px; margin-bottom: 20px; }
  .kpi { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 14px 16px; }
  .kpi .lbl { font-size: 12px; color: var(--muted); font-weight: 600; text-transform: uppercase; }
  .kpi .val { font-size: 22px; font-weight: 700; margin-top: 6px; }
  .kpi.green .val { color: var(--green); }
  .kpi.red .val { color: var(--red); }
  .kpi.amber .val { color: var(--brand); }
  .card { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 16px; margin-bottom: 18px; }
  .card h2 { margin: 0 0 12px; font-size: 16px; }
  .table-wrap { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { border-bottom: 1px solid var(--border); padding: 8px 10px; text-align: left; white-space: nowrap; }
  th { background: #f8fafc; font-weight: 700; color: #475569; font-size: 12px; }
  .empty { text-align: center; color: var(--muted); padding: 20px; }
  .badge { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 600; }
  .b-dr { background: #dcfce7; color: #166534; }
  .b-cr { background: #fee2e2; color: #991b1b; }
  .b-neutral { background: #f1f5f9; color: #334155; }
  .panel { display: none; }
  .panel.active { display: block; }
  .notice { background: var(--brand-soft); border: 1px solid #fde68a; color: #92400e; padding: 10px 14px; border-radius: 10px; margin-bottom: 18px; font-size: 13px; }
  @media print { .tabs, .btn { display: none !important; } .panel { display: block !important; page-break-inside: avoid; } }
</style>
</head>
<body>
  <header class="topbar">
    <div>
      <h1>🧱 ${esc(company?.businessName || "BrickField Hisab")} — Offline App Backup</h1>
      <small>FY ${esc(company?.activeFinancialYear || "2026-27")} · Snapshot taken: ${esc(generatedAt)} · Total Active Records: ${activeRecords.length}</small>
    </div>
    <button class="btn" onclick="window.print()">🖨️ Print / Save PDF</button>
  </header>

  <nav class="tabs" id="tabBar">
    <button class="tab active" data-tab="overview">Overview</button>
    <button class="tab" data-tab="khata">Khata (${partyLedgers.length})</button>
    <button class="tab" data-tab="sales">Sales (${sales.length})</button>
    <button class="tab" data-tab="purchases">Purchases (${purchases.length})</button>
    <button class="tab" data-tab="tractor">Tractor Khaata (${tractorKhaatas.length})</button>
    <button class="tab" data-tab="labour">Pather / Bharai / Mazdoor (${labourAccounts.length})</button>
    <button class="tab" data-tab="kharcha">Bhatta Kharcha (${expenses.length})</button>
    <button class="tab" data-tab="ops">Raseed, Jalai & Stock</button>
    <button class="tab" data-tab="cash">Cash & Payments (${payments.length})</button>
  </nav>

  <main class="wrap">
    <div class="notice">
      This file is a complete offline snapshot of your BrickField Hisab app <b>and</b> contains the full restore data. You can upload this exact <code>.html</code> file in <b>Settings → Restore Backup</b> anytime to restore your database.
    </div>

    <section class="panel active" id="panel-overview">
      <div class="kpis">
        <div class="kpi green"><div class="lbl">Cash in Hand</div><div class="val">${esc(inr(cb.closing))}</div></div>
        <div class="kpi green"><div class="lbl">Bank / Online</div><div class="val">${esc(inr(cb.closingOnline))}</div></div>
        <div class="kpi amber"><div class="lbl">Total Receivables (Dr)</div><div class="val">${esc(inr(summary?.totalReceivables))}</div></div>
        <div class="kpi red"><div class="lbl">Total Payables (Cr)</div><div class="val">${esc(inr(summary?.totalPayables))}</div></div>
        <div class="kpi"><div class="lbl">All-Time Sales & Income</div><div class="val">${esc(inr(pnl.totalRevenue))}</div></div>
        <div class="kpi"><div class="lbl">All-Time Purchases</div><div class="val">${esc(inr(pnl.purchases))}</div></div>
        <div class="kpi"><div class="lbl">Bhatta Kharcha</div><div class="val">${esc(inr(pnl.totalExpenses))}</div></div>
        <div class="kpi ${(pnl.netProfit || 0) >= 0 ? "green" : "red"}"><div class="lbl">Net Profit / Loss</div><div class="val">${esc(inr(pnl.netProfit))}</div></div>
      </div>
      <div class="card">
        <h2>Brick & Item Stock Summary</h2>
        ${renderTable(
          ["Item", "Category", "Unit", "Default Rate", "Closing Stock", "Stock Value"],
          stockSummary.map((s) => [
            s.name,
            s.category || "brick",
            s.unit || "pcs",
            inr(s.defaultRate),
            num(s.totalQty),
            inr(s.stockValue),
          ])
        )}
      </div>
    </section>

    <section class="panel" id="panel-khata">
      <div class="card">
        <h2>Khata — All Parties (${partyLedgers.length})</h2>
        ${renderTable(
          ["Party Name", "Role", "Phone", "Total Billed / Dr", "Total Credits / Cr", "Balance"],
          partyLedgers.map((p) => {
            const bal = money(p.balance);
            const badge =
              bal > 0
                ? `<span class="badge b-dr">${esc(inr(bal))} Dr</span>`
                : bal < 0
                ? `<span class="badge b-cr">${esc(inr(Math.abs(bal)))} Cr</span>`
                : `<span class="badge b-neutral">Settled</span>`;
            return [
              p.partyName,
              p.role || "customer",
              p.phone || "—",
              inr(p.totalDr),
              inr(p.totalCr),
              { html: badge },
            ];
          })
        )}
      </div>
    </section>

    <section class="panel" id="panel-sales">
      <div class="card">
        <h2>Sales Register (${sales.length})</h2>
        ${renderTable(
          ["Date", "Invoice", "Customer", "Supplier", "Item", "Qty", "Rate", "Tractor / Bhada", "Total", "Paid", "Due", "Mode"],
          sales.map((r) => {
            const d = r.data || {};
            const tot = money(d.totalAmount);
            const paid = money(d.paidAmount);
            return [
              r.date,
              r.serialNo || "—",
              d.partyName || "—",
              d.supplierName || "—",
              d.itemName || "—",
              num(d.quantity),
              inr(d.rate),
              d.tractorName ? `${d.tractorName} (${inr(d.deliveryCharge)})` : inr(d.deliveryCharge),
              inr(tot),
              inr(paid),
              inr(Math.max(0, tot - paid)),
              d.paymentMode || "cash",
            ];
          })
        )}
      </div>
    </section>

    <section class="panel" id="panel-purchases">
      <div class="card">
        <h2>Purchases Register (${purchases.length})</h2>
        ${renderTable(
          ["Date", "Bill No", "Supplier", "Item", "Qty", "Rate", "Total", "Paid", "Due", "Mode"],
          purchases.map((r) => {
            const d = r.data || {};
            const tot = money(d.totalAmount);
            const paid = money(d.paidAmount);
            return [
              r.date,
              r.serialNo || "—",
              d.partyName || "—",
              d.itemName || "—",
              num(d.quantity),
              inr(d.rate),
              inr(tot),
              inr(paid),
              inr(Math.max(0, tot - paid)),
              d.paymentMode || "cash",
            ];
          })
        )}
      </div>
    </section>

    <section class="panel" id="panel-tractor">
      <div class="card">
        <h2>Tractor Khaata (${tractorKhaatas.length})</h2>
        ${renderTable(
          ["Tractor", "Driver / Phone", "Trips", "Bhada Credited", "Paid", "Balance Due"],
          tractorKhaatas.map((t) => [
            t.tractorName,
            [t.driverName, t.phone].filter(Boolean).join(" / ") || "—",
            num(t.totalTrips),
            inr(t.totalCredited),
            inr(t.totalDebited),
            inr(t.payable),
          ])
        )}
      </div>
      <div class="card">
        <h2>Tractor Payments (${tractorPayments.length})</h2>
        ${renderTable(
          ["Date", "Voucher", "Tractor", "Amount", "Mode", "Notes"],
          tractorPayments.map((r) => [
            r.date,
            r.serialNo || "—",
            r.data?.tractorName || "—",
            inr(r.data?.amount),
            r.data?.paymentMode || "cash",
            r.data?.notes || "—",
          ])
        )}
      </div>
    </section>

    <section class="panel" id="panel-labour">
      <div class="card">
        <h2>Pather, Bharai, Nikashi & Mazdoor Accounts (${labourAccounts.length})</h2>
        ${renderTable(
          ["Name", "Work Type", "Total Earned", "Total Paid", "Balance Due"],
          labourAccounts.map((w) => [
            w.workerName || w.partyName || "—",
            w.workType || w.role || "labour",
            inr(w.totalEarned),
            inr(w.totalPaid),
            inr(w.netPayable),
          ])
        )}
      </div>
      <div class="card">
        <h2>Wage Payments (${wagePayments.length})</h2>
        ${renderTable(
          ["Date", "Worker / Labour", "Amount", "Mode", "Notes"],
          wagePayments.map((r) => [
            r.date,
            r.data?.workerName || r.data?.partyName || "—",
            inr(r.data?.amount),
            r.data?.paymentMode || "cash",
            r.data?.notes || "—",
          ])
        )}
      </div>
    </section>

    <section class="panel" id="panel-kharcha">
      <div class="card">
        <h2>Bhatta Kharcha (${expenses.length})</h2>
        ${renderTable(
          ["Date", "Category", "Description", "Party / Holder", "Mode", "Amount"],
          expenses.map((r) => [
            r.date,
            r.kind === "holder-tx" ? "Holder Spent" : r.data?.category || "General",
            r.data?.description || r.data?.notes || "—",
            r.data?.partyName || r.data?.personName || "—",
            r.data?.paymentMode || "cash",
            inr(r.data?.amount),
          ])
        )}
      </div>
    </section>

    <section class="panel" id="panel-ops">
      <div class="card">
        <h2>Raseed — Pathai, Bharai & Nikashi (${raseeds.length})</h2>
        ${renderTable(
          ["Date", "Serial", "Type", "Labour / Party", "Item", "Qty / Lines", "Rate", "Wage"],
          raseeds.map((r) => [
            r.date,
            r.serialNo || "—",
            r.data?.stage || r.data?.type || "pathai",
            r.data?.partyName || r.data?.workerName || "—",
            r.data?.itemName || "—",
            num(r.data?.quantity || r.data?.lines),
            inr(r.data?.rate),
            inr(r.data?.totalWage || r.data?.amount),
          ])
        )}
      </div>
      <div class="card">
        <h2>Jalai & Coal Firing (${jalais.length})</h2>
        ${renderTable(
          ["Date", "Serial", "Chamber / Line", "Fuel Item", "Fuel Qty", "Bricks Fired", "Notes"],
          jalais.map((r) => [
            r.date,
            r.serialNo || "—",
            r.data?.chamber || r.data?.lineNo || "—",
            r.data?.fuelItemName || "—",
            num(r.data?.fuelQty),
            num(r.data?.bricksFired || r.data?.quantity),
            r.data?.notes || "—",
          ])
        )}
      </div>
    </section>

    <section class="panel" id="panel-cash">
      <div class="card">
        <h2>Payments & Receipts Register (${payments.length})</h2>
        ${renderTable(
          ["Date", "Voucher", "Direction", "Party", "Amount", "Mode", "Notes"],
          payments.map((r) => [
            r.date,
            r.serialNo || "—",
            r.data?.direction === "in" ? "Received (In)" : "Paid (Out)",
            r.data?.partyName || "—",
            inr(r.data?.amount),
            r.data?.paymentMode || "cash",
            r.data?.notes || "—",
          ])
        )}
      </div>
    </section>
  </main>

  <script id="brickfield-backup-json" type="application/json">${safeJson}</script>
  <script>
    document.getElementById("tabBar").addEventListener("click", function (e) {
      var btn = e.target.closest(".tab");
      if (!btn) return;
      document.querySelectorAll(".tab").forEach(function (t) { t.classList.remove("active"); });
      document.querySelectorAll(".panel").forEach(function (p) { p.classList.remove("active"); });
      btn.classList.add("active");
      var panel = document.getElementById("panel-" + btn.getAttribute("data-tab"));
      if (panel) panel.classList.add("active");
    });
  </script>
</body>
</html>`;
}
