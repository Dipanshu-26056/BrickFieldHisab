import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";

const api = async (path, opts = {}) => {
  const token = localStorage.getItem("bh_token");
  const res = await fetch("/api" + path, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(opts.headers || {}),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data;
};

const today = () => new Date().toLocaleDateString("en-CA");
const rupee = (n) =>
  "₹" + Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });

const labels = {
  en: {
    home: "Dashboard",
    parties: "Customers & dealers",
    sales: "Sales",
    payments: "Payments",
    expenses: "Expenses",
    holders: "Money with people",
    wages: "Wages",
    tractors: "Tractors & delivery",
    reports: "Reports",
    settings: "Settings",
    logout: "Lock",
    add: "Add",
    save: "Save",
    cancel: "Cancel",
    date: "Date",
    name: "Name",
    amount: "Amount",
    party: "Party",
    type: "Type",
    quantity: "Quantity",
    rate: "Rate / 1,000",
    delivery: "Separate tractor charge",
    tractor: "Tractor",
    status: "Status",
    paid: "Paid",
    unpaid: "Unpaid",
    cash: "Cash",
    online: "Online",
    due: "Outstanding",
    advance: "Available advance",
    noData: "No records yet",
    owner: "Owner",
    accountant: "Accountant",
  },
  hi: {
    home: "डैशबोर्ड",
    parties: "ग्राहक और डीलर",
    sales: "बिक्री",
    payments: "भुगतान",
    expenses: "खर्चे",
    holders: "लोगों के पास पैसा",
    wages: "मजदूरी",
    tractors: "ट्रैक्टर और डिलीवरी",
    reports: "रिपोर्ट",
    settings: "सेटिंग",
    logout: "लॉक",
    add: "जोड़ें",
    save: "सेव",
    cancel: "रद्द",
    date: "तारीख",
    name: "नाम",
    amount: "रकम",
    party: "पार्टी",
    type: "प्रकार",
    quantity: "मात्रा",
    rate: "रेट / 1,000",
    delivery: "अलग ट्रैक्टर भाड़ा",
    tractor: "ट्रैक्टर",
    status: "स्थिति",
    paid: "चुकाया",
    unpaid: "बाकी",
    cash: "नकद",
    online: "ऑनलाइन",
    due: "बकाया",
    advance: "उपलब्ध अग्रिम",
    noData: "अभी कोई रिकॉर्ड नहीं",
    owner: "मालिक",
    accountant: "मुंशी",
  },
};

