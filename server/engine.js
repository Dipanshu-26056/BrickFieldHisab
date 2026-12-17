export const money = (n) =>
  Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

export const active = (rows) => rows.filter((r) => !r.voided);

const sortAsc = (a, b) =>
  String(a.date || "").localeCompare(String(b.date || "")) ||
  new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();

const byIdMap = (rows, kind) => {
  const m = new Map();
  for (const r of rows) {
    if (r.kind === kind && !r.voided) m.set(String(r._id), r);
  }
  return m;
};

export function resolveName(map, id, fallback = "") {
  if (!id) return fallback || "";
  const hit = map.get(String(id));
  return hit?.data?.name || fallback || "";
}

export function buildLookups(rows) {
  const live = active(rows);
  return {
    parties: byIdMap(live, "party"),
    items: byIdMap(live, "item"),
    godowns: byIdMap(live, "godown"),
    tractors: byIdMap(live, "tractor"),
    drivers: byIdMap(live, "driver"),
    workers: byIdMap(live, "worker"),
    holders: byIdMap(live, "holder"),
  };
}

/**
 * Enrich raw records with live foreign-key names so renaming a party, item,
 * godown, tractor, or driver updates every downstream view immediately.
 */
export function enrichRecords(rows, lookups = buildLookups(rows)) {
  return rows.map((r) => {
    const d = { ...(r.data || {}) };
    if (d.partyId) d.partyName = resolveName(lookups.parties, d.partyId, d.partyName);
    if (d.supplierId) d.supplierName = resolveName(lookups.parties, d.supplierId, d.supplierName);
    if (d.itemId) d.itemName = resolveName(lookups.items, d.itemId, d.itemName);
    if (d.fuelItemId) d.fuelItemName = resolveName(lookups.items, d.fuelItemId, d.fuelItemName);
    if (d.godownId) d.godownName = resolveName(lookups.godowns, d.godownId, d.godownName);
    if (d.sourceGodownId) {
      d.sourceGodownName = resolveName(lookups.godowns, d.sourceGodownId, d.sourceGodownName);
    }
    if (d.targetGodownId) {
      d.targetGodownName = resolveName(lookups.godowns, d.targetGodownId, d.targetGodownName);
    }
    if (d.fromGodownId) {
      d.fromGodownName = resolveName(lookups.godowns, d.fromGodownId, d.fromGodownName);
    }
    if (d.toGodownId) {
      d.toGodownName = resolveName(lookups.godowns, d.toGodownId, d.toGodownName);
    }
    if (d.tractorId) d.tractorName = resolveName(lookups.tractors, d.tractorId, d.tractorName);
    if (d.driverId) d.driverName = resolveName(lookups.drivers, d.driverId, d.driverName);
    if (d.workerId) d.workerName = resolveName(lookups.workers, d.workerId, d.workerName);
    if (d.holderId) d.personName = resolveName(lookups.holders, d.holderId, d.personName);
    return { ...r, data: d };
  });
}

/**
 * Unified Party Ledger Engine (Customers, Dealers, Suppliers, Labour, Contractors)
 * - Positive balance = Dr (Receivable from party)
 * - Negative balance = Cr (Payable to party)
 * - Editing or voiding any Sale, Purchase, Raseed, Geda, Expense, or Payment
 *   automatically recalculates all balances, FIFO bill statuses, and timelines.
 */
