import test from "node:test";
import assert from "node:assert/strict";
import {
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

test("Cross-module sync: editing sale, purchase, raseed, jalai, holder-tx updates everywhere", () => {
  const baseRows = [
    { _id: "g1", kind: "godown", date: "2026-04-01", data: { name: "Main Yard" } },
    { _id: "g2", kind: "godown", date: "2026-04-01", data: { name: "Kiln" } },
    { _id: "i1", kind: "item", date: "2026-04-01", data: { name: "Awaal Bricks", unit: "per 1000", openingStock: 5000, defaultRate: 7000, defaultGodownId: "g1" } },
    { _id: "i2", kind: "item", date: "2026-04-01", data: { name: "Coal", unit: "Ton", openingStock: 10, defaultRate: 14000, defaultGodownId: "g2" } },
    { _id: "p1", kind: "party", date: "2026-04-01", data: { name: "Ramesh Tiles", partyType: "customer", openingBalance: 1000, openingType: "dr" } },
    { _id: "p2", kind: "party", date: "2026-04-01", data: { name: "Coal Co", partyType: "supplier", openingBalance: 0, openingType: "dr" } },
    { _id: "p3", kind: "party", date: "2026-04-01", data: { name: "Ramu Jamadar", partyType: "labour", openingBalance: 0, openingType: "dr" } },
    // Sale: 2000 Awaal @ 7000 = 14000 + 500 freight = 14500, paid 4500 cash
    { _id: "s1", kind: "sale", date: "2026-04-02", serialNo: "INV-0001", data: { partyId: "p1", itemId: "i1", godownId: "g1", quantity: 2000, rate: 7000, brickAmount: 14000, deliveryCharge: 500, total: 14500, paidAmount: 4500, paidMode: "cash" } },
    // Purchase: 5 Ton Coal @ 14000 = 70000, paid 20000 online
    { _id: "pu1", kind: "purchase", date: "2026-04-02", serialNo: "PUR-0001", data: { partyId: "p2", itemId: "i2", godownId: "g2", quantity: 5, rate: 14000, amount: 70000, freightCharge: 0, total: 70000, paidAmount: 20000, paidMode: "online" } },
    // Jalai: consumes 2 Ton Coal, produces 1000 Awaal into Main Yard
    { _id: "j1", kind: "jalai", date: "2026-04-03", serialNo: "JAL-0001", data: { batchName: "Gher 1", fuelItemId: "i2", fuelGodownId: "g2", fuelQty: 2, awaalQty: 1000, outputGodownId: "g1", cashExpense: 1000, expenseMode: "cash" } },
    // Raseed: Ramu Jamadar moulded 3000 bricks @ 800/1000 = 2400
    { _id: "rs1", kind: "raseed", date: "2026-04-03", serialNo: "RSD-0001", data: { partyId: "p3", workType: "pather", itemId: "i1", targetGodownId: "g1", quantity: 3000, rate: 800, totalAmount: 2400 } },
    // Holder: Give 5000 cash to Munshi, Munshi spends 1200 on Diesel
    { _id: "h1", kind: "holder-tx", date: "2026-04-03", data: { personName: "Munshi", type: "give", amount: 5000, mode: "cash" } },
    { _id: "h2", kind: "holder-tx", date: "2026-04-03", data: { personName: "Munshi", type: "spent", amount: 1200, mode: "cash", category: "Diesel" } },
  ];

  const l1 = partyLedger("p1", baseRows);
  assert.equal(l1.due, 11000); // 1000 opening + 14500 sale - 4500 paid

  const l2 = partyLedger("p2", baseRows);
  assert.equal(l2.payable, 50000); // 70000 purchase - 20000 paid

  const l3 = partyLedger("p3", baseRows);
  assert.equal(l3.payable, 2400); // Raseed earned

  const stock = computeStock(baseRows);
  const awaal = stock.items.find((i) => i.itemId === "i1");
  const coal = stock.items.find((i) => i.itemId === "i2");
  // Awaal: 5000 open - 2000 sale + 1000 jalai + 3000 raseed = 7000
  assert.equal(awaal.totalQty, 7000);
  // Coal: 10 open + 5 purchase - 2 jalai = 13
  assert.equal(coal.totalQty, 13);

  const holders = computeHolders(baseRows);
  assert.equal(holders.totalWithHolders, 3800); // 5000 - 1200

  const cb = cashbook(baseRows, 10000, "2026-04-03", 50000);
  // Cash on Apr 2: 10000 + 4500 = 14500 opening on Apr 3
  assert.equal(cb.opening, 14500);
  // Cash out on Apr 3: 1000 jalai + 5000 holder give = 6000 (spent 1200 does NOT double-deduct cash)
  assert.equal(cb.paid, 6000);
  assert.equal(cb.closing, 8500);
  // Online on Apr 3: 50000 - 20000 purchase = 30000
  assert.equal(cb.closingOnline, 30000);

  const rep = computeReports(baseRows, { openingCash: 10000, openingOnline: 50000 }, "2026-04-01", "2026-04-03");
  assert.equal(rep.pnl.totalExpenses, 1200); // Holder spent synced into P&L expenses!
  assert.equal(rep.pnl.totalWages, 2400); // Raseed synced into P&L wages!

  // Now simulate EDITING sale s1 quantity from 2000 to 3000 (total 21500) and holder spent h2 from 1200 to 2000
  const editedRows = baseRows.map((r) => {
    if (r._id === "s1") {
      return {
        ...r,
        data: { ...r.data, quantity: 3000, brickAmount: 21000, total: 21500 },
      };
    }
    if (r._id === "h2") {
      return { ...r, data: { ...r.data, amount: 2000 } };
    }
    return r;
  });

  const wsEdited = computeWorkspaceSummary(editedRows, { openingCash: 10000, openingOnline: 50000 }, "2026-04-03");
  assert.equal(wsEdited.totalReceivables, 18000); // Updated automatically!
  assert.equal(wsEdited.stock.items.find((i) => i.itemId === "i1").totalQty, 6000); // Stock dropped by extra 1000!
  assert.equal(wsEdited.holders.totalWithHolders, 3000); // Holder balance dropped by 800!
  assert.equal(wsEdited.last7Days.length, 7);
  assert.equal(wsEdited.last7Days[6].date, "2026-04-03");
  assert.equal(wsEdited.last7Days[5].date, "2026-04-02");
  assert.equal(wsEdited.last7Days[5].sales, 21500);
  assert.equal(wsEdited.last7Days[5].purchases, 70000);
  const repEdited = computeReports(editedRows, { openingCash: 10000, openingOnline: 50000 }, "2026-04-01", "2026-04-03");
  assert.equal(repEdited.pnl.totalExpenses, 2000); // P&L updated automatically!

  // Cross-year continuity through December 2027: 2026 balances carry cleanly into 2027
  const crossYearRows = [
    ...editedRows,
    { _id: "s2", kind: "sale", date: "2027-12-15", serialNo: "INV-0002", data: { partyId: "p1", itemId: "i1", godownId: "g1", quantity: 1000, rate: 7500, brickAmount: 7500, deliveryCharge: 0, total: 7500, paidAmount: 2500, paidMode: "online" } },
  ];
  const l2027 = partyLedger("p1", crossYearRows, "2027-12-31");
  assert.equal(l2027.due, 23000); // 18000 from 2026 + 5000 due from Dec 2027 sale
  const cb2027 = cashbook(crossYearRows, 10000, "2027-12-15", 50000);
  assert.equal(cb2027.closing, 8500);
  assert.equal(cb2027.closingOnline, 32500);
});

test("Tractor Khaata: Sale bhada credits tractor, payment debits balance & posts to Bhatta Kharcha", () => {
  const rows = [
    { _id: "tr1", kind: "tractor", date: "2026-12-01", data: { name: "UP-32-T-1111", driverName: "Suresh" } },
    { _id: "p1", kind: "party", date: "2026-12-01", data: { name: "Ramesh", partyType: "customer" } },
    {
      _id: "s1",
      kind: "sale",
      date: "2026-12-10",
      serialNo: "INV-0001",
      data: {
        partyId: "p1",
        tractorId: "tr1",
        brickType: "Awaal",
        quantity: 2000,
        rate: 7000,
        brickAmount: 14000,
        deliveryCharge: 1200,
        total: 15200,
        paidAmount: 0,
      },
    },
  ];

  // Before paying tractor: Sales = 15200, Tractor Cr = 1200, Bhatta Kharcha Expenses = 0
  let tk = computeTractorKhaatas(rows);
  assert.equal(tk.tractors[0].totalTrips, 1);
  assert.equal(tk.tractors[0].totalCredited, 1200);
  assert.equal(tk.tractors[0].payable, 1200);
  let rep = computeReports(rows, { openingCash: 10000 }, "2026-12-01", "2026-12-31");
  assert.equal(rep.pnl.totalRevenue, 15200);
  assert.equal(rep.pnl.totalExpenses, 0);

  // Pay 700 bhada to tractor -> Tractor Cr drops to 500, Cash drops 700, Bhatta Kharcha = 700
  const withPay = [
    ...rows,
    {
      _id: "tp1",
      kind: "tractor-payment",
      date: "2026-12-12",
      serialNo: "TRP-0001",
      data: { tractorId: "tr1", tractorName: "UP-32-T-1111", amount: 700, mode: "cash" },
    },
  ];
  tk = computeTractorKhaatas(withPay);
  assert.equal(tk.tractors[0].totalCredited, 1200);
  assert.equal(tk.tractors[0].totalDebited, 700);
  assert.equal(tk.tractors[0].payable, 500);
  assert.equal(tk.tractors[0].balanceType, "cr");

  rep = computeReports(withPay, { openingCash: 10000 }, "2026-12-01", "2026-12-31");
  assert.equal(rep.pnl.tractorBhadaPaid, 700);
  assert.equal(rep.pnl.totalExpenses, 0); // Tractor bhada payment reduces Cash/Bank & Tractor Khaata, NOT Kharcha
  assert.equal(rep.balanceSheet.assets.cashInHand, 9300);
  assert.equal(rep.balanceSheet.liabilities.unpaidTractorBhada, 500);

  // Edit sale deliveryCharge 1200 -> 1500 & payment 700 -> 900 -> updates everywhere
  const edited = withPay.map((r) =>
    r._id === "s1"
      ? { ...r, data: { ...r.data, deliveryCharge: 1500, total: 15500 } }
      : r._id === "tp1"
      ? { ...r, data: { ...r.data, amount: 900 } }
      : r
  );
  tk = computeTractorKhaatas(edited);
  assert.equal(tk.tractors[0].totalCredited, 1500);
  assert.equal(tk.tractors[0].totalDebited, 900);
  assert.equal(tk.tractors[0].payable, 600);
  rep = computeReports(edited, { openingCash: 10000 }, "2026-12-01", "2026-12-31");
  assert.equal(rep.pnl.tractorBhadaPaid, 900);
  assert.equal(rep.pnl.totalExpenses, 0);
  assert.equal(rep.balanceSheet.assets.cashInHand, 9100);
});

test("Pather, Bharai, Nikashi labour accounts & wage-payment timeline sync", () => {
  const rows = [
    { _id: "l1", kind: "party", date: "2026-12-01", data: { name: "Kallu Pather", partyType: "labour" } },
    { _id: "l2", kind: "party", date: "2026-12-01", data: { name: "Bhola Bharai", partyType: "labour" } },
    { _id: "rs1", kind: "raseed", date: "2026-12-10", serialNo: "RSD-0001", data: { partyId: "l1", workType: "pather", wageBasis: "per-1000", quantity: 5000, rate: 800, totalAmount: 4000 } },
    { _id: "rs2", kind: "raseed", date: "2026-12-11", serialNo: "RSD-0002", data: { partyId: "l2", workType: "bharai", wageBasis: "per-line", quantity: 10, rate: 350, totalAmount: 3500 } },
    { _id: "wp1", kind: "wage-payment", date: "2026-12-12", data: { workerName: "Kallu Pather", workType: "pather", amount: 1500, mode: "cash" } },
    { _id: "wp2", kind: "wage-payment", date: "2026-12-12", data: { workerName: "Bhola Bharai", workType: "bharai", amount: 1000, mode: "online" } },
  ];

  const wages = computeWages(rows);
  assert.equal(wages.byWorkType.pather.length, 1);
  assert.equal(wages.byWorkType.pather[0].totalQty, 5000);
  assert.equal(wages.byWorkType.pather[0].totalEarned, 4000);
  assert.equal(wages.byWorkType.pather[0].totalPaid, 1500);
  assert.equal(wages.byWorkType.pather[0].netPayable, 2500);
  assert.equal(wages.byWorkType.pather[0].timeline.length, 2);

  assert.equal(wages.byWorkType.bharai.length, 1);
  assert.equal(wages.byWorkType.bharai[0].totalQty, 10);
  assert.equal(wages.byWorkType.bharai[0].totalEarned, 3500);
  assert.equal(wages.byWorkType.bharai[0].totalPaid, 1000);
  assert.equal(wages.byWorkType.bharai[0].netPayable, 2500);

  const cb = cashbook(rows, 10000, "2026-12-12", 5000);
  assert.equal(cb.closing, 8500);
  assert.equal(cb.closingOnline, 4000);

  // Bidirectional sync: payout via Payments/Khata (kind='payment') updates Pather ledger,
  // and wage-payment updates Khata (partyLedger)!
  const withKhataPay = [
    ...rows,
    { _id: "pm1", kind: "payment", date: "2026-12-13", serialNo: "VCH-0001", data: { partyId: "l1", paymentType: "payout", amount: 500, mode: "cash", note: "From Khata" } },
  ];
  const wagesSync = computeWages(withKhataPay);
  assert.equal(wagesSync.byWorkType.pather[0].totalPaid, 2000); // 1500 wage-payment + 500 Khata payout
  assert.equal(wagesSync.byWorkType.pather[0].netPayable, 2000);
  assert.equal(wagesSync.byWorkType.pather[0].timeline.length, 3);

  const l1Khata = partyLedger("l1", withKhataPay);
  assert.equal(l1Khata.totalPayouts, 2000); // 1500 wage-payment + 500 Khata payout
  assert.equal(l1Khata.payable, 2000);
});

test("Visual App-View HTML backup renders all sections and embeds restorable JSON", () => {
  const rows = [
    { _id: "t1", kind: "tractor", date: "2026-12-01", data: { name: "Tractor-1", phone: "9999999999" } },
    { _id: "i1", kind: "item", date: "2026-12-01", data: { name: "Awval", category: "brick", unit: "pcs", defaultRate: 7 } },
    { _id: "p1", kind: "party", date: "2026-12-01", data: { name: "Ramesh", partyType: "customer" } },
    { _id: "s1", kind: "sale", date: "2026-12-10", serialNo: "INV-0001", data: { partyId: "p1", itemId: "i1", tractorId: "t1", quantity: 1000, rate: 7, deliveryCharge: 500, totalAmount: 7500, paidAmount: 7500, mode: "cash" } },
  ];
  const company = { _id: "c1", businessName: "Company1", activeFinancialYear: "2026-27" };
  const summary = computeWorkspaceSummary(rows, company, "2026-12-24");
  const reports = computeReports(rows, company, "2000-01-01", "2099-12-31");
  const html = buildVisualBackupHtml({
    company,
    summary,
    reports,
    records: rows,
    backupPayload: { version: 2, businesses: [company], users: [], records: rows, auditLog: [] },
    generatedAt: "2026-12-24T07:30:00.000Z",
  });
  assert.ok(html.includes("Company1"));
  assert.ok(html.includes("Tractor-1"));
  assert.ok(html.includes('id="brickfield-backup-json"'));
});