function App() {
  const [user, setUser] = useState(null);
  const [setup, setSetup] = useState(false);
  const [lang, setLang] = useState("hi");
  const [tab, setTab] = useState("home");
  const [data, setData] = useState([]);
  const [ledgerByParty, setLedgerByParty] = useState({});
  const [dash, setDash] = useState(null);
  const [error, setError] = useState("");
  const [modal, setModal] = useState(null);
  const [busy, setBusy] = useState(false);

  const t = labels[lang];

  const load = async () => {
    try {
      const [me, rows, d] = await Promise.all([
        api("/me"),
        api("/records"),
        api("/dashboard"),
      ]);
      setUser(me);
      setData(rows);
      setDash(d);
    } catch (e) {
      localStorage.removeItem("bh_token");
      setUser(null);
    }
  };

  useEffect(() => {
    api("/setup-status")
      .then((x) => setSetup(!x.setup))
      .catch(() => {});

    if (localStorage.getItem("bh_token")) load();
  }, []);

  useEffect(() => {
    const partyIds = [
      ...new Set(
        data
          .filter(
            (r) =>
              ["sale", "delivery"].includes(r.kind) && r.data.partyId
          )
          .map((r) => String(r.data.partyId))
      ),
    ];

    if (!partyIds.length) {
      setLedgerByParty({});
      return;
    }

    let cancelled = false;

    Promise.all(
      partyIds.map(async (id) => [id, await api(`/ledger/${id}`)])
    )
      .then((entries) => {
        if (!cancelled) setLedgerByParty(Object.fromEntries(entries));
      })
      .catch((e) => {
        if (!cancelled) setError(e.message);
      });

    return () => {
      cancelled = true;
    };
  }, [data]);

  const refresh = async () => {
    const [rows, d] = await Promise.all([api("/records"), api("/dashboard")]);
    setData(rows);
    setDash(d);
  };

  const sign = async (e) => {
    e.preventDefault();
    setError("");
    const f = new FormData(e.currentTarget);

    try {
      const r = await api(setup ? "/setup" : "/login", {
        method: "POST",
        body: JSON.stringify({
          name: f.get("name"),
          pin: f.get("pin"),
          businessName: f.get("businessName"),
        }),
      });

      localStorage.setItem("bh_token", r.token);
      await load();
    } catch (x) {
      setError(x.message);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");

    const f = new FormData(e.currentTarget);
    const raw = Object.fromEntries(f.entries());
    const kind = modal.kind;
    delete raw._kind;

    try {
      if (kind === "sale") {
        const customerName = String(raw.customerName || "").trim();

        if (!customerName) {
          throw new Error("Enter a customer name");
        }

        // Match an existing customer by name, ignoring case and extra spaces.
        let party = parties.find(
          (p) =>
            String(p.data.name || "").trim().toLowerCase() ===
              customerName.toLowerCase() &&
            String(p.data.partyType || "").toLowerCase() === "customer"
        );

        // Create the customer if they do not already exist.
        if (!party) {
          party = await api("/records/party", {
            method: "POST",
            body: JSON.stringify({
              date: raw.date || today(),
              data: {
                name: customerName,
                partyType: "customer",
                openingDue: 0,
              },
            }),
          });

          setData((current) => [...current, party]);
        }

        // Link the sale to the customer's actual record ID.
        raw.partyId = String(party._id);
        raw.partyName = party.data.name;
        delete raw.customerName;

        raw.quantity = Number(raw.quantity);
        raw.rate = Number(raw.rate);
        raw.deliveryCharge = Number(raw.deliveryCharge || 0);
        raw.paidAmount = Number(raw.paidAmount || 0);
      }

      if (kind === "delivery") {
        raw.partyId = String(raw.partyId);
        raw.partyName =
          data.find((x) => x._id === raw.partyId)?.data.name || "";
        raw.quantity = Number(raw.quantity || 0);
        raw.charge = Number(raw.charge || 0);
        raw.paidAmount = Number(raw.paidAmount || 0);
      }

      if (["payment", "expense", "holder-tx", "wage-payment"].includes(kind)) {
        raw.amount = Number(raw.amount);
      }

      if (kind === "wage") {
        raw.quantity = Number(raw.quantity || 0);
        raw.rate = Number(raw.rate);
      }

      if (kind === "party") raw.openingDue = Number(raw.openingDue || 0);

      await api("/records/" + kind, {
        method: "POST",
        body: JSON.stringify({ date: raw.date || today(), data: raw }),
      });

      setModal(null);
      await refresh();
    } catch (x) {
      setError(x.message);
    } finally {
      setBusy(false);
    }
  };

  const open = (kind, title) => setModal({ kind, title });
  const records = useMemo(() => data.filter((x) => !x.voided), [data]);

  // Wage payments are allocated to each worker's oldest wage entries.
  // This Hook must remain above the login-page early return.
  const wageBalances = useMemo(() => {
    const wages = records
      .filter((r) => r.kind === "wage")
      .map((r) => ({
        ...r,
        owed: Number(r.data.rate || 0),
        paid: 0,
      }))
      .sort(
        (a, b) =>
          a.date.localeCompare(b.date) ||
          Number(a.createdAt || 0) - Number(b.createdAt || 0)
      );

    const payments = records
      .filter((r) => r.kind === "wage-payment")
      .sort(
        (a, b) =>
          a.date.localeCompare(b.date) ||
          Number(a.createdAt || 0) - Number(b.createdAt || 0)
      );

    for (const payment of payments) {
      let remaining = Number(payment.data.amount || 0);
      const worker = String(payment.data.workerName || "").trim().toLowerCase();

      for (const wage of wages) {
        if (
          String(wage.data.workerName || "").trim().toLowerCase() !== worker ||
          remaining <= 0
        ) {
          continue;
        }

        const due = Math.max(0, wage.owed - wage.paid);
        const applied = Math.min(remaining, due);

        wage.paid += applied;
        remaining -= applied;
      }
    }

    return Object.fromEntries(wages.map((w) => [w._id, w]));
  }, [records]);

  const parties = records.filter((x) => x.kind === "party");
  const partyName = (id) =>
    parties.find((x) => x._id === id)?.data.name || "—";

  const voidRecord = async (id) => {
    if (!confirm("Void this entry? It will remain in the audit history.")) return;

    try {
      await api(`/records/${id}/void`, {
        method: "POST",
        body: JSON.stringify({ reason: "Owner correction" }),
      });
      await refresh();
    } catch (e) {
      setError(e.message);
    }
  };

  const moneyCard = (label, value) => (
    <div className="metric">
      <span>{label}</span>
      <strong>{rupee(value)}</strong>
    </div>
  );

  if (!user) {
    return (
      <main className="auth">
        <form className="panel" onSubmit={sign}>
          <div className="logo">भट्ठा हिसाब</div>
          <h1>{setup ? "Create owner account" : "Sign in"}</h1>
          <p>One shared account for your brickfield</p>

          <label>
            Name
            <input name="name" required autoComplete="username" />
          </label>

          {setup && (
            <label>
              Business name
              <input name="businessName" placeholder="My Brickfield" />
            </label>
          )}

          <label>
            4–6 digit PIN
            <input
              name="pin"
              type="password"
              minLength="4"
              maxLength="6"
              pattern="[0-9]{4,6}"
              required
              inputMode="numeric"
            />
          </label>

          <button className="primary">
            {setup ? "Create account" : "Login"}
          </button>

          {error && <p className="error">{error}</p>}
        </form>
      </main>
    );
  }

  const nav = [
    "home",
    "parties",
    "sales",
    "payments",
    "expenses",
    "holders",
    "wages",
    "tractors",
    "reports",
    "settings",
  ];

  const names = {
    home: t.home,
    parties: t.parties,
    sales: t.sales,
    payments: t.payments,
    expenses: t.expenses,
    holders: t.holders,
    wages: t.wages,
    tractors: t.tractors,
    reports: t.reports,
    settings: t.settings,
  };

  const formFields = {
    party: [
      ["name", "text", "Party name"],
      ["partyType", "select", "Party type", ["customer", "dealer"]],
      ["openingDue", "number", "Old outstanding"],
    ],
    sale: [
      ["date", "date", t.date],
      ["customerName", "text", "Customer name"],
      ["brickType", "select", "Brick type", ["Awaal", "Doem", "Teem"]],
      ["quantity", "number", t.quantity],
      ["rate", "number", t.rate],
      ["deliveryCharge", "number", t.delivery],
      ["paidAmount", "number", "जमा राशि / Paid amount"],
      ["paidMode", "select", "Payment mode", ["cash", "online"]],
      ["tractorName", "text", t.tractor],
      ["note", "text", "Note"],
    ],
    payment: [
      ["date", "date", t.date],
      ["partyId", "select", t.party, parties.map((p) => [p._id, p.data.name])],
      [
        "paymentType",
        "select",
        "Payment type",
        ["payment", "advance", "advance-adjustment"],
      ],
      ["amount", "number", t.amount],
      ["mode", "select", "Mode", ["cash", "online"]],
      ["paidBy", "text", "Received from / reference"],
    ],
    expense: [
      ["date", "date", t.date],
      [
        "category",
        "select",
        "Expense category",
        ["Bhusa", "Soil", "Fuel", "Diesel", "Coal", "Repair", "Other"],
      ],
      ["amount", "number", t.amount],
      ["paidTo", "text", "Paid to"],
      ["status", "select", t.status, ["paid", "unpaid"]],
      ["mode", "select", "Mode", ["cash", "online"]],
      ["note", "text", "Note"],
    ],
    holder: [["name", "text", t.name]],
    "holder-tx": [
      ["date", "date", t.date],
      ["personName", "text", t.name],
      ["type", "select", "Transaction", ["give", "return", "spent"]],
      ["amount", "number", t.amount],
      ["mode", "select", "Mode", ["cash", "online"]],
      ["category", "text", "Expense category"],
    ],
    tractor: [
      ["name", "text", "Tractor name / registration"],
      ["driverName", "text", "Assigned driver"],
    ],
    driver: [
      ["name", "text", "Driver name"],
      ["monthlySalary", "number", "Monthly salary"],
    ],
    delivery: [
      ["date", "date", t.date],
      ["partyId", "select", t.party, parties.map((p) => [p._id, p.data.name])],
      ["tractorName", "text", t.tractor],
      ["driverName", "text", "Driver"],
      ["location", "text", "Delivery location"],
      ["quantity", "number", t.quantity],
      ["charge", "number", "Transport charge"],
      ["paidAmount", "number", "Amount customer paid"],
      ["paidMode", "select", "Payment mode", ["cash", "online"]],
    ],
    wage: [
      ["date", "date", t.date],
      ["workerName", "text", "Worker name"],
      [
        "wageType",
        "select",
        "Wage type",
        ["fixed-weekly", "per-1000", "work-based"],
      ],
      ["quantity", "number", "Bricks / work quantity"],
      ["rate", "number", "Total wage amount owed"],
    ],
    "wage-payment": [
      ["date", "date", t.date],
      ["workerName", "text", "Worker name"],
      ["amount", "number", t.amount],
      ["mode", "select", "Mode", ["cash", "online"]],
    ],
  };

  const addButtons =
    tab === "parties"
      ? [["party", "Add party"]]
      : tab === "sales"
      ? [["sale", "Add sale"]]
      : tab === "payments"
      ? [["payment", "Record payment / advance"]]
      : tab === "expenses"
      ? [["expense", "Add expense"]]
      : tab === "holders"
      ? [
          ["holder", "Add person"],
          ["holder-tx", "Record money movement"],
        ]
      : tab === "wages"
      ? [
          ["wage", "Add wage"],
          ["wage-payment", "Pay wages"],
        ]
      : tab === "tractors"
      ? [
          ["tractor", "Add tractor"],
          ["driver", "Add driver"],
          ["delivery", "Record delivery"],
        ]
      : [];

  const table = (heads, rows) => (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>{heads.map((h) => <th key={h}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.length ? (
            rows
          ) : (
            <tr>
              <td colSpan={heads.length} className="empty">
                {t.noData}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );

  const rows = records.filter((r) =>
    (
      {
        parties: ["party"],
        sales: ["sale"],
        payments: ["payment"],
        expenses: ["expense"],
        holders: ["holder", "holder-tx"],
        wages: ["wage", "wage-payment"],
        tractors: ["tractor", "driver", "delivery"],
      }[tab] || []
    ).includes(r.kind)
  );

  const voidButton = (r) =>
    user.role === "owner" && !r.voided ? (
      <button onClick={() => voidRecord(r._id)}>Void</button>
    ) : null;

  return (
    <div className="app">
      <header>
        <div>
          <b>भट्ठा हिसाब</b>
          <small>
            {user.name} · {user.role}
          </small>
        </div>

        <div className="head-actions">
          <select value={lang} onChange={(e) => setLang(e.target.value)}>
            <option value="hi">हिंदी</option>
            <option value="en">English</option>
          </select>

          <button
            onClick={() => {
              localStorage.removeItem("bh_token");
              setUser(null);
            }}
          >
            {t.logout}
          </button>
        </div>
      </header>

      <nav>
        {nav.map((n) => (
          <button
            className={tab === n ? "active" : ""}
            key={n}
            onClick={() => setTab(n)}
          >
            {names[n]}
          </button>
        ))}
      </nav>

      <main>
        {error && (
          <div className="error-banner" onClick={() => setError("")}>
            {error} ×
          </div>
        )}

        {tab === "home" && (
          <>
            <h1>{t.home}</h1>
            <p className="muted">Daily sales · {dash?.date}</p>

            <div className="metrics">
              {(dash?.types || []).map((x) => (
                <div className="metric" key={x.type}>
                  <span>{x.type} sold</span>
                  <strong>{Number(x.quantity).toLocaleString("en-IN")}</strong>
                  <small>{rupee(x.amount)}</small>
                </div>
              ))}
            </div>

            <div className="metrics">
              {moneyCard("Today's total sales", dash?.totalSales)}
              {moneyCard(t.due, dash?.outstanding)}
              {moneyCard(t.advance, dash?.advances)}
              {moneyCard("Unpaid expenses", dash?.unpaidExpenses)}
            </div>

            <h2>Recent entries</h2>

            {table(
              ["Date", "Entry", "Details", "Amount"],
              records.slice(0, 12).map((r) => (
                <tr key={r._id}>
                  <td>{r.date}</td>
                  <td>{r.kind}</td>
                  <td>
                    {r.data.name ||
                      r.data.partyName ||
                      r.data.category ||
                      r.data.workerName ||
                      r.data.brickType ||
                      ""}
                  </td>
                  <td>
                    {rupee(
                      r.data.amount || r.data.total || r.data.brickAmount
                    )}
                  </td>
                </tr>
              ))
            )}
          </>
        )}

        {tab === "parties" && (
          <>
            <h1>{t.parties}</h1>

            <div className="actions">
              {addButtons.map(([k, l]) => (
                <button
                  className="primary"
                  onClick={() => open(k, l)}
                  key={k}
                >
                  {t.add} {l}
                </button>
              ))}
            </div>

            {table(
              ["Name", "Kind", "Opening due", "Open ledger"],
              parties.map((p) => (
                <tr key={p._id}>
                  <td>{p.data.name}</td>
                  <td>{p.data.partyType}</td>
                  <td>{rupee(p.data.openingDue)}</td>
                  <td>
                    <button
                      onClick={async () => {
                        const l = await api("/ledger/" + p._id);

                        alert(
                          `${p.data.name}\nDue: ${rupee(l.due)}\nAdvance: ${rupee(
                            l.advance
                          )}\nSales: ${rupee(l.totalSales)}\nPayments: ${rupee(
                            l.totalPayments
                          )}\n\n` +
                            l.charges
                              .map((c) => {
                                const remaining = Math.max(
                                  0,
                                  Number(c.amount || 0) - Number(c.paid || 0)
                                );
                                const paid = Number(c.paid || 0);
                                const status =
                                  remaining <= 0
                                    ? "Paid"
                                    : paid > 0
                                    ? "Partially Paid"
                                    : "Unpaid";

                                return `${c.date} ${c.label}: ${status} | Paid ${rupee(
                                  paid
                                )} | Due ${rupee(remaining)}`;
                              })
                              .join("\n")
                        );
                      }}
                    >
                      View ledger
                    </button>
                  </td>
                </tr>
              ))
            )}
          </>
        )}

        {[
          "sales",
          "payments",
          "expenses",
          "holders",
          "wages",
          "tractors",
        ].includes(tab) && (
          <>
            <h1>{names[tab]}</h1>

            <div className="actions">
              {addButtons.map(([k, l]) => (
                <button
                  className="primary"
                  onClick={() => open(k, l)}
                  key={k}
                >
                  {t.add} {l}
                </button>
              ))}
            </div>

            {tab === "sales" &&
              table(
                [
                  "Date",
                  "Type",
                  "Customer Name",
                  "Total",
                  "Paid",
                  "Remaining",
                  "Status",
                  "",
                ],
                rows.map((r) => {
                  const ledger = ledgerByParty[String(r.data.partyId)];
                  const saleCharges =
                    ledger?.charges.filter(
                      (c) => String(c.source) === String(r._id)
                    ) || [];

                  const total = Number(r.data.total || 0);
                  const paid = saleCharges.reduce(
                    (sum, c) => sum + Number(c.paid || 0),
                    0
                  );
                  const remaining = Math.max(0, total - paid);
                  const status =
                    remaining <= 0
                      ? "Paid"
                      : paid > 0
                      ? "Partially Paid"
                      : "Unpaid";

                  return (
                    <tr key={r._id} className={r.voided ? "void" : ""}>
                      <td>{r.date}</td>
                      <td>{r.kind}</td>
                      <td>
                        {r.data.partyName || partyName(r.data.partyId) || "—"}
                      </td>
                      <td>{rupee(total)}</td>
                      <td>{rupee(paid)}</td>
                      <td>{rupee(remaining)}</td>
                      <td>{status}</td>
                      <td>{voidButton(r)}</td>
                    </tr>
                  );
                })
              )}

            {tab === "wages" &&
              table(
                [
                  "Date",
                  "Type",
                  "Labour Name",
                  "Wage Details",
                  "Amount",
                  "Paid",
                  "Due / Status",
                  "",
                ],
                rows.map((r) => {
                  const wage = r.kind === "wage" ? wageBalances[r._id] : null;
                  const owed = wage?.owed ?? Number(r.data.amount || 0);
                  const paid = wage?.paid ?? 0;
                  const due = Math.max(0, owed - paid);

                  const status =
                    r.kind === "wage-payment"
                      ? "Payment recorded"
                      : due <= 0
                      ? "Paid"
                      : paid > 0
                      ? "Partially paid"
                      : "Unpaid";

                  return (
                    <tr key={r._id} className={r.voided ? "void" : ""}>
                      <td>{r.date}</td>
                      <td>{r.kind}</td>
                      <td>{r.data.workerName || "—"}</td>
                      <td>
                        {r.data.wageType || ""}
                        {r.data.quantity != null
                          ? ` · Quantity: ${r.data.quantity}`
                          : ""}
                        {r.data.rate != null
                          ? ` · Wage owed: ${rupee(r.data.rate)}`
                          : ""}
                        {r.data.mode ? ` · ${r.data.mode}` : ""}
                      </td>
                      <td>
                        {rupee(r.kind === "wage" ? owed : r.data.amount)}
                      </td>
                      <td>{r.kind === "wage" ? rupee(paid) : "—"}</td>
                      <td>
                        {r.kind === "wage"
                          ? `${rupee(due)} · ${status}`
                          : status}
                      </td>
                      <td>{voidButton(r)}</td>
                    </tr>
                  );
                })
              )}

            {tab === "tractors" &&
              table(
                [
                  "Date",
                  "Party",
                  "Tractor",
                  "Driver",
                  "Delivery Location",
                  "Quantity",
                  "Transport Charge",
                  "Paid",
                  "Due",
                  "Status",
                  "",
                ],
                rows.map((r) => {
                  const ledger = ledgerByParty[String(r.data.partyId)];
                  const deliveryCharge =
                    r.kind === "delivery"
                      ? ledger?.charges.find(
                          (c) => String(c.source) === String(r._id)
                        )
                      : null;

                  const charge = Number(r.data.charge || 0);
                  const paid = Number(deliveryCharge?.paid || 0);
                  const remaining = Math.max(0, charge - paid);

                  const status =
                    r.kind !== "delivery"
                      ? "—"
                      : remaining <= 0
                      ? "Paid"
                      : paid > 0
                      ? "Partially Paid"
                      : "Unpaid";

                  return (
                    <tr key={r._id} className={r.voided ? "void" : ""}>
                      <td>{r.date || "—"}</td>
                      <td>
                        {r.data.partyName || partyName(r.data.partyId) || "—"}
                      </td>
                      <td>
                        {r.data.tractorName ||
                          (r.kind === "tractor" ? r.data.name : "—") ||
                          "—"}
                      </td>
                      <td>
                        {r.data.driverName ||
                          (r.kind === "driver" ? r.data.name : "—") ||
                          "—"}
                      </td>
                      <td>{r.data.location || "—"}</td>
                      <td>{r.data.quantity ?? "—"}</td>
                      <td>{r.kind === "delivery" ? rupee(charge) : "—"}</td>
                      <td>{r.kind === "delivery" ? rupee(paid) : "—"}</td>
                      <td>{r.kind === "delivery" ? rupee(remaining) : "—"}</td>
                      <td>{r.voided ? "VOID" : status}</td>
                      <td>{voidButton(r)}</td>
                    </tr>
                  );
                })
              )}

            {!["sales", "wages", "tractors"].includes(tab) &&
              table(
                ["Date", "Type", "Details", "Amount", "Status", ""],
                rows.map((r) => (
                  <tr key={r._id} className={r.voided ? "void" : ""}>
                    <td>{r.date}</td>
                    <td>{r.kind}</td>
                    <td>
                      {r.data.name ||
                        r.data.personName ||
                        r.data.partyName ||
                        partyName(r.data.partyId) ||
                        r.data.category ||
                        r.data.workerName ||
                        r.data.brickType ||
                        r.data.tractorName ||
                        ""}
                    </td>
                    <td>
                      {rupee(
                        r.data.amount ||
                          r.data.total ||
                          r.data.brickAmount ||
                          r.data.charge
                      )}
                    </td>
                    <td>{r.voided ? "VOID" : r.data.status || ""}</td>
                    <td>{voidButton(r)}</td>
                  </tr>
                ))
              )}
          </>
        )}

        {tab === "reports" && <Reports />}

        {tab === "settings" && (
          <>
            <h1>{t.settings}</h1>
            <p>
              Signed in as {user.name} ({user.role}). All entries are stored
              centrally in MongoDB and shared across logged-in devices.
            </p>

            <button
              onClick={async () => {
                const b = await api("/backup");
                const blob = new Blob([JSON.stringify(b, null, 2)], {
                  type: "application/json",
                });
                const a = document.createElement("a");
                a.href = URL.createObjectURL(blob);
                a.download = "bhatta-hisab-backup.json";
                a.click();
              }}
            >
              Download full backup
            </button>

            {user.role === "owner" && (
              <button
                onClick={async () => {
                  const name = prompt("Accountant name");
                  const pin = prompt("Temporary 4–6 digit PIN");

                  if (name && pin) {
                    await api("/users", {
                      method: "POST",
                      body: JSON.stringify({ name, pin }),
                    });
                    alert("Accountant added");
                  }
                }}
              >
                Add accountant
              </button>
            )}
          </>
        )}
      </main>

      {modal && (
        <div className="overlay">
          <form className="dialog" onSubmit={submit}>
            <h2>{modal.title}</h2>

            {(formFields[modal.kind] || []).map(([key, type, label, opts]) => (
              <label key={key}>
                {label}

                {type === "select" ? (
                  <select name={key} required>
                    {(opts || []).map((o) =>
                      Array.isArray(o) ? (
                        <option key={o[0]} value={o[0]}>
                          {o[1]}
                        </option>
                      ) : (
                        <option key={o}>{o}</option>
                      )
                    )}
                  </select>
                ) : (
                  <input
                    name={key}
                    type={type}
                    required={
                      ![
                        "note",
                        "tractorName",
                        "paidTo",
                        "paidBy",
                        "category",
                        "driverName",
                        "location",
                        "paidAmount",
                      ].includes(key)
                    }
                    defaultValue={
                      type === "date"
                        ? today()
                        : ["deliveryCharge", "paidAmount"].includes(key)
                        ? "0"
                        : ""
                    }
                    step={type === "number" ? "0.01" : undefined}
                  />
                )}
              </label>
            ))}

            <div className="actions">
              <button className="primary" disabled={busy}>
                {busy ? "Saving…" : t.save}
              </button>
              <button type="button" onClick={() => setModal(null)}>
                {t.cancel}
              </button>
            </div>

            {error && <p className="error">{error}</p>}
          </form>
        </div>
      )}
    </div>
  );
}

function Reports() {
  const [from, setFrom] = useState("2027-04-01");
  const [to, setTo] = useState(today());
  const [r, setR] = useState(null);

  const run = () =>
    api(`/reports/summary?from=${from}&to=${to}`).then(setR);

  return (
    <>
      <h1>Reports</h1>

      <div className="filters">
        <label>
          From
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>

        <label>
          To
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>

        <button onClick={run}>Generate</button>
      </div>

      {r && (
        <div className="metrics">
          {Object.entries(r)
            .filter(([k]) => !["from", "to"].includes(k))
            .map(([k, v]) => (
              <div className="metric" key={k}>
                <span>{k}</span>
                <strong>{rupee(v)}</strong>
              </div>
            ))}
        </div>
      )}
    </>
  );
}

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () =>
    navigator.serviceWorker.register("/sw.js").catch(() => {})
  );
}

createRoot(document.getElementById("root")).render(<App />);