export function partyLedger(partyId, rows, asOf = "9999-12-31") {
  const lookups = buildLookups(rows);
  const pid = String(partyId);
  const relevant = enrichRecords(active(rows), lookups)
    .filter((r) => r.date <= asOf)
    .sort(sortAsc);

  const party = lookups.parties.get(pid) || relevant.find((r) => r.kind === "party" && String(r._id) === pid);

  const receivableCharges = [];
  const payableBills = [];
  const timeline = [];

  const openingAmt = money(
    party?.data?.openingBalance ?? party?.data?.openingDue ?? 0
  );
  const openingType =
    party?.data?.openingType ||
    (Number(party?.data?.openingDue || 0) > 0 ? "dr" : "dr");

  if (openingAmt > 0) {
    const oDate = party?.data?.openingDate || "2026-04-01";
    if (openingType === "cr") {
      payableBills.push({
        recordId: pid,
        recordKind: "party",
        serialNo: "OPEN",
        label: "Opening Payable",
        date: oDate,
        amount: openingAmt,
        paid: 0,
        source: "opening",
        createdAt: party?.createdAt || 0,
      });
      timeline.push({
        recordId: pid,
        recordKind: "party",
        serialNo: "OPEN",
        date: oDate,
        particulars: "Opening Balance (Payable)",
        dr: 0,
        cr: openingAmt,
        mode: "",
      });
    } else {
      receivableCharges.push({
        recordId: pid,
        recordKind: "party",
        serialNo: "OPEN",
        label: "Opening Due",
        date: oDate,
        amount: openingAmt,
        paid: 0,
        source: "opening",
        createdAt: party?.createdAt || 0,
      });
      timeline.push({
        recordId: pid,
        recordKind: "party",
        serialNo: "OPEN",
        date: oDate,
        particulars: "Opening Balance (Due)",
        dr: openingAmt,
        cr: 0,
        mode: "",
      });
    }
  }

  let totalSales = 0;
  let totalPurchases = 0;
  let totalRaseedEarned = 0;
  let totalReceipts = 0;
  let totalPayouts = 0;
  let advanceCredit = 0;
  let advanceAdjusted = 0;

  const sales = relevant.filter((r) => r.kind === "sale" && String(r.data.partyId) === pid);
  for (const s of sales) {
    const d = s.data;
    const itemAmt = money(d.brickAmount || d.itemAmount || 0);
    const delAmt = money(d.deliveryCharge || 0);
    const total = money(d.total ?? itemAmt + delAmt);
    const paidNow = Math.min(total, Math.max(0, money(d.paidAmount || 0)));
    const itemPaid = Math.min(itemAmt, paidNow);
    const delPaid = money(Math.max(0, paidNow - itemPaid));

    totalSales = money(totalSales + total);

    const itemTitle = d.itemName || d.brickType || "Bricks";
    receivableCharges.push({
      recordId: String(s._id),
      recordKind: "sale",
      serialNo: s.serialNo || d.billNo || "",
      label: `${itemTitle} ${Number(d.quantity || 0).toLocaleString("en-IN")} × ₹${d.rate || 0}`,
      date: s.date,
      amount: itemAmt,
      paid: itemPaid,
      source: String(s._id),
      createdAt: s.createdAt || 0,
    });

    if (delAmt > 0) {
      receivableCharges.push({
        recordId: String(s._id),
        recordKind: "sale",
        serialNo: s.serialNo || d.billNo || "",
        label: `Tractor/Geda${d.tractorName ? " – " + d.tractorName : ""}`,
        date: s.date,
        amount: delAmt,
        paid: Math.min(delAmt, delPaid),
        source: String(s._id),
        createdAt: s.createdAt || 0,
      });
    }

    timeline.push({
      recordId: String(s._id),
      recordKind: "sale",
      serialNo: s.serialNo || d.billNo || "",
      date: s.date,
      particulars: `Sale: ${itemTitle} (${d.quantity || 0})${delAmt > 0 ? ` + Freight ₹${delAmt}` : ""}`,
      dr: total,
      cr: 0,
      mode: "",
      proof: d.proof || "",
    });

    if (paidNow > 0) {
      totalReceipts = money(totalReceipts + paidNow);
      timeline.push({
        recordId: String(s._id),
        recordKind: "sale",
        serialNo: s.serialNo || d.billNo || "",
        date: s.date,
        particulars: `Paid on Sale (${d.paidMode || "cash"})`,
        dr: 0,
        cr: paidNow,
        mode: d.paidMode || "cash",
        proof: d.proof || "",
      });
    }
  }

  const purchases = relevant.filter(
    (r) => r.kind === "purchase" && String(r.data.partyId) === pid
  );
  for (const p of purchases) {
    const d = p.data;
    const total = money(d.total || Number(d.amount || 0) + Number(d.freightCharge || 0));
    const paidNow = Math.min(total, Math.max(0, money(d.paidAmount || 0)));
    totalPurchases = money(totalPurchases + total);

    payableBills.push({
      recordId: String(p._id),
      recordKind: "purchase",
      serialNo: p.serialNo || d.billNo || "",
      label: `Purchase: ${d.itemName || d.item || "Material"} (${d.quantity || 0})`,
      date: p.date,
      amount: total,
      paid: paidNow,
      source: String(p._id),
      createdAt: p.createdAt || 0,
    });

    timeline.push({
      recordId: String(p._id),
      recordKind: "purchase",
      serialNo: p.serialNo || d.billNo || "",
      date: p.date,
      particulars: `Purchase: ${d.itemName || d.item || "Material"} (${d.quantity || 0} @ ₹${d.rate || 0})`,
      dr: 0,
      cr: total,
      mode: "",
      proof: d.proof || "",
    });

    if (paidNow > 0) {
      totalPayouts = money(totalPayouts + paidNow);
      timeline.push({
        recordId: String(p._id),
        recordKind: "purchase",
        serialNo: p.serialNo || d.billNo || "",
        date: p.date,
        particulars: `Paid on Purchase (${d.paidMode || "cash"})`,
        dr: paidNow,
        cr: 0,
        mode: d.paidMode || "cash",
        proof: d.proof || "",
      });
    }
  }

  const raseeds = relevant.filter(
    (r) => r.kind === "raseed" && String(r.data.partyId) === pid
  );
  for (const rs of raseeds) {
    const d = rs.data;
    const amt = money(d.totalAmount || d.amount || 0);
    if (amt <= 0) continue;
    totalRaseedEarned = money(totalRaseedEarned + amt);

    payableBills.push({
      recordId: String(rs._id),
      recordKind: "raseed",
      serialNo: rs.serialNo || d.raseedNo || "",
      label: `Raseed (${d.workType || "pather"}): ${d.itemName || ""} ${d.quantity || 0}`,
      date: rs.date,
      amount: amt,
      paid: 0,
      source: String(rs._id),
      createdAt: rs.createdAt || 0,
    });

    timeline.push({
      recordId: String(rs._id),
      recordKind: "raseed",
      serialNo: rs.serialNo || d.raseedNo || "",
      date: rs.date,
      particulars: `Raseed ${d.workType || "pather"}: ${d.quantity || 0} @ ₹${d.rate || 0}`,
      dr: 0,
      cr: amt,
      mode: "",
      proof: d.proof || "",
    });
  }

  const deliveries = relevant.filter(
    (r) =>
      ["delivery", "geda"].includes(r.kind) &&
      String(r.data.partyId) === pid &&
      Number(r.data.charge || 0) > 0 &&
      !r.data.linkedSaleId
  );
  for (const g of deliveries) {
    const d = g.data;
    const charge = money(d.charge || 0);
    const paidNow = Math.min(charge, Math.max(0, money(d.paidAmount || 0)));
    const isPayable = d.direction === "payable";

    if (isPayable) {
      payableBills.push({
        recordId: String(g._id),
        recordKind: g.kind,
        serialNo: g.serialNo || "",
        label: `Geda/Trip${d.tractorName ? " – " + d.tractorName : ""} (${d.location || ""})`,
        date: g.date,
        amount: charge,
        paid: paidNow,
        source: String(g._id),
        createdAt: g.createdAt || 0,
      });
      timeline.push({
        recordId: String(g._id),
        recordKind: g.kind,
        serialNo: g.serialNo || "",
        date: g.date,
        particulars: `Geda Contractor Trip: ${d.tripType || "haulage"} ${d.location || ""}`,
        dr: 0,
        cr: charge,
        mode: "",
        proof: d.proof || "",
      });
      if (paidNow > 0) {
        totalPayouts = money(totalPayouts + paidNow);
        timeline.push({
          recordId: String(g._id),
          recordKind: g.kind,
          serialNo: g.serialNo || "",
          date: g.date,
          particulars: `Paid on Geda (${d.paidMode || d.mode || "cash"})`,
          dr: paidNow,
          cr: 0,
          mode: d.paidMode || d.mode || "cash",
        });
      }
    } else {
      receivableCharges.push({
        recordId: String(g._id),
        recordKind: g.kind,
        serialNo: g.serialNo || "",
        label: `Tractor/Geda${d.tractorName ? " – " + d.tractorName : ""} (${d.location || ""})`,
        date: g.date,
        amount: charge,
        paid: paidNow,
        source: String(g._id),
        createdAt: g.createdAt || 0,
      });
      timeline.push({
        recordId: String(g._id),
        recordKind: g.kind,
        serialNo: g.serialNo || "",
        date: g.date,
        particulars: `Tractor Delivery: ${d.location || ""} (${d.quantity || 0})`,
        dr: charge,
        cr: 0,
        mode: "",
        proof: d.proof || "",
      });
      if (paidNow > 0) {
        totalReceipts = money(totalReceipts + paidNow);
        timeline.push({
          recordId: String(g._id),
          recordKind: g.kind,
          serialNo: g.serialNo || "",
          date: g.date,
          particulars: `Paid on Delivery (${d.paidMode || d.mode || "cash"})`,
          dr: 0,
          cr: paidNow,
          mode: d.paidMode || d.mode || "cash",
        });
      }
    }
  }

  const linkedExpenses = relevant.filter(
    (r) => r.kind === "expense" && String(r.data.partyId) === pid && r.data.status === "unpaid"
  );
  for (const ex of linkedExpenses) {
    const amt = money(ex.data.amount || 0);
    payableBills.push({
      recordId: String(ex._id),
      recordKind: "expense",
      serialNo: ex.serialNo || "",
      label: `Unpaid Expense: ${ex.data.category || "Expense"}`,
      date: ex.date,
      amount: amt,
      paid: 0,
      source: String(ex._id),
      createdAt: ex.createdAt || 0,
    });
    timeline.push({
      recordId: String(ex._id),
      recordKind: "expense",
      serialNo: ex.serialNo || "",
      date: ex.date,
      particulars: `Credit Expense: ${ex.data.category || ""} ${ex.data.note || ""}`.trim(),
      dr: 0,
      cr: amt,
      mode: "",
      proof: ex.data.proof || "",
    });
  }

  const payments = relevant.filter(
    (r) => r.kind === "payment" && String(r.data.partyId) === pid
  );
  let poolReceipts = 0;
  let poolPayouts = 0;

  for (const pm of payments) {
    const d = pm.data;
    const amt = money(d.amount || 0);
    const pType = d.paymentType || "payment";

    if (pType === "payment") {
      poolReceipts = money(poolReceipts + amt);
      totalReceipts = money(totalReceipts + amt);
      timeline.push({
        recordId: String(pm._id),
        recordKind: "payment",
        serialNo: pm.serialNo || "",
        date: pm.date,
        particulars: `Receipt (${d.mode || "cash"})${d.paidBy ? " · " + d.paidBy : ""}`,
        dr: 0,
        cr: amt,
        mode: d.mode || "cash",
        proof: d.proof || "",
      });
    } else if (pType === "payout" || pType === "wage-payout") {
      poolPayouts = money(poolPayouts + amt);
      totalPayouts = money(totalPayouts + amt);
      timeline.push({
        recordId: String(pm._id),
        recordKind: "payment",
        serialNo: pm.serialNo || "",
        date: pm.date,
        particulars: `Payment Paid (${d.mode || "cash"})${d.note ? " · " + d.note : ""}`,
        dr: amt,
        cr: 0,
        mode: d.mode || "cash",
        proof: d.proof || "",
      });
    } else if (pType === "advance") {
      advanceCredit = money(advanceCredit + amt);
      totalReceipts = money(totalReceipts + amt);
      timeline.push({
        recordId: String(pm._id),
        recordKind: "payment",
        serialNo: pm.serialNo || "",
        date: pm.date,
        particulars: `Advance Received (${d.mode || "cash"})`,
        dr: 0,
        cr: amt,
        mode: d.mode || "cash",
        proof: d.proof || "",
      });
    } else if (pType === "advance-adjustment") {
      advanceAdjusted = money(advanceAdjusted + amt);
      poolReceipts = money(poolReceipts + amt);
      timeline.push({
        recordId: String(pm._id),
        recordKind: "payment",
        serialNo: pm.serialNo || "",
        date: pm.date,
        particulars: `Advance Adjusted${d.note ? " · " + d.note : ""}`,
        dr: 0,
        cr: 0,
        note: `Adjusted ₹${amt} from advance`,
        mode: "adjustment",
        proof: d.proof || "",
      });
    }
  }

  const partyNameLower = String(party?.data?.name || "").trim().toLowerCase();
  const wagePayouts = relevant.filter(
    (r) =>
      r.kind === "wage-payment" &&
      (String(r.data.partyId || "") === pid ||
        (partyNameLower &&
          String(r.data.workerName || "").trim().toLowerCase() === partyNameLower))
  );
  for (const wp of wagePayouts) {
    const amt = money(wp.data.amount || 0);
    if (amt <= 0) continue;
    poolPayouts = money(poolPayouts + amt);
    totalPayouts = money(totalPayouts + amt);
    timeline.push({
      recordId: String(wp._id),
      recordKind: "wage-payment",
      serialNo: wp.serialNo || "",
      date: wp.date,
      particulars: `Labour Payment (${wp.data.mode || "cash"})${wp.data.workType ? " · " + wp.data.workType : ""}${wp.data.note ? " · " + wp.data.note : ""}`,
      dr: amt,
      cr: 0,
      mode: wp.data.mode || "cash",
      proof: wp.data.proof || "",
    });
  }

  // FIFO allocate receipts to receivable charges
  receivableCharges.sort(
    (a, b) => a.date.localeCompare(b.date) || new Date(a.createdAt || 0) - new Date(b.createdAt || 0)
  );
  let remReceipts = poolReceipts;
  for (const c of receivableCharges) {
    const out = Math.max(0, money(c.amount - c.paid));
    const app = Math.min(remReceipts, out);
    c.paid = money(c.paid + app);
    remReceipts = money(remReceipts - app);
  }

  // FIFO allocate payouts to payable bills
  payableBills.sort(
    (a, b) => a.date.localeCompare(b.date) || new Date(a.createdAt || 0) - new Date(b.createdAt || 0)
  );
  let remPayouts = poolPayouts;
  for (const b of payableBills) {
    const out = Math.max(0, money(b.amount - b.paid));
    const app = Math.min(remPayouts, out);
    b.paid = money(b.paid + app);
    remPayouts = money(remPayouts - app);
  }

  const grossDue = money(
    receivableCharges.reduce((s, c) => s + Math.max(0, c.amount - c.paid), 0)
  );
  const grossPayable = money(
    payableBills.reduce((s, b) => s + Math.max(0, b.amount - b.paid), 0)
  );
  const advance = money(Math.max(0, advanceCredit - advanceAdjusted));

  // Compute running chronological Dr/Cr balance for timeline
  timeline.sort((a, b) => a.date.localeCompare(b.date));
  let running = 0;
  const timelineWithBalance = timeline.map((row) => {
    running = money(running + Number(row.dr || 0) - Number(row.cr || 0));
    return {
      ...row,
      runningBalance: running,
      runningType: running > 0 ? "dr" : running < 0 ? "cr" : "settled",
    };
  });

  // Net signed balance: positive = Dr (customer owes us), negative = Cr (we owe supplier/labour or customer credit)
  const netBalance = money(
    grossDue - remReceipts - grossPayable + remPayouts - advance
  );

  return {
    partyId: pid,
    partyName: party?.data?.name || "",
    partyType: party?.data?.partyType || "customer",
    phone: party?.data?.phone || "",
    charges: receivableCharges,
    payables: payableBills,
    timeline: timelineWithBalance,
    due: money(Math.max(0, netBalance)),
    payable: money(Math.max(0, -netBalance)),
    balance: netBalance,
    absBalance: money(Math.abs(netBalance)),
    balanceType: netBalance > 0 ? "dr" : netBalance < 0 ? "cr" : "settled",
    advance,
    unappliedPayment: remReceipts,
    unappliedPayout: remPayouts,
    totalSales,
    totalPurchases,
    totalRaseedEarned,
    totalPayments: totalReceipts,
    totalPayouts,
  };
}

