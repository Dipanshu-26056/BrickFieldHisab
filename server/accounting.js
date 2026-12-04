export const money = (n) =>
  Math.round((Number(n) + Number.EPSILON) * 100) / 100;

export const active = (rows) => rows.filter((r) => !r.voided);

export function partyLedger(partyId, rows, asOf = "9999-12-31") {
  const relevant = active(rows).filter((r) => r.date <= asOf);

  const sales = relevant
    .filter(
      (r) => r.kind === "sale" && String(r.data.partyId) === String(partyId)
    )
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        Number(a.createdAt || 0) - Number(b.createdAt || 0)
    );

  const deliveries = relevant
    .filter(
      (r) =>
        r.kind === "delivery" &&
        String(r.data.partyId) === String(partyId) &&
        Number(r.data.charge || 0) > 0
    )
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        Number(a.createdAt || 0) - Number(b.createdAt || 0)
    );

  const payments = relevant.filter(
    (r) => r.kind === "payment" && String(r.data.partyId) === String(partyId)
  );

  const advances = payments.filter((r) => r.data.paymentType === "advance");
  const adjustments = payments.filter(
    (r) => r.data.paymentType === "advance-adjustment"
  );
  const normal = payments.filter((r) => r.data.paymentType === "payment");

  const charges = [];

  const party = relevant.find(
    (r) => r.kind === "party" && String(r._id) === String(partyId)
  );

  if (Number(party?.data?.openingDue || 0) > 0) {
    charges.push({
      label: "Opening due",
      date: party.data.openingDate || "2027-04-01",
      amount: money(party.data.openingDue),
      paid: 0,
      source: "opening",
      createdAt: party.createdAt || 0,
    });
  }

  for (const sale of sales) {
    charges.push({
      label: `${sale.data.brickType} ${sale.data.quantity} × ₹${sale.data.rate}/1000`,
      date: sale.date,
      amount: money(sale.data.brickAmount),
      paid: 0,
      source: sale._id,
      createdAt: sale.createdAt || 0,
    });

    if (Number(sale.data.deliveryCharge || 0) > 0) {
      charges.push({
        label: `Tractor delivery${
          sale.data.tractorName ? " – " + sale.data.tractorName : ""
        }`,
        date: sale.date,
        amount: money(sale.data.deliveryCharge),
        paid: 0,
        source: sale._id,
        createdAt: sale.createdAt || 0,
      });
    }
  }

  for (const delivery of deliveries) {
    const amount = money(delivery.data.charge);
    const paidDirectly = Math.min(
      amount,
      Math.max(0, money(delivery.data.paidAmount || 0))
    );

    charges.push({
      label: `Tractor delivery${
        delivery.data.tractorName ? " – " + delivery.data.tractorName : ""
      }`,
      date: delivery.date,
      amount,
      paid: paidDirectly,
      source: delivery._id,
      createdAt: delivery.createdAt || 0,
    });
  }

  // Apply general party payments to the oldest remaining charges first.
  charges.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      Number(a.createdAt || 0) - Number(b.createdAt || 0)
  );

  let remaining = money(
    normal.reduce((sum, payment) => sum + Number(payment.data.amount || 0), 0)
  );

  for (const charge of charges) {
    const outstanding = Math.max(0, money(charge.amount - charge.paid));
    const applied = Math.min(remaining, outstanding);

    charge.paid = money(charge.paid + applied);
    remaining = money(remaining - applied);
  }

  const due = money(
    charges.reduce(
      (sum, charge) => sum + Math.max(0, charge.amount - charge.paid),
      0
    )
  );

  const advance = money(
    advances.reduce((sum, p) => sum + Number(p.data.amount || 0), 0) -
      adjustments.reduce((sum, p) => sum + Number(p.data.amount || 0), 0)
  );

  return {
    charges: charges.map(({ createdAt, ...charge }) => charge),
    due,
    advance,
    unappliedPayment: remaining,
    totalSales: money(
      sales.reduce((sum, sale) => sum + Number(sale.data.brickAmount || 0), 0)
    ),
    totalPayments: money(
      normal.reduce((sum, payment) => sum + Number(payment.data.amount || 0), 0)
    ),
  };
}

export function cashbook(rows, openingCash, date) {
  const live = active(rows);
  const flows = [];

  for (const r of live) {
    const d = r.data;

    if (r.kind === "payment" && d.paymentType !== "advance-adjustment") {
      flows.push({
        date: r.date,
        label: `Receipt – ${d.partyName || ""}`,
        in: d.amount,
        out: 0,
        mode: d.mode,
        person: d.paidBy || d.partyName,
      });
    }

    // Amount the customer paid directly on this delivery record.
    if (r.kind === "delivery" && Number(d.paidAmount || 0) > 0) {
      flows.push({
        date: r.date,
        label: `Delivery receipt – ${d.partyName || ""}`,
        in: d.paidAmount,
        out: 0,
        mode: d.paidMode || d.mode,
        person: d.partyName || "",
      });
    }

    if (r.kind === "expense" && d.status === "paid") {
      flows.push({
        date: d.paidDate || r.date,
        label: `Expense – ${d.category}`,
        in: 0,
        out: d.amount,
        mode: d.mode,
        person: d.paidTo || "",
      });
    }

    if (r.kind === "wage-payment") {
      flows.push({
        date: r.date,
        label: `Wage – ${d.workerName}`,
        in: 0,
        out: d.amount,
        mode: d.mode,
        person: d.workerName,
      });
    }

    if (r.kind === "holder-tx" && d.type === "give") {
      flows.push({
        date: r.date,
        label: `Money given – ${d.personName}`,
        in: 0,
        out: d.amount,
        mode: d.mode,
        person: d.personName,
      });
    }

    if (r.kind === "holder-tx" && d.type === "return") {
      flows.push({
        date: r.date,
        label: `Money returned – ${d.personName}`,
        in: d.amount,
        out: 0,
        mode: d.mode,
        person: d.personName,
      });
    }
  }

  const before = flows.filter((f) => f.date < date && f.mode === "cash");
  const day = flows.filter((f) => f.date === date);

  const opening = money(
    openingCash + before.reduce((sum, f) => sum + f.in - f.out, 0)
  );

  const received = money(
    day.filter((f) => f.mode === "cash").reduce((sum, f) => sum + f.in, 0)
  );

  const paid = money(
    day.filter((f) => f.mode === "cash").reduce((sum, f) => sum + f.out, 0)
  );

  return {
    opening,
    received,
    paid,
    closing: money(opening + received - paid),
    entries: day,
  };
}