/**
 * Extract all cash/bank flows from active records.
 * Note: holder-tx 'spent' does NOT deduct office cash again (office cash already exited on 'give').
 */
export function extractCashFlows(rows) {
  const lookups = buildLookups(rows);
  const live = enrichRecords(active(rows), lookups).sort(sortAsc);
  const flows = [];

  for (const r of live) {
    const d = r.data;
    const base = {
      recordId: String(r._id),
      recordKind: r.kind,
      serialNo: r.serialNo || "",
      proof: d.proof || "",
    };

    if (r.kind === "sale" && Number(d.paidAmount || 0) > 0) {
      flows.push({
        ...base,
        date: r.date,
        label: `Sale Receipt – ${d.partyName || "Customer"}`,
        category: "Sale",
        in: money(d.paidAmount),
        out: 0,
        mode: d.paidMode || "cash",
        person: d.partyName || "",
      });
    }

    if (r.kind === "purchase" && Number(d.paidAmount || 0) > 0) {
      flows.push({
        ...base,
        date: r.date,
        label: `Purchase Payment – ${d.partyName || "Supplier"}`,
        category: "Purchase",
        in: 0,
        out: money(d.paidAmount),
        mode: d.paidMode || "cash",
        person: d.partyName || "",
      });
    }

    if (r.kind === "payment" && d.paymentType !== "advance-adjustment") {
      const isOut = ["payout", "wage-payout"].includes(d.paymentType);
      flows.push({
        ...base,
        date: r.date,
        label: isOut
          ? `Payment Out – ${d.partyName || d.paidBy || ""}`
          : d.paymentType === "advance"
          ? `Advance Received – ${d.partyName || ""}`
          : `Receipt – ${d.partyName || ""}`,
        category: isOut ? "Payout" : "Receipt",
        in: isOut ? 0 : money(d.amount),
        out: isOut ? money(d.amount) : 0,
        mode: d.mode || "cash",
        person: d.paidBy || d.partyName || "",
      });
    }

    if (["delivery", "geda"].includes(r.kind) && Number(d.paidAmount || 0) > 0 && !d.linkedSaleId) {
      const isPayable = d.direction === "payable";
      flows.push({
        ...base,
        date: r.date,
        label: isPayable
          ? `Geda Payment – ${d.partyName || d.tractorName || ""}`
          : `Delivery Receipt – ${d.partyName || ""}`,
        category: "Geda / Delivery",
        in: isPayable ? 0 : money(d.paidAmount),
        out: isPayable ? money(d.paidAmount) : 0,
        mode: d.paidMode || d.mode || "cash",
        person: d.partyName || d.driverName || "",
      });
    }

    if (r.kind === "expense" && d.status === "paid") {
      flows.push({
        ...base,
        date: d.paidDate || r.date,
        label: `Expense – ${d.category || "Misc"}${d.paidTo ? " (" + d.paidTo + ")" : ""}`,
        category: d.category || "Expense",
        in: 0,
        out: money(d.amount),
        mode: d.mode || "cash",
        person: d.paidTo || d.partyName || "",
      });
    }

    if (r.kind === "wage-payment") {
      flows.push({
        ...base,
        date: r.date,
        label: `Wage Paid – ${d.workerName || ""}`,
        category: "Wages",
        in: 0,
        out: money(d.amount),
        mode: d.mode || "cash",
        person: d.workerName || "",
      });
    }

    if (r.kind === "holder-tx" && d.type === "give") {
      flows.push({
        ...base,
        date: r.date,
        label: `Given to Holder – ${d.personName || ""}`,
        category: "Holder Give",
        in: 0,
        out: money(d.amount),
        mode: d.mode || "cash",
        person: d.personName || "",
      });
    }

    if (r.kind === "holder-tx" && d.type === "return") {
      flows.push({
        ...base,
        date: r.date,
        label: `Returned by Holder – ${d.personName || ""}`,
        category: "Holder Return",
        in: money(d.amount),
        out: 0,
        mode: d.mode || "cash",
        person: d.personName || "",
      });
    }

    if (r.kind === "jalai" && Number(d.cashExpense || 0) > 0) {
      flows.push({
        ...base,
        date: r.date,
        label: `Jalai Expense – ${d.batchName || d.roundNo || "Kiln"}`,
        category: "Jalai",
        in: 0,
        out: money(d.cashExpense),
        mode: d.expenseMode || "cash",
        person: d.partyName || "",
      });
    }

    if (r.kind === "tractor-payment") {
      flows.push({
        ...base,
        date: r.date,
        label: `Tractor Bhada Paid – ${d.tractorName || ""}`,
        category: "Tractor Bhada",
        in: 0,
        out: money(d.amount),
        mode: d.mode || "cash",
        person: d.paidTo || d.tractorName || "",
      });
    }

    if (r.kind === "cash-transfer") {
      const amt = money(d.amount || 0);
      if (d.direction === "cash-to-online") {
        flows.push({
          ...base,
          date: r.date,
          label: "Bank Deposit (Cash → Online)",
          category: "Contra",
          in: 0,
          out: amt,
          mode: "cash",
          person: "Self",
        });
        flows.push({
          ...base,
          date: r.date,
          label: "Bank Deposit (Cash → Online)",
          category: "Contra",
          in: amt,
          out: 0,
          mode: "online",
          person: "Self",
        });
      } else {
        flows.push({
          ...base,
          date: r.date,
          label: "Cash Withdrawal (Online → Cash)",
          category: "Contra",
          in: 0,
          out: amt,
          mode: "online",
          person: "Self",
        });
        flows.push({
          ...base,
          date: r.date,
          label: "Cash Withdrawal (Online → Cash)",
          category: "Contra",
          in: amt,
          out: 0,
          mode: "cash",
          person: "Self",
        });
      }
    }
  }

  return flows;
}

export function cashbook(rows, openingCash = 0, date, openingOnline = 0) {
  const flows = extractCashFlows(rows);
  const beforeCash = flows.filter((f) => f.date < date && f.mode === "cash");
  const beforeOnline = flows.filter((f) => f.date < date && f.mode !== "cash");
  const day = flows.filter((f) => f.date === date);

  const openCash = money(
    Number(openingCash || 0) + beforeCash.reduce((s, f) => s + f.in - f.out, 0)
  );
  const openOnline = money(
    Number(openingOnline || 0) + beforeOnline.reduce((s, f) => s + f.in - f.out, 0)
  );

  const recCash = money(day.filter((f) => f.mode === "cash").reduce((s, f) => s + f.in, 0));
  const paidCash = money(day.filter((f) => f.mode === "cash").reduce((s, f) => s + f.out, 0));

  const recOnline = money(day.filter((f) => f.mode !== "cash").reduce((s, f) => s + f.in, 0));
  const paidOnline = money(day.filter((f) => f.mode !== "cash").reduce((s, f) => s + f.out, 0));

  return {
    date,
    opening: openCash,
    received: recCash,
    paid: paidCash,
    closing: money(openCash + recCash - paidCash),
    openingOnline: openOnline,
    receivedOnline: recOnline,
    paidOnline: paidOnline,
    closingOnline: money(openOnline + recOnline - paidOnline),
    totalClosing: money(openCash + recCash - paidCash + openOnline + recOnline - paidOnline),
    entries: day,
  };
}

/**
 * Real-time Multi-Godown Stock Engine
 */
export function computeStock(rows, asOf = "9999-12-31") {
  const lookups = buildLookups(rows);
  const live = enrichRecords(active(rows), lookups).filter((r) => r.date <= asOf);

  const items = live.filter((r) => r.kind === "item");
  const godowns = live.filter((r) => r.kind === "godown");

  // map key `${itemId}::${godownId}` -> qty
  const matrix = new Map();
  const movements = [];

  const addQty = (itemId, godownId, qty, meta) => {
    if (!itemId || !Number.isFinite(Number(qty)) || Number(qty) === 0) return;
    const gid = String(godownId || "unassigned");
    const iid = String(itemId);
    const key = `${iid}::${gid}`;
    matrix.set(key, money((matrix.get(key) || 0) + Number(qty)));
    if (meta) movements.push({ ...meta, itemId: iid, godownId: gid, qty: money(qty) });
  };

  for (const it of items) {
    const openQty = Number(it.data.openingStock || 0);
    if (openQty !== 0) {
      addQty(it._id, it.data.defaultGodownId || godowns[0]?._id || "unassigned", openQty, {
        date: it.date,
        source: "Opening Stock",
        recordId: String(it._id),
        recordKind: "item",
      });
    }
  }

  for (const r of live) {
    const d = r.data;
    if (r.kind === "purchase" && d.itemId) {
      addQty(d.itemId, d.godownId || godowns[0]?._id, Number(d.quantity || 0), {
        date: r.date,
        source: `Purchase ${r.serialNo || ""}`,
        recordId: String(r._id),
        recordKind: "purchase",
      });
    }

    if (r.kind === "sale") {
      let itemId = d.itemId;
      if (!itemId && d.brickType) {
        const match = items.find(
          (i) => i.data.name.toLowerCase().includes(String(d.brickType).toLowerCase())
        );
        if (match) itemId = String(match._id);
      }
      if (itemId) {
        addQty(itemId, d.godownId || godowns[0]?._id, -Number(d.quantity || 0), {
          date: r.date,
          source: `Sale ${r.serialNo || ""}`,
          recordId: String(r._id),
          recordKind: "sale",
        });
      }
    }

    if (r.kind === "raseed" && d.itemId) {
      const qty =
        d.stockQuantity != null && d.stockQuantity !== ""
          ? Number(d.stockQuantity)
          : ["per-line", "manual"].includes(d.wageBasis)
          ? 0
          : Number(d.quantity || 0);
      if (qty > 0 && (d.workType === "bharai" || d.workType === "nikashi")) {
        if (d.sourceGodownId) {
          addQty(d.itemId, d.sourceGodownId, -qty, {
            date: r.date,
            source: `Raseed ${d.workType} (Out)`,
            recordId: String(r._id),
            recordKind: "raseed",
          });
        }
        addQty(d.itemId, d.targetGodownId || d.godownId || godowns[0]?._id, qty, {
          date: r.date,
          source: `Raseed ${d.workType} (In)`,
          recordId: String(r._id),
          recordKind: "raseed",
        });
      } else if (qty > 0) {
        addQty(d.itemId, d.targetGodownId || d.godownId || godowns[0]?._id, qty, {
          date: r.date,
          source: `Raseed ${d.workType || "pather"}`,
          recordId: String(r._id),
          recordKind: "raseed",
        });
      }
    }

    if (r.kind === "jalai") {
      if (d.fuelItemId && Number(d.fuelQty || 0) > 0) {
        addQty(d.fuelItemId, d.fuelGodownId || godowns[0]?._id, -Number(d.fuelQty), {
          date: r.date,
          source: `Jalai Fuel (${d.batchName || r.serialNo || ""})`,
          recordId: String(r._id),
          recordKind: "jalai",
        });
      }
      if (d.kachaItemId && Number(d.kachaQty || 0) > 0) {
        addQty(d.kachaItemId, d.kilnGodownId || godowns[0]?._id, -Number(d.kachaQty), {
          date: r.date,
          source: `Jalai Kacha Fired`,
          recordId: String(r._id),
          recordKind: "jalai",
        });
      }
      const outMap = [
        ["Awaal", Number(d.awaalQty || 0)],
        ["Doem", Number(d.doemQty || 0)],
        ["Teem", Number(d.teemQty || 0)],
      ];
      for (const [bName, qty] of outMap) {
        if (qty > 0) {
          const item = items.find((i) =>
            i.data.name.toLowerCase().includes(bName.toLowerCase())
          );
          if (item) {
            addQty(item._id, d.outputGodownId || godowns[0]?._id, qty, {
              date: r.date,
              source: `Jalai Output (${d.batchName || r.serialNo || ""})`,
              recordId: String(r._id),
              recordKind: "jalai",
            });
          }
        }
      }
    }

    if (r.kind === "stock-tx" && d.itemId) {
      const qty = Number(d.quantity || 0);
      if (d.txType === "transfer") {
        addQty(d.itemId, d.fromGodownId, -Math.abs(qty), {
          date: r.date,
          source: `Transfer Out`,
          recordId: String(r._id),
          recordKind: "stock-tx",
        });
        addQty(d.itemId, d.toGodownId, Math.abs(qty), {
          date: r.date,
          source: `Transfer In`,
          recordId: String(r._id),
          recordKind: "stock-tx",
        });
      } else {
        const delta = d.txType === "reduce" ? -Math.abs(qty) : Math.abs(qty);
        addQty(d.itemId, d.godownId || godowns[0]?._id, delta, {
          date: r.date,
          source: `Stock Adjustment (${d.txType || "add"})`,
          recordId: String(r._id),
          recordKind: "stock-tx",
        });
      }
    }
  }

  const itemSummary = items.map((it) => {
    const iid = String(it._id);
    const byGodown = {};
    let totalQty = 0;
    for (const [k, q] of matrix.entries()) {
      const [itemKey, gKey] = k.split("::");
      if (itemKey === iid) {
        byGodown[gKey] = q;
        totalQty = money(totalQty + q);
      }
    }
    const rate = Number(it.data.defaultRate || 0);
    const isPerThousand = String(it.data.unit || "").includes("1000");
    const stockValue = money(isPerThousand ? (totalQty / 1000) * rate : totalQty * rate);
    return {
      itemId: iid,
      name: it.data.name,
      category: it.data.category || "brick",
      unit: it.data.unit || "per 1000",
      defaultRate: rate,
      lowStockAlert: Number(it.data.lowStockAlert || 0),
      totalQty,
      stockValue,
      byGodown,
    };
  });

  return {
    items: itemSummary,
    godowns: godowns.map((g) => ({
      godownId: String(g._id),
      name: g.data.name,
      location: g.data.location || "",
    })),
    totalStockValue: money(itemSummary.reduce((s, x) => s + x.stockValue, 0)),
    movements: movements.sort((a, b) => b.date.localeCompare(a.date)),
  };
}

/**
 * Unified Worker, Attendance, Raseed & Wage Settlement Engine
 */
export function computeWages(rows) {
  const lookups = buildLookups(rows);
  const live = enrichRecords(active(rows), lookups).sort(sortAsc);
  const workers = live.filter((r) => r.kind === "worker");

  const workerMap = new Map();
  const ensureWorker = (name, workerId = "") => {
    const key = String(name || "").trim().toLowerCase();
    if (!key) return null;
    if (!workerMap.has(key)) {
      const wDoc = workers.find(
        (w) =>
          (workerId && String(w._id) === String(workerId)) ||
          w.data.name.trim().toLowerCase() === key
      );
      workerMap.set(key, {
        workerId: wDoc ? String(wDoc._id) : "",
        workerName: wDoc?.data?.name || String(name).trim(),
        role: wDoc?.data?.role || "labour",
        wageType: wDoc?.data?.wageType || "daily",
        defaultRate: Number(wDoc?.data?.defaultRate || 0),
        partyId: wDoc?.data?.partyId || "",
        accruals: [],
        payments: [],
        attendanceCount: { present: 0, half: 0, absent: 0 },
      });
    }
    return workerMap.get(key);
  };

  for (const w of workers) ensureWorker(w.data.name, w._id);
  const labourParties = live.filter(
    (r) => r.kind === "party" && ["labour", "contractor", "staff"].includes(r.data.partyType)
  );
  for (const lp of labourParties) {
    const w = ensureWorker(lp.data.name, "");
    if (w) {
      w.partyId = String(lp._id);
      if (!w.defaultRate && Number(lp.data.defaultRate || 0) > 0) {
        w.defaultRate = money(lp.data.defaultRate);
      }
      if (lp.data.workSection) w.workSection = lp.data.workSection;
    }
  }

  for (const r of live) {
    const d = r.data;
    if (r.kind === "attendance") {
      const w = ensureWorker(d.workerName, d.workerId);
      if (!w) continue;
      if (d.status === "present") w.attendanceCount.present += 1;
      else if (d.status === "half") w.attendanceCount.half += 1;
      else w.attendanceCount.absent += 1;

      const earned =
        d.earnedAmount != null
          ? money(d.earnedAmount)
          : d.status === "present"
          ? money(d.dailyRate || w.defaultRate || 0)
          : d.status === "half"
          ? money((d.dailyRate || w.defaultRate || 0) / 2)
          : 0;
      if (earned > 0) {
        w.accruals.push({
          recordId: String(r._id),
          recordKind: "attendance",
          date: r.date,
          label: `Attendance (${d.status})`,
          owed: earned,
          paid: 0,
        });
      }
    }

    if (r.kind === "wage") {
      const w = ensureWorker(d.workerName, d.workerId);
      if (!w) continue;
      w.accruals.push({
        recordId: String(r._id),
        recordKind: "wage",
        date: r.date,
        label: `Wage (${d.wageType || "work"})`,
        owed: money(d.rate || 0),
        paid: 0,
      });
    }

    if (r.kind === "raseed" && Number(d.totalAmount || d.amount || 0) > 0) {
      const name = d.partyName || d.workerName;
      const w = ensureWorker(name, d.workerId);
      if (w) {
        if (d.partyId && !w.partyId) w.partyId = String(d.partyId);
        const basisLbl =
          d.wageBasis === "per-line"
            ? `${d.quantity || 0} lines @ ₹${d.rate || 0}/line`
            : d.wageBasis === "manual"
            ? `${d.customBasis || "Manual"} (${d.quantity || 1} × ₹${d.rate || 0})`
            : `${Number(d.quantity || 0).toLocaleString("en-IN")} bricks @ ₹${d.rate || 0}/1000`;
        w.accruals.push({
          recordId: String(r._id),
          recordKind: "raseed",
          serialNo: r.serialNo || "",
          workType: d.workType || "pather",
          wageBasis: d.wageBasis || "per-1000",
          quantity: Number(d.quantity || 0),
          rate: Number(d.rate || 0),
          date: r.date,
          createdAt: r.createdAt || "",
          label: `Raseed ${(d.workType || "pather").toUpperCase()}: ${basisLbl}${d.note ? " · " + d.note : ""}`,
          owed: money(d.totalAmount || d.amount),
          paid: 0,
        });
      }
    }

    if (r.kind === "wage-payment") {
      const w = ensureWorker(d.workerName, d.workerId);
      if (!w) continue;
      w.payments.push({
        recordId: String(r._id),
        recordKind: "wage-payment",
        serialNo: r.serialNo || "",
        workType: d.workType || "",
        date: r.date,
        createdAt: r.createdAt || "",
        amount: money(d.amount || 0),
        mode: d.mode || "cash",
        note: d.note || "",
        proof: d.proof || "",
      });
    }

    if (r.kind === "payment" && ["payout", "wage-payout"].includes(d.paymentType)) {
      const pId = String(d.partyId || "");
      const pDoc = pId ? lookups.parties.get(pId) : null;
      const isLabourParty =
        pDoc && ["labour", "contractor", "staff"].includes(pDoc.data?.partyType);
      const targetName = d.partyName || pDoc?.data?.name || d.workerName || "";
      const key = String(targetName).trim().toLowerCase();
      if (isLabourParty || d.paymentType === "wage-payout" || (key && workerMap.has(key))) {
        const w = ensureWorker(targetName, d.workerId);
        if (w) {
          if (pId && !w.partyId) w.partyId = pId;
          w.payments.push({
            recordId: String(r._id),
            recordKind: "payment",
            serialNo: r.serialNo || "",
            workType: d.workType || w.workSection || "",
            date: r.date,
            createdAt: r.createdAt || "",
            amount: money(d.amount || 0),
            mode: d.mode || "cash",
            note: d.note || d.paidBy || "Via Payments / Khata",
            proof: d.proof || "",
          });
        }
      }
    }
  }

  const summaries = [];
  const wageEntryStatus = {};
  const byWorkType = { pather: [], bharai: [], nikashi: [], machine: [] };

  const buildTimeline = (accruals, payments) => {
    const events = [
      ...accruals.map((a) => ({
        recordId: a.recordId,
        recordKind: a.recordKind,
        serialNo: a.serialNo || "",
        quantity: a.quantity || 0,
        rate: a.rate || 0,
        wageBasis: a.wageBasis || "",
        date: a.date,
        createdAt: a.createdAt || "",
        particulars: a.label,
        cr: a.owed,
        dr: 0,
        mode: "",
      })),
      ...payments.map((p) => ({
        recordId: p.recordId,
        recordKind: p.recordKind || "wage-payment",
        serialNo: p.serialNo || "",
        date: p.date,
        createdAt: p.createdAt || "",
        particulars: `Paid (${p.mode || "cash"})${p.workType ? " · " + p.workType : ""}${p.note ? " · " + p.note : ""}`,
        cr: 0,
        dr: p.amount,
        mode: p.mode || "cash",
        proof: p.proof || "",
      })),
    ].sort((a, b) => a.date.localeCompare(b.date) || String(a.createdAt).localeCompare(String(b.createdAt)));

    let running = 0;
    return events.map((ev) => {
      running = money(running + Number(ev.cr || 0) - Number(ev.dr || 0));
      return {
        ...ev,
        runningBalance: running,
        runningType: running > 0 ? "cr" : running < 0 ? "dr" : "settled",
      };
    });
  };

  for (const w of workerMap.values()) {
    w.accruals.sort((a, b) => a.date.localeCompare(b.date));
    w.payments.sort((a, b) => a.date.localeCompare(b.date));

    let rem = money(w.payments.reduce((s, p) => s + p.amount, 0));
    for (const acc of w.accruals) {
      const due = Math.max(0, money(acc.owed - acc.paid));
      const app = Math.min(rem, due);
      acc.paid = money(acc.paid + app);
      rem = money(rem - app);
      wageEntryStatus[acc.recordId] = {
        owed: acc.owed,
        paid: acc.paid,
        due: money(Math.max(0, acc.owed - acc.paid)),
      };
    }

    const totalEarned = money(w.accruals.reduce((s, a) => s + a.owed, 0));
    const totalPaid = money(w.payments.reduce((s, p) => s + p.amount, 0));
    const netPayable = money(totalEarned - totalPaid);

    summaries.push({
      workerId: w.workerId,
      workerName: w.workerName,
      role: w.role,
      wageType: w.wageType,
      defaultRate: w.defaultRate,
      partyId: w.partyId,
      attendanceCount: w.attendanceCount,
      totalEarned,
      totalPaid,
      netPayable,
      accruals: w.accruals,
      payments: w.payments,
      timeline: buildTimeline(w.accruals, w.payments),
    });

    // Build per-workType (pather, bharai, nikashi, machine) labour ledgers
    const generalPayments = w.payments.filter((p) => !p.workType || !byWorkType[p.workType]);
    let generalPool = money(generalPayments.reduce((s, p) => s + p.amount, 0));

    const activeTypes = ["pather", "bharai", "nikashi", "machine"].filter((wt) => {
      const hasAcc = w.accruals.some((a) => a.recordKind === "raseed" && a.workType === wt);
      const hasDir = w.payments.some((p) => p.workType === wt);
      return hasAcc || hasDir || w.workSection === wt;
    });

    for (let idx = 0; idx < activeTypes.length; idx++) {
      const wt = activeTypes[idx];
      const wtAccruals = w.accruals.filter((a) => a.recordKind === "raseed" && a.workType === wt);
      const wtDirectPayments = w.payments.filter((p) => p.workType === wt);
      const isLast = idx === activeTypes.length - 1;

      const lastAccrual = wtAccruals[wtAccruals.length - 1];
      const lastRate = money(lastAccrual?.rate ?? w.defaultRate ?? 0);

      const earned = money(wtAccruals.reduce((s, a) => s + a.owed, 0));
      const directPaid = money(wtDirectPayments.reduce((s, p) => s + p.amount, 0));
      const needFromGeneral = Math.max(0, money(earned - directPaid));
      const appliedGeneral = isLast ? generalPool : Math.min(generalPool, needFromGeneral);
      generalPool = money(generalPool - appliedGeneral);

      const paid = money(directPaid + appliedGeneral);
      const due = money(earned - paid);
      const wtPayments = [
        ...wtDirectPayments,
        ...(appliedGeneral > 0 ? generalPayments : []),
      ];

      byWorkType[wt].push({
        workType: wt,
        workerId: w.workerId,
        partyId: w.partyId,
        workerName: w.workerName,
        lastRate,
        totalQty: wtAccruals.reduce((s, a) => s + Number(a.quantity || 0), 0),
        entriesCount: wtAccruals.length,
        paymentsCount: wtPayments.length,
        totalEarned: earned,
        totalPaid: paid,
        netPayable: due,
        accruals: wtAccruals,
        payments: wtPayments,
        timeline: buildTimeline(wtAccruals, wtPayments),
      });
    }
  }

  for (const wt of Object.keys(byWorkType)) {
    byWorkType[wt].sort((a, b) => b.netPayable - a.netPayable || a.workerName.localeCompare(b.workerName));
  }

  return {
    workers: summaries.sort((a, b) => b.netPayable - a.netPayable),
    byWorkType,
    wageEntryStatus,
    totalUnpaidWages: money(
      summaries.reduce((s, w) => s + Math.max(0, w.netPayable), 0)
    ),
  };
}

/**
 * Unified Holders (Money With People) Engine
 */
export function computeHolders(rows) {
  const lookups = buildLookups(rows);
  const live = enrichRecords(active(rows), lookups).sort(sortAsc);
  const map = new Map();

  const ensure = (name) => {
    const key = String(name || "").trim().toLowerCase();
    if (!key) return null;
    if (!map.has(key)) {
      map.set(key, {
        personName: String(name).trim(),
        given: 0,
        returned: 0,
        spent: 0,
        balance: 0,
      });
    }
    return map.get(key);
  };

  for (const h of live.filter((r) => r.kind === "holder")) {
    ensure(h.data.name);
  }

  for (const r of live.filter((r) => r.kind === "holder-tx")) {
    const h = ensure(r.data.personName);
    if (!h) continue;
    const amt = money(r.data.amount || 0);
    if (r.data.type === "give") {
      h.given = money(h.given + amt);
      h.balance = money(h.balance + amt);
    } else if (r.data.type === "return") {
      h.returned = money(h.returned + amt);
      h.balance = money(h.balance - amt);
    } else if (r.data.type === "spent") {
      h.spent = money(h.spent + amt);
      h.balance = money(h.balance - amt);
    }
  }

  const list = [...map.values()];
  return {
    holders: list,
    totalWithHolders: money(list.reduce((s, h) => s + Math.max(0, h.balance), 0)),
  };
}

/**
 * Unified Tractor Bhada Khaata Engine:
 * - Credit (Cr): Bhada accrued from customer Sales (deliveryCharge) & Geda trips for each tractor
 * - Debit (Dr): Bhada payments made to the tractor via `tractor-payment` (which also flow into Cashbook & Bhatta Kharcha)
 * - Positive balance = Cr (bhada payable to tractor), Negative balance = Dr (advance paid to tractor)
 */
export function computeTractorKhaatas(rows, asOf = "9999-12-31") {
  const lookups = buildLookups(rows);
  const live = enrichRecords(active(rows), lookups)
    .filter((r) => r.date <= asOf)
    .sort(sortAsc);

  const tractors = live.filter((r) => r.kind === "tractor");
  const khaataMap = new Map();

  const keyFor = (tractorId, tractorName) => {
    if (tractorId && lookups.tractors.has(String(tractorId))) {
      return `id:${String(tractorId)}`;
    }
    const clean = String(tractorName || "").trim().toLowerCase();
    if (!clean) return "";
    const matched = tractors.find(
      (t) => String(t.data.name || "").trim().toLowerCase() === clean
    );
    return matched ? `id:${String(matched._id)}` : `name:${clean}`;
  };

  const ensure = (tractorId, tractorName) => {
    const key = keyFor(tractorId, tractorName);
    if (!key) return null;
    if (!khaataMap.has(key)) {
      const tDoc = tractorId
        ? lookups.tractors.get(String(tractorId))
        : tractors.find(
            (t) =>
              String(t.data.name || "").trim().toLowerCase() ===
              String(tractorName || "").trim().toLowerCase()
          );
      khaataMap.set(key, {
        key,
        tractorId: tDoc ? String(tDoc._id) : "",
        tractorName: tDoc?.data?.name || String(tractorName || "").trim(),
        driverName: tDoc?.data?.driverName || "",
        phone: tDoc?.data?.phone || "",
        totalTrips: 0,
        totalCredited: 0,
        totalDebited: 0,
        entries: [],
      });
    }
    return khaataMap.get(key);
  };

  for (const t of tractors) {
    const k = ensure(t._id, t.data.name);
    if (!k) continue;
    const openAmt = money(t.data.openingBalance || 0);
    if (openAmt > 0) {
      const isDr = t.data.openingType === "dr";
      if (isDr) {
        k.totalDebited = money(k.totalDebited + openAmt);
      } else {
        k.totalCredited = money(k.totalCredited + openAmt);
      }
      k.entries.push({
        recordId: String(t._id),
        recordKind: "tractor",
        serialNo: "OPEN",
        date: t.date,
        particulars: isDr ? "Opening Advance (Dr)" : "Opening Bhada Payable (Cr)",
        cr: isDr ? 0 : openAmt,
        dr: isDr ? openAmt : 0,
        mode: "",
      });
    }
  }

  for (const r of live) {
    const d = r.data;
    if (r.kind === "sale" && Number(d.deliveryCharge || 0) > 0 && (d.tractorId || d.tractorName)) {
      const k = ensure(d.tractorId, d.tractorName);
      if (!k) continue;
      const bhada = money(d.deliveryCharge);
      k.totalTrips += 1;
      k.totalCredited = money(k.totalCredited + bhada);
      k.entries.push({
        recordId: String(r._id),
        recordKind: "sale",
        serialNo: r.serialNo || "",
        date: r.date,
        particulars: `Sale Trip: ${d.partyName || "Customer"} (${d.itemName || d.brickType || "Bricks"} ${Number(d.quantity || 0).toLocaleString("en-IN")})${d.note ? " · " + d.note : ""}`,
        cr: bhada,
        dr: 0,
        mode: "",
        proof: d.proof || "",
      });
    }

    if (["geda", "delivery"].includes(r.kind) && !d.linkedSaleId && (d.tractorId || d.tractorName)) {
      const k = ensure(d.tractorId, d.tractorName);
      if (!k) continue;
      const bhada = money(d.charge || 0);
      if (bhada > 0) {
        k.totalTrips += 1;
        k.totalCredited = money(k.totalCredited + bhada);
        k.entries.push({
          recordId: String(r._id),
          recordKind: r.kind,
          serialNo: r.serialNo || "",
          date: r.date,
          particulars: `Geda Trip: ${d.partyName || "Trip"}${d.location ? " · " + d.location : ""}`,
          cr: bhada,
          dr: 0,
          mode: "",
          proof: d.proof || "",
        });
      }
      if (d.direction === "payable" && Number(d.paidAmount || 0) > 0) {
        const paid = money(d.paidAmount);
        k.totalDebited = money(k.totalDebited + paid);
        k.entries.push({
          recordId: String(r._id),
          recordKind: r.kind,
          serialNo: r.serialNo || "",
          date: r.date,
          particulars: `Paid on Trip (${d.paidMode || "cash"})`,
          cr: 0,
          dr: paid,
          mode: d.paidMode || "cash",
        });
      }
    }

    if (r.kind === "tractor-payment" && (d.tractorId || d.tractorName)) {
      const k = ensure(d.tractorId, d.tractorName);
      if (!k) continue;
      const amt = money(d.amount || 0);
      k.totalDebited = money(k.totalDebited + amt);
      k.entries.push({
        recordId: String(r._id),
        recordKind: "tractor-payment",
        serialNo: r.serialNo || "",
        date: r.date,
        particulars: `Bhada Paid (${d.mode || "cash"})${d.paidTo ? " to " + d.paidTo : ""}${d.note ? " · " + d.note : ""}`,
        cr: 0,
        dr: amt,
        mode: d.mode || "cash",
        proof: d.proof || "",
      });
    }
  }

  const tractorsList = [...khaataMap.values()].map((k) => {
    k.entries.sort((a, b) => a.date.localeCompare(b.date));
    let running = 0;
    const timeline = k.entries.map((row) => {
      running = money(running + Number(row.cr || 0) - Number(row.dr || 0));
      return {
        ...row,
        runningBalance: running,
        runningType: running > 0 ? "cr" : running < 0 ? "dr" : "settled",
      };
    });
    const balance = money(k.totalCredited - k.totalDebited);
    return {
      key: k.key,
      tractorId: k.tractorId,
      tractorName: k.tractorName,
      driverName: k.driverName,
      phone: k.phone,
      totalTrips: k.totalTrips,
      totalCredited: k.totalCredited,
      totalDebited: k.totalDebited,
      balance,
      absBalance: money(Math.abs(balance)),
      balanceType: balance > 0 ? "cr" : balance < 0 ? "dr" : "settled",
      payable: money(Math.max(0, balance)),
      advance: money(Math.max(0, -balance)),
      timeline,
    };
  });

  return {
    tractors: tractorsList.sort((a, b) => b.payable - a.payable || a.tractorName.localeCompare(b.tractorName)),
    totalCredited: money(tractorsList.reduce((s, t) => s + t.totalCredited, 0)),
    totalDebited: money(tractorsList.reduce((s, t) => s + t.totalDebited, 0)),
    totalTractorPayable: money(tractorsList.reduce((s, t) => s + t.payable, 0)),
  };
}

/**
 * Full Workspace Snapshot — single source of truth used by Dashboard, Reports,
 * WhatsApp Summary, and UI sync.
 */
export function computeWorkspaceSummary(rows, company = {}, targetDate) {
  const date = targetDate || new Date().toLocaleDateString("en-CA");
  const lookups = buildLookups(rows);
  const enriched = enrichRecords(rows, lookups);
  const live = enriched.filter((r) => !r.voided);

  const parties = live.filter((r) => r.kind === "party");
  const partyLedgers = parties.map((p) => ({
    ...partyLedger(p._id, rows, "9999-12-31"),
    _id: String(p._id),
  }));

  const cb = cashbook(rows, company?.openingCash || 0, date, company?.openingOnline || 0);
  const stock = computeStock(rows, "9999-12-31");
  const wages = computeWages(rows);
  const holders = computeHolders(rows);
  const tractorKhaatas = computeTractorKhaatas(rows, "9999-12-31");

  const todaysSales = live.filter((r) => r.kind === "sale" && r.date === date);
  const todaysPurchases = live.filter((r) => r.kind === "purchase" && r.date === date);

  // Last 7 days sales & purchases chart (timezone-safe UTC arithmetic on YYYY-MM-DD)
  const last7Days = [];
  const baseDate = new Date(`${date}T00:00:00Z`);
  for (let i = 6; i >= 0; i--) {
    const dt = new Date(baseDate.getTime());
    dt.setUTCDate(dt.getUTCDate() - i);
    const iso = dt.toISOString().slice(0, 10);
    const daySales = money(
      live
        .filter((r) => r.kind === "sale" && r.date === iso)
        .reduce((s, x) => s + Number(x.data.total || 0), 0)
    );
    const dayPurchases = money(
      live
        .filter((r) => r.kind === "purchase" && r.date === iso)
        .reduce((s, x) => s + Number(x.data.total || 0), 0)
    );
    last7Days.push({
      date: iso,
      label: dt.toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" }),
      shortDate: dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", timeZone: "UTC" }),
      sales: daySales,
      purchases: dayPurchases,
    });
  }

  const brickBreakdown = ["Awaal", "Doem", "Teem"].map((type) => {
    const matchSale = (x) =>
      String(x.data.itemName || x.data.brickType || "")
        .toLowerCase()
        .includes(type.toLowerCase());
    return {
      type,
      quantity: todaysSales
        .filter(matchSale)
        .reduce((s, x) => s + Number(x.data.quantity || 0), 0),
      amount: money(
        todaysSales
          .filter(matchSale)
          .reduce((s, x) => s + Number(x.data.brickAmount || x.data.itemAmount || 0), 0)
      ),
    };
  });

  const unpaidExpenses = money(
    live
      .filter((r) => r.kind === "expense" && r.data.status === "unpaid")
      .reduce((s, x) => s + Number(x.data.amount || 0), 0)
  );

  const pendingReminders = live
    .filter((r) => r.kind === "reminder" && r.data.status !== "done")
    .sort((a, b) => String(a.data.dueDate || a.date).localeCompare(String(b.data.dueDate || b.date)));

  const lowStockItems = stock.items.filter(
    (it) => it.lowStockAlert > 0 && it.totalQty <= it.lowStockAlert
  );

  return {
    date,
    todaySales: money(todaysSales.reduce((s, x) => s + Number(x.data.total || 0), 0)),
    todayPurchases: money(todaysPurchases.reduce((s, x) => s + Number(x.data.total || 0), 0)),
    todayReceipts: money(cb.received + cb.receivedOnline),
    todayPayments: money(cb.paid + cb.paidOnline),
    totalReceivables: money(partyLedgers.reduce((s, p) => s + p.due, 0)),
    totalPayables: money(partyLedgers.reduce((s, p) => s + p.payable, 0)),
    totalAdvances: money(partyLedgers.reduce((s, p) => s + p.advance, 0)),
    unpaidExpenses,
    cashbook: cb,
    brickBreakdown,
    last7Days,
    partyLedgers,
    stock,
    wages,
    holders,
    tractorKhaatas,
    totalTractorPayable: tractorKhaatas.totalTractorPayable,
    pendingReminders,
    lowStockItems,
  };
}

export function computeReports(rows, company = {}, from = "0000-00-00", to = "9999-12-31") {
  const lookups = buildLookups(rows);
  const live = enrichRecords(active(rows), lookups);
  const inRange = live.filter((r) => r.date >= from && r.date <= to);

  const sum = (kind, fn) =>
    money(inRange.filter((r) => r.kind === kind).reduce((s, r) => s + Number(fn(r) || 0), 0));

  const brickSales = sum("sale", (r) => r.data.brickAmount || r.data.itemAmount || 0);
  const saleDeliveryIncome = sum("sale", (r) => r.data.deliveryCharge || 0);
  const gedaIncome = sum("geda", (r) => (r.data.direction !== "payable" ? r.data.charge || 0 : 0)) +
    sum("delivery", (r) => (!r.data.linkedSaleId && r.data.direction !== "payable" ? r.data.charge || 0 : 0));

  const totalRevenue = money(brickSales + saleDeliveryIncome + gedaIncome);

  const purchases = sum("purchase", (r) => r.data.total || r.data.amount || 0);
  const paidExpenses = sum("expense", (r) => (r.data.status === "paid" ? r.data.amount : 0));
  const unpaidExpenses = sum("expense", (r) => (r.data.status === "unpaid" ? r.data.amount : 0));
  const holderSpentExpenses = sum("holder-tx", (r) => (r.data.type === "spent" ? r.data.amount : 0));
  const tractorBhadaPaid = sum("tractor-payment", (r) => r.data.amount || 0);
  const totalExpenses = money(
    paidExpenses + unpaidExpenses + holderSpentExpenses + tractorBhadaPaid
  );

  const raseedWages = sum("raseed", (r) => r.data.totalAmount || r.data.amount || 0);
  const manualWages = sum("wage", (r) => r.data.rate || 0);
  const attendanceWages = sum("attendance", (r) => r.data.earnedAmount || 0);
  const wagesPaid = sum("wage-payment", (r) => r.data.amount || 0);
  const totalWages = money(raseedWages + manualWages + attendanceWages);

  const jalaiDirectCost = sum("jalai", (r) => r.data.cashExpense || 0);
  const gedaPayableCost = sum("geda", (r) => (r.data.direction === "payable" ? r.data.charge || 0 : 0));

  const totalCosts = money(purchases + totalExpenses + totalWages + jalaiDirectCost + gedaPayableCost);
  const netProfit = money(totalRevenue - totalCosts);

  const receipts = sum("payment", (r) =>
    ["payment", "advance"].includes(r.data.paymentType || "payment") ? r.data.amount : 0
  );
  const payouts = sum("payment", (r) =>
    ["payout", "wage-payout"].includes(r.data.paymentType) ? r.data.amount : 0
  );

  // Balance Sheet as of `to`
  const ws = computeWorkspaceSummary(rows, company, to === "9999-12-31" ? undefined : to);

  const assets = {
    cashInHand: ws.cashbook.closing,
    bankOnline: ws.cashbook.closingOnline,
    closingStockValue: ws.stock.totalStockValue,
    receivables: ws.totalReceivables,
    holderCash: ws.holders.totalWithHolders,
  };
  assets.total = money(
    assets.cashInHand +
      assets.bankOnline +
      assets.closingStockValue +
      assets.receivables +
      assets.holderCash
  );

  const liabilities = {
    payables: ws.totalPayables,
    unpaidTractorBhada: ws.totalTractorPayable,
    unpaidWages: ws.wages.totalUnpaidWages,
    unpaidExpenses: ws.unpaidExpenses,
    customerAdvances: ws.totalAdvances,
  };
  liabilities.total = money(
    liabilities.payables +
      liabilities.unpaidTractorBhada +
      liabilities.unpaidWages +
      liabilities.unpaidExpenses +
      liabilities.customerAdvances
  );

  return {
    from,
    to,
    pnl: {
      brickSales,
      deliveryAndGedaIncome: money(saleDeliveryIncome + gedaIncome),
      totalRevenue,
      purchases,
      totalWages,
      raseedWages,
      wagesPaid,
      manualAndAttendanceWages: money(manualWages + attendanceWages),
      totalExpenses,
      holderSpentExpenses,
      tractorBhadaPaid,
      jalaiDirectCost,
      gedaPayableCost,
      totalCosts,
      netProfit,
      receipts,
      payouts,
    },
    balanceSheet: {
      assets,
      liabilities,
      netWorth: money(assets.total - liabilities.total),
    },
  };
}
