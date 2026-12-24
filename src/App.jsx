import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  LayoutDashboard,
  BookOpen,
  Users,
  TrendingUp,
  ShoppingCart,
  Wallet,
  ClipboardList,
  Flame,
  Boxes,
  Truck,
  UserCheck,
  Receipt,
  BellRing,
  BarChart3,
  Settings,
  Plus,
  Search,
  LogOut,
  Menu,
  X,
  Edit3,
  Printer,
  Download,
  MessageCircle,
  Phone,
  CheckCircle2,
  AlertTriangle,
  ArrowLeftRight,
  Copy,
  Eye,
  CalendarRange,
} from "lucide-react";
import { api, downloadVisualBackupFile, exportCsv, exportExcelHtml, num, rupee, today } from "./api.js";
import { labels } from "./i18n.js";
import RecordModal from "./components/RecordModal.jsx";
import PartyLedgerDrawer from "./components/PartyLedgerDrawer.jsx";
import PrintBillModal from "./components/PrintBillModal.jsx";
import KpiDetailModal from "./components/KpiDetailModal.jsx";
import TractorKhaataDrawer from "./components/TractorKhaataDrawer.jsx";
import LabourLedgerDrawer from "./components/LabourLedgerDrawer.jsx";

const NAV_GROUPS = [
  {
    title: "Core Hisab",
    items: [
      ["home", LayoutDashboard],
      ["daybook", BookOpen],
      ["period", CalendarRange],
      ["parties", Users],
      ["sales", TrendingUp],
      ["purchases", ShoppingCart],
      ["payments", Wallet],
    ],
  },
  {
    title: "Kiln & Yard Ops",
    items: [
      ["raseed", ClipboardList],
      ["jalai", Flame],
      ["stock", Boxes],
      ["tractors", Truck],
      ["wages", UserCheck],
      ["expenses", Receipt],
    ],
  },
  {
    title: "CRM, Insights & Admin",
    items: [
      ["crm", BellRing],
      ["reports", BarChart3],
      ["settings", Settings],
    ],
  },
];

export default function App() {
  const [user, setUser] = useState(null);
  const [setupNeeded, setSetupNeeded] = useState(false);
  const [lang, setLang] = useState("hi");
  const [tab, setTab] = useState("home");
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [company, setCompany] = useState(null);
  const [companies, setCompanies] = useState([]);
  const [records, setRecords] = useState([]);
  const [summary, setSummary] = useState(null);
  const [selectedDate, setSelectedDate] = useState(today());
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [dbWarning, setDbWarning] = useState(false);
  const [backupBannerDismissed, setBackupBannerDismissed] = useState(false);

  const [modal, setModal] = useState(null);
  const [kpiModal, setKpiModal] = useState(null);
  const [activeParty, setActiveParty] = useState(null);
  const [activeTractor, setActiveTractor] = useState(null);
  const [activeLabour, setActiveLabour] = useState(null);
  const [printBill, setPrintBill] = useState(null);
  const [mediaPreview, setMediaPreview] = useState("");

  // Sub-filters
  const [partyFilter, setPartyFilter] = useState("all");
  const [partySearch, setPartySearch] = useState("");
  const [saleStatusFilter, setSaleStatusFilter] = useState("all");
  const [salesFrom, setSalesFrom] = useState("");
  const [salesTo, setSalesTo] = useState("");
  const [expFrom, setExpFrom] = useState("");
  const [expTo, setExpTo] = useState("");
  const [daybookModeFilter, setDaybookModeFilter] = useState("all");
  const [raseedFilter, setRaseedFilter] = useState("pather");
  const [tractorTab, setTractorTab] = useState("khaata");
  const [wageTab, setWageTab] = useState("wages");
  const [stockTab, setStockTab] = useState("matrix");
  const [reportTab, setReportTab] = useState("pnl");
  const [crmTab, setCrmTab] = useState("leads");

  const t = labels[lang] || labels.en;

  const loadWorkspace = useCallback(
    async (dateOverride) => {
      const targetDate = dateOverride || selectedDate;
      const ws = await api(`/workspace?date=${encodeURIComponent(targetDate)}`);
      setCompany(ws.company);
      setCompanies(ws.companies || []);
      setRecords(ws.records || []);
      setSummary(ws.summary);
      if (ws.company?._id) {
        localStorage.setItem("bh_company_id", String(ws.company._id));
      }
    },
    [selectedDate]
  );

  const boot = useCallback(async () => {
    try {
      const me = await api("/me");
      setUser(me);
      await loadWorkspace();
    } catch {
      localStorage.removeItem("bh_token");
      setUser(null);
    }
  }, [loadWorkspace]);

  useEffect(() => {
    api("/setup-status")
      .then((s) => {
        setSetupNeeded(!s.setup);
        setDbWarning(Boolean(s.ephemeralWarning));
      })
      .catch(() => {});
    if (localStorage.getItem("bh_token")) boot();
  }, [boot]);

  useEffect(() => {
    if (user) {
      loadWorkspace(selectedDate).catch((e) => setError(e.message));
    }
  }, [selectedDate, user, loadWorkspace]);

  // Real-time SSE listener: editing anywhere (or on another device/tab) syncs everywhere
  useEffect(() => {
    if (!user) return;
    const token = localStorage.getItem("bh_token");
    if (!token) return;
    const es = new EventSource(`/api/events?token=${encodeURIComponent(token)}`);
    es.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data || "{}");
        if (msg.reason) {
          loadWorkspace(selectedDate).catch(() => {});
        }
      } catch {}
    };
    return () => es.close();
  }, [user, selectedDate, loadWorkspace]);

  const signSubmit = async (e) => {
    e.preventDefault();
    setError("");
    const f = new FormData(e.currentTarget);
    try {
      const res = await api(setupNeeded ? "/setup" : "/login", {
        method: "POST",
        body: JSON.stringify({
          name: f.get("name"),
          pin: f.get("pin"),
          businessName: f.get("businessName"),
          openingCash: Number(f.get("openingCash") || 0),
          openingOnline: Number(f.get("openingOnline") || 0),
          language: lang,
        }),
      });
      localStorage.setItem("bh_token", res.token);
      if (res.company?._id) localStorage.setItem("bh_company_id", String(res.company._id));
      setSetupNeeded(false);
      await boot();
    } catch (ex) {
      setError(ex.message);
    }
  };

  const openCreate = (kind, title, prefill = {}) =>
    setModal({ kind, title, prefill });

  const openEdit = (record, titleOverride) => {
    setModal({
      kind: record.kind,
      title: titleOverride || record.kind.toUpperCase(),
      record,
    });
  };

  const switchCompany = async (id) => {
    localStorage.setItem("bh_company_id", id);
    await loadWorkspace();
  };

  const liveRecords = useMemo(() => records.filter((r) => !r.voided), [records]);

  const matchesSearch = useCallback(
    (r) => {
      const q = search.trim().toLowerCase();
      if (!q) return true;
      const d = r.data || {};
      return [
        r.serialNo,
        r.date,
        r.kind,
        d.name,
        d.partyName,
        d.itemName,
        d.brickType,
        d.workerName,
        d.personName,
        d.category,
        d.tractorName,
        d.driverName,
        d.batchName,
        d.note,
        d.title,
        d.location,
        d.address,
        d.phone,
        d.partyType,
        d.supplierName,
        d.notes,
        d.gstin,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    },
    [search]
  );

  // Lookup party ledger map from summary
  const ledgerByParty = useMemo(() => {
    const m = {};
    for (const l of summary?.partyLedgers || []) m[String(l.partyId)] = l;
    return m;
  }, [summary]);

  // Check module permissions
  const canAccessTab = (key) => {
    if (!user || user.role === "owner") return true;
    const perms = user.permissions || ["*"];
    return perms.includes("*") || perms.includes(key);
  };

  const monthlyBackupDue = useMemo(() => {
    if (!user || user.role !== "owner" || backupBannerDismissed) return false;
    if (company?.autoBackupMonthly === false) return false;
    if (!records.length) return false;
    if (!company?.lastBackupAt) return true;
    const msSince = Date.now() - new Date(company.lastBackupAt).getTime();
    return Number.isNaN(msSince) || msSince >= 30 * 24 * 60 * 60 * 1000;
  }, [user, company, records.length, backupBannerDismissed]);

  if (!user) {
    return (
      <main className="auth-shell">
        <form className="auth-card" onSubmit={signSubmit}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div className="brand-mark">
              <div className="brand-icon">भ</div>
              <span>BrickField Hisab · भट्ठा हिसाब</span>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setLang(lang === "hi" ? "en" : "hi")}
            >
              {lang === "hi" ? "English" : "हिंदी"}
            </button>
          </div>

          <h1>{setupNeeded ? "Setup Your Brickfield" : "Sign In"}</h1>
          <p>
            {setupNeeded
              ? "Personal Brickfield & Kiln ERP — All features unlocked"
              : "Enter your name and 4–6 digit PIN"}
          </p>

          <label>
            {setupNeeded ? "Owner Name *" : "User Name *"}
            <input name="name" required placeholder="e.g. Dipanshu" autoComplete="username" />
          </label>

          {setupNeeded && (
            <>
              <label>
                Brickfield / Company Name
                <input name="businessName" placeholder="e.g. Maa Brick Field" />
              </label>
              <div className="auth-row">
                <label>
                  Opening Cash (₹)
                  <input name="openingCash" type="number" defaultValue="0" />
                </label>
                <label>
                  Opening Bank/Online (₹)
                  <input name="openingOnline" type="number" defaultValue="0" />
                </label>
              </div>
            </>
          )}

          <label>
            4–6 Digit PIN *
            <input
              name="pin"
              type="password"
              minLength="4"
              maxLength="6"
              pattern="[0-9]{4,6}"
              inputMode="numeric"
              required
              placeholder="••••"
            />
          </label>

          <button className="btn btn-primary" style={{ width: "100%", marginTop: 14, padding: 12 }}>
            {setupNeeded ? "Create Workspace & Start" : "Unlock Workspace"}
          </button>

          {error && <p style={{ color: "#f87171", marginTop: 12, fontSize: 13 }}>{error}</p>}
        </form>
      </main>
    );
  }

  const parties = liveRecords.filter((r) => r.kind === "party");
  const sales = records.filter((r) => r.kind === "sale").filter(matchesSearch);
  const purchases = records.filter((r) => r.kind === "purchase").filter(matchesSearch);
  const payments = records.filter((r) => r.kind === "payment").filter(matchesSearch);
  const raseeds = records.filter((r) => r.kind === "raseed").filter(matchesSearch);
  const jalais = records.filter((r) => r.kind === "jalai").filter(matchesSearch);
  const gedaTrips = records
    .filter(
      (r) =>
        ["geda", "delivery"].includes(r.kind) ||
        (r.kind === "sale" && (r.data.tractorId || Number(r.data.deliveryCharge || 0) > 0))
    )
    .filter(matchesSearch);
  const tractors = liveRecords.filter((r) => r.kind === "tractor");
  const tractorPayments = records.filter((r) => r.kind === "tractor-payment").filter(matchesSearch);
  const drivers = liveRecords.filter((r) => r.kind === "driver");
  const workers = liveRecords.filter((r) => r.kind === "worker");
  const leads = liveRecords.filter((r) => r.kind === "lead").filter(matchesSearch);
  const reminders = liveRecords.filter((r) => r.kind === "reminder").filter(matchesSearch);

  // Expenses includes direct expenses AND holder-tx 'spent' (payments to labour/tractor/holders only reduce Cash/Bank & their Khaata, not Kharcha)
  const expensesList = records
    .filter(
      (r) =>
        r.kind === "expense" ||
        (r.kind === "holder-tx" && r.data.type === "spent")
    )
    .filter(matchesSearch);

  return (
    <div className="shell">
      {/* Dark Sidebar */}
      <aside className={`sidebar ${sidebarOpen ? "open" : ""}`}>
        <div className="sidebar-head">
          <div className="brand-mark">
            <div className="brand-icon">भ</div>
            <div>
              <div style={{ fontSize: 15.5, lineHeight: 1.1 }}>{t.appName}</div>
              <div style={{ fontSize: 10.5, color: "#94a3b8", fontWeight: 500 }}>{t.appSub}</div>
            </div>
          </div>
          <span className="live-pill">
            <span className="live-dot" />
            LIVE
          </span>
        </div>

        <div className="company-box">
          <label>Active Site / Financial Year</label>
          <select
            value={company?._id || ""}
            onChange={(e) => switchCompany(e.target.value)}
          >
            {companies.map((c) => (
              <option key={c._id} value={c._id}>
                {c.businessName} ({c.activeFinancialYear || "2026-27"})
              </option>
            ))}
          </select>
        </div>

        {NAV_GROUPS.map((grp) => (
          <div key={grp.title}>
            <div className="nav-group-label">{grp.title}</div>
            {grp.items
              .filter(([key]) => canAccessTab(key))
              .map(([key, Icon]) => (
                <button
                  key={key}
                  className={`nav-item ${tab === key ? "active" : ""}`}
                  onClick={() => {
                    setTab(key);
                    setSidebarOpen(false);
                  }}
                >
                  <Icon size={16} />
                  <span>{t[key]}</span>
                </button>
              ))}
          </div>
        ))}

        <div className="sidebar-foot">
          <div style={{ fontSize: 12, color: "#94a3b8", padding: "0 8px" }}>
            {user.name} · <b>{t[user.role] || user.role}</b>
            {user.readOnly ? " (Read-Only)" : ""}
          </div>
          <button
            className="nav-item"
            onClick={() => {
              localStorage.removeItem("bh_token");
              setUser(null);
            }}
          >
            <LogOut size={16} />
            <span>{t.logout}</span>
          </button>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="workspace">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="btn btn-sm mobile-menu-btn"
              onClick={() => setSidebarOpen((v) => !v)}
            >
              {sidebarOpen ? <X size={16} /> : <Menu size={16} />}
            </button>
            <div className="search-box">
              <Search size={15} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.searchPlaceholder}
              />
            </div>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              style={{
                padding: "7px 10px",
                border: "1px solid #e2e8f0",
                borderRadius: 10,
                background: "#f8fafc",
                fontSize: 13,
              }}
            />
          </div>

          <div className="topbar-right">
            {!user.readOnly && (
              <>
                <button
                  className="btn btn-sm btn-primary"
                  onClick={() => openCreate("sale", "New Sale Bill")}
                >
                  <Plus size={14} /> Sale
                </button>
                <button
                  className="btn btn-sm"
                  onClick={() => openCreate("payment", "Record Receipt / Payment")}
                >
                  <Plus size={14} /> Payment
                </button>
                <button
                  className="btn btn-sm"
                  onClick={() => openCreate("raseed", "New Raseed / Pather")}
                >
                  <Plus size={14} /> Raseed
                </button>
              </>
            )}
            <button
              className="btn btn-sm"
              onClick={() => setLang(lang === "hi" ? "en" : "hi")}
            >
              {lang === "hi" ? "EN" : "हिं"}
            </button>
          </div>
        </header>

        <main className="content">
          {dbWarning && (
            <div className="error-banner" style={{ background: "#fffbeb", color: "#92400e", borderColor: "#fde68a" }}>
              <span>
                Storage Warning: Running on temporary server disk (`dbMode: local`). Set `MONGODB_URI` in Render Environment variables so your data is permanently saved across restarts.
              </span>
            </div>
          )}
          {monthlyBackupDue && (
            <div
              className="error-banner"
              style={{
                background: "#eff6ff",
                color: "#1e3a8a",
                borderColor: "#bfdbfe",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 10,
                flexWrap: "wrap",
              }}
            >
              <span>
                <b>Monthly Backup Due:</b>{" "}
                {company?.lastBackupAt
                  ? `Last backup was on ${String(company.lastBackupAt).slice(0, 10)}.`
                  : "No backup downloaded yet."}{" "}
                Save a full App-View backup (.html) so you can view & restore all data offline.
              </span>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <button
                  className="btn btn-primary btn-sm"
                  onClick={async () => {
                    try {
                      await downloadVisualBackupFile(`brickfield-hisab-backup-${today()}.html`);
                      await loadWorkspace();
                    } catch (err) {
                      setError(err.message);
                    }
                  }}
                >
                  <Download size={13} /> Download Monthly Backup (.html)
                </button>
                <button
                  className="btn btn-sm"
                  onClick={() => setBackupBannerDismissed(true)}
                  title="Remind me next session"
                >
                  Later
                </button>
              </div>
            </div>
          )}
          {error && (
            <div className="error-banner" onClick={() => setError("")}>
              <span>{error}</span>
              <span>×</span>
            </div>
          )}

          {/* 1. HOME & ANALYTICS */}
          {tab === "home" && (
            <HomeView
              t={t}
              summary={summary}
              liveRecords={liveRecords}
              selectedDate={selectedDate}
              onSelectDate={setSelectedDate}
              onOpenKpi={setKpiModal}
              onEdit={openEdit}
              onNavigate={setTab}
              onQuickCreate={openCreate}
            />
          )}

          {/* 2. DAY BOOK & WHATSAPP SUMMARY */}
          {tab === "daybook" && (
            <DayBookView
              t={t}
              company={company}
              summary={summary}
              records={records}
              selectedDate={selectedDate}
              modeFilter={daybookModeFilter}
              setModeFilter={setDaybookModeFilter}
              onEdit={openEdit}
              onQuickCreate={openCreate}
              onPreviewMedia={setMediaPreview}
            />
          )}

          {/* 2B. PERIOD REGISTER (FROM - TO) */}
          {tab === "period" && (
            <PeriodView
              t={t}
              company={company}
              records={records}
              ledgerByParty={ledgerByParty}
              user={user}
              onEdit={openEdit}
              onPrint={setPrintBill}
              onPreviewMedia={setMediaPreview}
            />
          )}

          {/* 3. KHATA & LEDGER */}
          {tab === "parties" && (() => {
            const pq = (partySearch || search).trim().toLowerCase();
            const partyMatches = (p) => {
              if (!pq) return true;
              const d = p.data || {};
              return [
                d.name,
                d.phone,
                d.partyType,
                d.address,
                d.location,
                d.note,
                d.notes,
                d.gstin,
              ]
                .filter(Boolean)
                .some((v) => String(v).toLowerCase().includes(pq));
            };
            const partyRank = (p) => {
              if (!pq) return 0;
              const name = String(p.data?.name || "").toLowerCase();
              if (name.startsWith(pq)) return 0;
              if (name.split(/\s+/).some((w) => w.startsWith(pq))) return 1;
              if (name.includes(pq)) return 2;
              return 3;
            };
            const highlightText = (text) => {
              const s = String(text || "");
              if (!pq) return s;
              const idx = s.toLowerCase().indexOf(pq);
              if (idx === -1) return s;
              return (
                <>
                  {s.slice(0, idx)}
                  <mark style={{ background: "#fef08a", color: "#0f172a", padding: "0 1px", borderRadius: 3 }}>
                    {s.slice(idx, idx + pq.length)}
                  </mark>
                  {s.slice(idx + pq.length)}
                </>
              );
            };
            const visibleParties = parties
              .filter((p) => partyFilter === "all" || p.data.partyType === partyFilter)
              .filter(partyMatches)
              .sort((a, b) =>
                pq
                  ? partyRank(a) - partyRank(b) ||
                    String(a.data?.name || "").localeCompare(String(b.data?.name || ""))
                  : 0
              );

            const linkedSalesBySupplier = {};
            for (const s of liveRecords.filter((r) => r.kind === "sale")) {
              const sid = s.data.supplierId ? String(s.data.supplierId) : "";
              const sNameKey = String(s.data.supplierName || "").trim().toLowerCase();
              const matchedParty = sid
                ? parties.find((p) => String(p._id) === sid)
                : sNameKey
                ? parties.find((p) => p.data.name.trim().toLowerCase() === sNameKey)
                : null;
              if (!matchedParty) continue;
              const pidKey = String(matchedParty._id);
              const custLedger = ledgerByParty[String(s.data.partyId)];
              const ch = custLedger?.charges?.filter((c) => String(c.source) === String(s._id)) || [];
              const total = Number(s.data.total || 0);
              const paid = ch.reduce((sum, c) => sum + Number(c.paid || 0), 0);
              const remaining = Math.max(0, total - paid);
              if (!linkedSalesBySupplier[pidKey]) {
                linkedSalesBySupplier[pidKey] = { count: 0, total: 0, paid: 0, remaining: 0 };
              }
              linkedSalesBySupplier[pidKey].count += 1;
              linkedSalesBySupplier[pidKey].total += total;
              linkedSalesBySupplier[pidKey].paid += paid;
              linkedSalesBySupplier[pidKey].remaining += remaining;
            }

            const showSupplierBanner = ["supplier", "dealer"].includes(partyFilter);
            const aggLinked = visibleParties.reduce(
              (acc, p) => {
                const st = linkedSalesBySupplier[String(p._id)];
                if (st) {
                  acc.count += st.count;
                  acc.total += st.total;
                  acc.paid += st.paid;
                  acc.remaining += st.remaining;
                }
                return acc;
              },
              { count: 0, total: 0, paid: 0, remaining: 0 }
            );

            return (
              <>
                <div className="page-head">
                  <div>
                    <h1>{t.parties}</h1>
                    <p>Live Dr/Cr khata synchronized across Sales, Purchases, Raseed, Geda & Payments</p>
                  </div>
                  {!user.readOnly && (
                    <button className="btn btn-primary" onClick={() => openCreate("party", "Add Party")}>
                      <Plus size={15} /> Add Party
                    </button>
                  )}
                </div>

                <div className="kpi-grid">
                  <div className="kpi-card">
                    <div className="kpi-top">Total Receivable (Dr)</div>
                    <div className="kpi-val c-red">{rupee(summary?.totalReceivables)}</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-top">Total Payable (Cr)</div>
                    <div className="kpi-val c-green">{rupee(summary?.totalPayables)}</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-top">Customer Advances Held</div>
                    <div className="kpi-val c-indigo">{rupee(summary?.totalAdvances)}</div>
                  </div>
                </div>

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    background: "#ffffff",
                    border: "1.5px solid #cbd5e1",
                    borderRadius: 12,
                    padding: "8px 12px",
                    marginBottom: 12,
                    boxShadow: "0 1px 2px rgba(15, 23, 42, 0.04)",
                  }}
                >
                  <Search size={16} style={{ color: "#64748b", flexShrink: 0 }} />
                  <input
                    type="text"
                    value={partySearch}
                    onChange={(e) => setPartySearch(e.target.value)}
                    placeholder="Search party (WhatsApp style: type 1+ letter, small/capital, or phone)..."
                    style={{
                      flex: 1,
                      border: "none",
                      outline: "none",
                      fontSize: 14,
                      background: "transparent",
                      color: "#0f172a",
                    }}
                  />
                  {pq && (
                    <span style={{ fontSize: 12, color: "#64748b", whiteSpace: "nowrap" }}>
                      {visibleParties.length} of {parties.length}
                    </span>
                  )}
                  {partySearch && (
                    <button
                      type="button"
                      onClick={() => setPartySearch("")}
                      title="Clear search"
                      style={{
                        border: "none",
                        background: "#f1f5f9",
                        color: "#475569",
                        borderRadius: 999,
                        width: 22,
                        height: 22,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        cursor: "pointer",
                        padding: 0,
                      }}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>

                <div className="subtabs">
                  {["all", "customer", "dealer", "supplier", "labour", "contractor"].map((pt) => (
                    <button
                      key={pt}
                      className={`subtab ${partyFilter === pt ? "active" : ""}`}
                      onClick={() => setPartyFilter(pt)}
                    >
                      {pt.toUpperCase()}
                    </button>
                  ))}
                </div>

                {showSupplierBanner && (
                  <div className="kpi-grid">
                    <div className="kpi-card dark">
                      <div className="kpi-top">
                        {partyFilter === "supplier" ? "Suppliers'" : "Dealers'"} Linked Customer Sales ({aggLinked.count})
                      </div>
                      <div className="kpi-val" style={{ color: "#818cf8" }}>{rupee(aggLinked.total)}</div>
                    </div>
                    <div className="kpi-card">
                      <div className="kpi-top">Customers Amount Paid</div>
                      <div className="kpi-val c-green">{rupee(aggLinked.paid)}</div>
                    </div>
                    <div className="kpi-card">
                      <div className="kpi-top">Customers Amount Remaining</div>
                      <div className="kpi-val c-red">{rupee(aggLinked.remaining)}</div>
                    </div>
                  </div>
                )}

                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Party Name</th>
                        <th>Type</th>
                        <th>Phone</th>
                        <th className="num">Sales / Purchases</th>
                        {showSupplierBanner && <th className="num">Cust. Paid / Remaining</th>}
                        <th className="num">Advance</th>
                        <th className="num">Live Balance</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleParties.map((p) => {
                        const l = ledgerByParty[String(p._id)] || {};
                        const ls = linkedSalesBySupplier[String(p._id)] || { count: 0, paid: 0, remaining: 0 };
                        return (
                          <tr key={p._id}>
                            <td>
                              <b style={{ cursor: "pointer", color: "#4f46e5" }} onClick={() => setActiveParty(p)}>
                                {highlightText(p.data.name)}
                              </b>
                            </td>
                            <td><span className="badge badge-slate">{p.data.partyType}</span></td>
                            <td>{p.data.phone ? highlightText(p.data.phone) : "—"}</td>
                            <td className="num">
                              {rupee(l.totalSales)} / {rupee(l.totalPurchases)}
                            </td>
                            {showSupplierBanner && (
                              <td className="num">
                                <span className="c-green">{rupee(ls.paid)}</span> /{" "}
                                <span className="c-red">{rupee(ls.remaining)}</span>
                              </td>
                            )}
                            <td className="num">{rupee(l.advance)}</td>
                            <td className="num">
                              <span
                                className={
                                  l.balanceType === "dr"
                                    ? "c-red"
                                    : l.balanceType === "cr"
                                    ? "c-green"
                                    : ""
                                }
                              >
                                {rupee(l.absBalance)}{" "}
                                {l.balanceType === "dr" ? "Dr" : l.balanceType === "cr" ? "Cr" : ""}
                              </span>
                            </td>
                            <td>
                              <div style={{ display: "flex", gap: 6 }}>
                                <button className="btn btn-sm btn-primary" onClick={() => setActiveParty(p)}>
                                  Open Ledger
                                </button>
                                {!user.readOnly && (
                                  <button className="btn btn-sm" onClick={() => openEdit(p, "Party")}>
                                    <Edit3 size={12} />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                      {!visibleParties.length && (
                        <tr><td colSpan={showSupplierBanner ? 8 : 7} className="empty">{t.noData}</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            );
          })()}

          {/* 4. SALES */}
          {tab === "sales" && (() => {
            const filteredSales = sales.filter((r) => {
              if (salesFrom && r.date < salesFrom) return false;
              if (salesTo && r.date > salesTo) return false;
              if (saleStatusFilter === "all") return true;
              const l = ledgerByParty[String(r.data.partyId)];
              const ch = l?.charges?.filter((c) => String(c.source) === String(r._id)) || [];
              const paid = ch.reduce((s, c) => s + Number(c.paid || 0), 0);
              const rem = Math.max(0, Number(r.data.total || 0) - paid);
              const st = rem <= 0 ? "paid" : paid > 0 ? "partial" : "unpaid";
              return st === saleStatusFilter;
            });
            const activeFilteredSales = filteredSales.filter((r) => !r.voided);
            const periodTotal = activeFilteredSales.reduce((s, r) => s + Number(r.data.total || 0), 0);
            const periodBricks = activeFilteredSales.reduce((s, r) => s + Number(r.data.quantity || 0), 0);
            const periodPaid = activeFilteredSales.reduce((s, r) => {
              const l = ledgerByParty[String(r.data.partyId)];
              const ch = l?.charges?.filter((c) => String(c.source) === String(r._id)) || [];
              return s + ch.reduce((cs, c) => cs + Number(c.paid || 0), 0);
            }, 0);
            return (
              <>
                <div className="page-head">
                  <div>
                    <h1>{t.sales}</h1>
                    <p>Serial-numbered bills synced with Party Khata, Stock Godown & Cashbook</p>
                  </div>
                  {!user.readOnly && (
                    <button className="btn btn-primary" onClick={() => openCreate("sale", "New Sale Bill")}>
                      <Plus size={15} /> Add Sale
                    </button>
                  )}
                </div>

                <div className="filter-bar">
                  <label>
                    From Date
                    <input type="date" value={salesFrom} onChange={(e) => setSalesFrom(e.target.value)} />
                  </label>
                  <label>
                    To Date
                    <input type="date" value={salesTo} onChange={(e) => setSalesTo(e.target.value)} />
                  </label>
                  <button className="btn btn-sm" onClick={() => { setSalesFrom(today()); setSalesTo(today()); }}>Today</button>
                  <button className="btn btn-sm" onClick={() => { setSalesFrom(today().slice(0, 7) + "-01"); setSalesTo(today()); }}>This Month</button>
                  {(salesFrom || salesTo) && (
                    <button className="btn btn-sm" onClick={() => { setSalesFrom(""); setSalesTo(""); }}>All Dates</button>
                  )}
                </div>

                <div className="kpi-grid">
                  <div className="kpi-card">
                    <div className="kpi-top">Bills / Bricks Sold</div>
                    <div className="kpi-val c-indigo">{activeFilteredSales.length} · {num(periodBricks)}</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-top">Period Sales Total</div>
                    <div className="kpi-val">{rupee(periodTotal)}</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-top">Paid / Remaining</div>
                    <div className="kpi-val c-green">{rupee(periodPaid)} <span className="c-red" style={{ fontSize: 15 }}>/ {rupee(Math.max(0, periodTotal - periodPaid))}</span></div>
                  </div>
                </div>

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    background: "#ffffff",
                    border: "1.5px solid #cbd5e1",
                    borderRadius: 12,
                    padding: "8px 12px",
                    marginBottom: 12,
                    boxShadow: "0 1px 2px rgba(15, 23, 42, 0.04)",
                  }}
                >
                  <Search size={16} style={{ color: "#64748b", flexShrink: 0 }} />
                  <input
                    type="text"
                    value={partySearch}
                    onChange={(e) => setPartySearch(e.target.value)}
                    placeholder="Search party (WhatsApp style: type 1+ letter, small/capital, or phone)..."
                    style={{
                      flex: 1,
                      border: "none",
                      outline: "none",
                      fontSize: 14,
                      background: "transparent",
                      color: "#0f172a",
                    }}
                  />
                  {pq && (
                    <span style={{ fontSize: 12, color: "#64748b", whiteSpace: "nowrap" }}>
                      {visibleParties.length} of {parties.length}
                    </span>
                  )}
                  {partySearch && (
                    <button
                      type="button"
                      onClick={() => setPartySearch("")}
                      title="Clear search"
                      style={{
                        border: "none",
                        background: "#f1f5f9",
                        color: "#475569",
                        borderRadius: 999,
                        width: 22,
                        height: 22,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        cursor: "pointer",
                        padding: 0,
                      }}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>

                <div className="subtabs">
                  {["all", "paid", "partial", "unpaid"].map((st) => (
                    <button
                      key={st}
                      className={`subtab ${saleStatusFilter === st ? "active" : ""}`}
                      onClick={() => setSaleStatusFilter(st)}
                    >
                      {st.toUpperCase()}
                    </button>
                  ))}
                </div>

                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Bill No</th>
                        <th>Party</th>
                        <th>Item & Qty</th>
                        <th>Tractor</th>
                        <th className="num">Total</th>
                        <th className="num">Paid</th>
                        <th className="num">Due</th>
                        <th>Status</th>
                        <th>Proof</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredSales.map((r) => {
                          const l = ledgerByParty[String(r.data.partyId)];
                          const ch = l?.charges?.filter((c) => String(c.source) === String(r._id)) || [];
                          const paid = ch.reduce((s, c) => s + Number(c.paid || 0), 0);
                          const total = Number(r.data.total || 0);
                          const rem = Math.max(0, total - paid);
                          const st = r.voided ? "VOID" : rem <= 0 ? "Paid" : paid > 0 ? "Partial" : "Unpaid";
                          return (
                            <tr key={r._id} className={r.voided ? "void" : ""}>
                              <td>{r.date}</td>
                              <td><span className="badge badge-indigo">{r.serialNo || "—"}</span></td>
                              <td><b>{r.data.partyName || "—"}</b></td>
                              <td>
                                {r.data.itemName || r.data.brickType} · {num(r.data.quantity)} @ {rupee(r.data.rate)}
                                {Number(r.data.deliveryCharge || 0) > 0 ? ` (+${rupee(r.data.deliveryCharge)} rent)` : ""}
                                {r.data.supplierName ? (
                                  <div style={{ fontSize: 11, color: "#64748b" }}>Supplier: {r.data.supplierName}</div>
                                ) : null}
                              </td>
                              <td>{r.data.tractorName || "—"}</td>
                              <td className="num">{rupee(total)}</td>
                              <td className="num c-green">{rupee(paid)}</td>
                              <td className="num c-red">{rupee(rem)}</td>
                              <td>
                                <span className={`badge ${st === "Paid" ? "badge-green" : st === "Partial" ? "badge-amber" : "badge-red"}`}>
                                  {st}
                                </span>
                              </td>
                              <td>
                                {r.data.proof ? (
                                  <button className="btn btn-sm" onClick={() => setMediaPreview(r.data.proof)}>
                                    <Eye size={12} />
                                  </button>
                                ) : "—"}
                              </td>
                              <td>
                                <div style={{ display: "flex", gap: 5 }}>
                                  <button className="btn btn-sm" onClick={() => setPrintBill(r)}><Printer size={12} /></button>
                                  {!user.readOnly && (
                                    <button className="btn btn-sm" onClick={() => openEdit(r, "Sale Bill")}><Edit3 size={12} /></button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      {!filteredSales.length && <tr><td colSpan={11} className="empty">{t.noData}</td></tr>}
                    </tbody>
                  </table>
                </div>
              </>
            );
          })()}

          {/* 5. PURCHASES */}
          {tab === "purchases" && (
            <>
              <div className="page-head">
                <div>
                  <h1>{t.purchases}</h1>
                  <p>Coal, soil, bhusa, diesel & material purchases synced with Supplier Khata & Stock</p>
                </div>
                {!user.readOnly && (
                  <button className="btn btn-primary" onClick={() => openCreate("purchase", "New Purchase Bill")}>
                    <Plus size={15} /> Add Purchase
                  </button>
                )}
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Bill No</th>
                      <th>Supplier</th>
                      <th>Item & Qty</th>
                      <th>Godown</th>
                      <th className="num">Total</th>
                      <th className="num">Paid</th>
                      <th>Proof</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {purchases.map((r) => (
                      <tr key={r._id} className={r.voided ? "void" : ""}>
                        <td>{r.date}</td>
                        <td><span className="badge badge-amber">{r.serialNo || "—"}</span></td>
                        <td><b>{r.data.partyName || "—"}</b></td>
                        <td>{r.data.itemName} · {num(r.data.quantity)} {r.data.unit} @ {rupee(r.data.rate)}</td>
                        <td>{r.data.godownName || "—"}</td>
                        <td className="num">{rupee(r.data.total)}</td>
                        <td className="num c-green">{rupee(r.data.paidAmount)}</td>
                        <td>
                          {r.data.proof ? (
                            <button className="btn btn-sm" onClick={() => setMediaPreview(r.data.proof)}>
                              <Eye size={12} />
                            </button>
                          ) : "—"}
                        </td>
                        <td>
                          <div style={{ display: "flex", gap: 5 }}>
                            <button className="btn btn-sm" onClick={() => setPrintBill(r)}><Printer size={12} /></button>
                            {!user.readOnly && (
                              <button className="btn btn-sm" onClick={() => openEdit(r, "Purchase")}><Edit3 size={12} /></button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                    {!purchases.length && <tr><td colSpan={9} className="empty">{t.noData}</td></tr>}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* 6. PAYMENTS & VOUCHERS */}
          {tab === "payments" && (
            <>
              <div className="page-head">
                <div>
                  <h1>{t.payments}</h1>
                  <p>Dr/Cr Receipts, Supplier Payouts, Advances & Photo/Video Payment Proofs</p>
                </div>
                {!user.readOnly && (
                  <button className="btn btn-primary" onClick={() => openCreate("payment", "Record Receipt / Payment")}>
                    <Plus size={15} /> Add Voucher
                  </button>
                )}
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Voucher</th>
                      <th>Party</th>
                      <th>Type</th>
                      <th>Mode</th>
                      <th className="num">Amount</th>
                      <th>Proof</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.map((r) => (
                      <tr key={r._id} className={r.voided ? "void" : ""}>
                        <td>{r.date}</td>
                        <td><span className="badge badge-slate">{r.serialNo || "—"}</span></td>
                        <td><b>{r.data.partyName || "—"}</b></td>
                        <td>
                          <span className={`badge ${["payout", "wage-payout"].includes(r.data.paymentType) ? "badge-red" : "badge-green"}`}>
                            {r.data.paymentType}
                          </span>
                        </td>
                        <td>{r.data.mode}</td>
                        <td className="num">{rupee(r.data.amount)}</td>
                        <td>
                          {r.data.proof ? (
                            <button className="btn btn-sm" onClick={() => setMediaPreview(r.data.proof)}>
                              <Eye size={12} /> View Proof
                            </button>
                          ) : "—"}
                        </td>
                        <td>
                          {!user.readOnly && (
                            <button className="btn btn-sm" onClick={() => openEdit(r, "Voucher")}>
                              <Edit3 size={12} /> Edit
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                    {!payments.length && <tr><td colSpan={8} className="empty">{t.noData}</td></tr>}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* 7. RASEED, PATHER, BHARAI & NIKASHI */}
          {tab === "raseed" && (() => {
            const byWt = summary?.wages?.byWorkType || { pather: [], bharai: [], nikashi: [], machine: [] };
            const labourPartyIds = new Set(
              parties
                .filter((p) => ["labour", "contractor", "staff"].includes(p.data.partyType))
                .map((p) => String(p._id))
            );
            const raseedPayRows = records
              .filter(
                (r) =>
                  r.kind === "wage-payment" ||
                  (r.kind === "payment" &&
                    ["payout", "wage-payout"].includes(r.data.paymentType) &&
                    (r.data.paymentType === "wage-payout" || labourPartyIds.has(String(r.data.partyId))))
              )
              .filter(matchesSearch);
            const activeSectionList = ["pather", "bharai", "nikashi"].includes(raseedFilter)
              ? byWt[raseedFilter] || []
              : [];
            const secTitle =
              raseedFilter === "pather"
                ? "Pather"
                : raseedFilter === "bharai"
                ? "Bharai"
                : raseedFilter === "nikashi"
                ? "Nikashi"
                : "Raseed";
            return (
              <>
                <div className="page-head">
                  <div>
                    <h1>{t.raseed}</h1>
                    <p>Separate Pather (bricks), Bharai (lines) & Nikashi (lines) labour accounts with Pay & Edit</p>
                  </div>
                  {!user.readOnly && (
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      {raseedFilter === "pather" && (
                        <button
                          className="btn btn-primary"
                          onClick={() =>
                            openCreate("party", "Add New Pather", {
                              partyType: "labour",
                              workSection: "pather",
                              openingBalance: 0,
                              openingType: "cr",
                            })
                          }
                        >
                          <Plus size={15} /> Add New Pather
                        </button>
                      )}
                      <button
                        className={raseedFilter === "pather" ? "btn" : "btn btn-primary"}
                        onClick={() =>
                          openCreate("raseed", `Add ${secTitle} Entry`, {
                            workType: ["pather", "bharai", "nikashi"].includes(raseedFilter) ? raseedFilter : "pather",
                            wageBasis: ["bharai", "nikashi"].includes(raseedFilter) ? "per-line" : "per-1000",
                          })
                        }
                      >
                        <Plus size={15} /> Add {secTitle === "Pather" ? "Pathai" : secTitle}
                      </button>
                      <button
                        className="btn"
                        onClick={() =>
                          openCreate("wage-payment", `Pay ${secTitle} Labour`, {
                            workType: ["pather", "bharai", "nikashi"].includes(raseedFilter) ? raseedFilter : "",
                          })
                        }
                      >
                        <Plus size={15} /> Pay Labour
                      </button>
                    </div>
                  )}
                </div>

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    background: "#ffffff",
                    border: "1.5px solid #cbd5e1",
                    borderRadius: 12,
                    padding: "8px 12px",
                    marginBottom: 12,
                    boxShadow: "0 1px 2px rgba(15, 23, 42, 0.04)",
                  }}
                >
                  <Search size={16} style={{ color: "#64748b", flexShrink: 0 }} />
                  <input
                    type="text"
                    value={partySearch}
                    onChange={(e) => setPartySearch(e.target.value)}
                    placeholder="Search party (WhatsApp style: type 1+ letter, small/capital, or phone)..."
                    style={{
                      flex: 1,
                      border: "none",
                      outline: "none",
                      fontSize: 14,
                      background: "transparent",
                      color: "#0f172a",
                    }}
                  />
                  {pq && (
                    <span style={{ fontSize: 12, color: "#64748b", whiteSpace: "nowrap" }}>
                      {visibleParties.length} of {parties.length}
                    </span>
                  )}
                  {partySearch && (
                    <button
                      type="button"
                      onClick={() => setPartySearch("")}
                      title="Clear search"
                      style={{
                        border: "none",
                        background: "#f1f5f9",
                        color: "#475569",
                        borderRadius: 999,
                        width: 22,
                        height: 22,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        cursor: "pointer",
                        padding: 0,
                      }}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>

                <div className="subtabs">
                  {[
                    ["pather", `PATHER (${(byWt.pather || []).length})`],
                    ["bharai", `BHARAI (${(byWt.bharai || []).length})`],
                    ["nikashi", `NIKASHI (${(byWt.nikashi || []).length})`],
                    ["all", `ALL ENTRIES (${raseeds.length})`],
                    ["payments", `PAYMENTS (${raseedPayRows.length})`],
                  ].map(([wt, lbl]) => (
                    <button
                      key={wt}
                      className={`subtab ${raseedFilter === wt ? "active" : ""}`}
                      onClick={() => setRaseedFilter(wt)}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>

                {["pather", "bharai", "nikashi"].includes(raseedFilter) && (
                  <>
                    <div className="kpi-grid">
                      <div className="kpi-card">
                        <div className="kpi-top">{secTitle} Total {raseedFilter === "pather" ? "Bricks" : "Lines / Qty"}</div>
                        <div className="kpi-val c-indigo">
                          {num(activeSectionList.reduce((s, l) => s + Number(l.totalQty || 0), 0))}
                        </div>
                      </div>
                      <div className="kpi-card">
                        <div className="kpi-top">Total Earned</div>
                        <div className="kpi-val">{rupee(activeSectionList.reduce((s, l) => s + Number(l.totalEarned || 0), 0))}</div>
                      </div>
                      <div className="kpi-card">
                        <div className="kpi-top">Total Paid</div>
                        <div className="kpi-val c-green">{rupee(activeSectionList.reduce((s, l) => s + Number(l.totalPaid || 0), 0))}</div>
                      </div>
                      <div className="kpi-card dark">
                        <div className="kpi-top">Remaining Due</div>
                        <div className="kpi-val" style={{ color: "#fbbf24" }}>
                          {rupee(activeSectionList.reduce((s, l) => s + Math.max(0, Number(l.netPayable || 0)), 0))}
                        </div>
                      </div>
                    </div>

                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>{secTitle} Labour</th>
                            <th className="num">{raseedFilter === "pather" ? "Bricks Made" : "Lines / Qty"}</th>
                            <th className="num">Entries</th>
                            <th className="num">Total Earned</th>
                            <th className="num">Paid</th>
                            <th className="num">Remaining</th>
                            <th>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {activeSectionList
                            .filter((l) => !search.trim() || l.workerName.toLowerCase().includes(search.trim().toLowerCase()))
                            .map((l) => {
                              const pDoc = l.partyId ? parties.find((p) => String(p._id) === String(l.partyId)) : null;
                              return (
                                <tr key={`${raseedFilter}-${l.workerName}`}>
                                  <td>
                                    <b
                                      style={{ color: "#4f46e5", cursor: "pointer" }}
                                      onClick={() =>
                                        setActiveLabour({
                                          workerName: l.workerName,
                                          workType: raseedFilter,
                                          sectionLabel: secTitle,
                                        })
                                      }
                                    >
                                      {l.workerName}
                                    </b>
                                  </td>
                                  <td className="num">{num(l.totalQty)}</td>
                                  <td className="num">{l.entriesCount}</td>
                                  <td className="num">{rupee(l.totalEarned)}</td>
                                  <td className="num c-green">{rupee(l.totalPaid)}</td>
                                  <td className="num c-red"><b>{rupee(l.netPayable)}</b></td>
                                  <td>
                                    <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                                      <button
                                        className="btn btn-sm btn-primary"
                                        onClick={() =>
                                          setActiveLabour({
                                            workerName: l.workerName,
                                            workType: raseedFilter,
                                            sectionLabel: secTitle,
                                          })
                                        }
                                      >
                                        Open Ledger
                                      </button>
                                      {!user.readOnly && (
                                        <>
                                          <button
                                            className="btn btn-sm"
                                            onClick={() =>
                                              openCreate("wage-payment", `Pay ${secTitle} Labour`, {
                                                workerName: l.workerName,
                                                workerId: l.workerId || "",
                                                workType: raseedFilter,
                                                amount: l.netPayable > 0 ? l.netPayable : "",
                                              })
                                            }
                                          >
                                            Pay
                                          </button>
                                          {pDoc && (
                                            <button className="btn btn-sm" onClick={() => openEdit(pDoc, "Labour")}>
                                              <Edit3 size={12} />
                                            </button>
                                          )}
                                        </>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          {!activeSectionList.length && (
                            <tr><td colSpan={7} className="empty">No {secTitle} labours yet — click "+ Add {secTitle}" to record work!</td></tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}

                {raseedFilter === "all" && (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Raseed No</th>
                          <th>Section</th>
                          <th>Labour Name</th>
                          <th>Basis</th>
                          <th className="num">Qty / Lines</th>
                          <th className="num">Rate</th>
                          <th className="num">Wages Earned</th>
                          <th>Proof</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {raseeds.map((r) => (
                          <tr key={r._id} className={r.voided ? "void" : ""}>
                            <td>{r.date}</td>
                            <td><span className="badge badge-indigo">{r.serialNo || "—"}</span></td>
                            <td><span className="badge badge-slate">{r.data.workType}</span></td>
                            <td><b>{r.data.partyName || "—"}</b></td>
                            <td>
                              <span className="badge badge-slate">
                                {r.data.wageBasis === "per-line"
                                  ? "Per Line"
                                  : r.data.wageBasis === "manual"
                                  ? r.data.customBasis || "Manual"
                                  : "Per 1,000"}
                              </span>
                            </td>
                            <td className="num">{num(r.data.quantity)}</td>
                            <td className="num">{rupee(r.data.rate)}</td>
                            <td className="num c-indigo">{rupee(r.data.totalAmount)}</td>
                            <td>
                              {r.data.proof ? (
                                <button className="btn btn-sm" onClick={() => setMediaPreview(r.data.proof)}>
                                  <Eye size={12} />
                                </button>
                              ) : "—"}
                            </td>
                            <td>
                              <div style={{ display: "flex", gap: 5 }}>
                                <button className="btn btn-sm" onClick={() => setPrintBill(r)}><Printer size={12} /></button>
                                {!user.readOnly && (
                                  <button className="btn btn-sm" onClick={() => openEdit(r, "Raseed")}><Edit3 size={12} /></button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                        {!raseeds.length && <tr><td colSpan={10} className="empty">{t.noData}</td></tr>}
                      </tbody>
                    </table>
                  </div>
                )}

                {raseedFilter === "payments" && (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Labour Name</th>
                          <th>Section</th>
                          <th>Mode</th>
                          <th className="num">Amount Paid</th>
                          <th>Note</th>
                          <th>Proof</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {raseedPayRows.map((r) => (
                          <tr key={r._id} className={r.voided ? "void" : ""}>
                            <td>{r.date}</td>
                            <td><b>{r.data.workerName || r.data.partyName || "—"}</b></td>
                            <td><span className="badge badge-slate">{r.data.workType || (r.kind === "payment" ? "Khata / Voucher" : "General")}</span></td>
                            <td>{r.data.mode}</td>
                            <td className="num c-green"><b>{rupee(r.data.amount)}</b></td>
                            <td>{r.data.note || r.data.paidBy || "—"}</td>
                            <td>
                              {r.data.proof ? (
                                <button className="btn btn-sm" onClick={() => setMediaPreview(r.data.proof)}>
                                  <Eye size={12} />
                                </button>
                              ) : "—"}
                            </td>
                            <td>
                              {!user.readOnly && (
                                <button className="btn btn-sm" onClick={() => openEdit(r, r.kind === "payment" ? "Voucher" : "Labour Payment")}>
                                  <Edit3 size={12} /> Edit
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                        {!raseedPayRows.length && <tr><td colSpan={8} className="empty">{t.noData}</td></tr>}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            );
          })()}

          {/* 8. JALAI REGISTER */}
          {tab === "jalai" && (
            <>
              <div className="page-head">
                <div>
                  <h1>{t.jalai}</h1>
                  <p>Firing rounds (Gher/Paya), Coal/Fuel consumption & Finished brick output synced to Stock</p>
                </div>
                {!user.readOnly && (
                  <button className="btn btn-primary" onClick={() => openCreate("jalai", "Add Jalai Firing Log")}>
                    <Plus size={15} /> Add Jalai Round
                  </button>
                )}
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Serial</th>
                      <th>Round / Gher</th>
                      <th>Kiln</th>
                      <th>Fuel Consumed</th>
                      <th>Kacha Fired</th>
                      <th>Fired Output (A/D/T)</th>
                      <th className="num">Cash Exp</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {jalais.map((r) => (
                      <tr key={r._id} className={r.voided ? "void" : ""}>
                        <td>{r.date}</td>
                        <td><span className="badge badge-amber">{r.serialNo || "—"}</span></td>
                        <td><b>{r.data.batchName}</b></td>
                        <td>{r.data.kilnType}</td>
                        <td>{r.data.fuelItemName ? `${r.data.fuelItemName}: ${num(r.data.fuelQty)}` : "—"}</td>
                        <td>{num(r.data.kachaQty)}</td>
                        <td>
                          A: <b>{num(r.data.awaalQty)}</b> · D: <b>{num(r.data.doemQty)}</b> · T: <b>{num(r.data.teemQty)}</b>
                        </td>
                        <td className="num">{rupee(r.data.cashExpense)}</td>
                        <td>
                          {!user.readOnly && (
                            <button className="btn btn-sm" onClick={() => openEdit(r, "Jalai")}>
                              <Edit3 size={12} /> Edit
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                    {!jalais.length && <tr><td colSpan={9} className="empty">{t.noData}</td></tr>}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* 9. STOCK & GODOWNS */}
          {tab === "stock" && (
            <StockView
              t={t}
              user={user}
              summary={summary}
              records={records}
              stockTab={stockTab}
              setStockTab={setStockTab}
              onCreate={openCreate}
              onEdit={openEdit}
            />
          )}

          {/* 10. GEDA & TRACTORS */}
          {tab === "tractors" && (() => {
            const tk = summary?.tractorKhaatas || { tractors: [], totalCredited: 0, totalDebited: 0, totalTractorPayable: 0 };
            return (
              <>
                <div className="page-head">
                  <div>
                    <h1>{t.tractors}</h1>
                    <p>Tractor Bhada Khaata (auto-credited from Sales/Trips; payments deduct balance & post to Bhatta Kharcha)</p>
                  </div>
                  {!user.readOnly && (
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <button className="btn btn-primary" onClick={() => openCreate("tractor-payment", "Pay Tractor Bhada")}>
                        <Plus size={14} /> Pay Bhada
                      </button>
                      <button className="btn" onClick={() => openCreate("geda", "Record Geda / Delivery Trip")}>
                        <Plus size={14} /> Add Trip
                      </button>
                      <button className="btn" onClick={() => openCreate("tractor", "Add Tractor Account")}>
                        <Plus size={14} /> Tractor
                      </button>
                      <button className="btn" onClick={() => openCreate("driver", "Add Driver")}>
                        <Plus size={14} /> Driver
                      </button>
                    </div>
                  )}
                </div>

                <div className="kpi-grid">
                  <div className="kpi-card">
                    <div className="kpi-top">Total Bhada Credited (Cr)</div>
                    <div className="kpi-val c-indigo">{rupee(tk.totalCredited)}</div>
                    <div className="kpi-sub">Accrued from customer Sales & Geda trips</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-top">Total Bhada Paid / Debited (Dr)</div>
                    <div className="kpi-val c-green">{rupee(tk.totalDebited)}</div>
                    <div className="kpi-sub">Posted to Bhatta Kharcha & Cashbook</div>
                  </div>
                  <div className="kpi-card dark">
                    <div className="kpi-top">Remaining Tractor Payable (Cr)</div>
                    <div className="kpi-val" style={{ color: "#fbbf24" }}>{rupee(tk.totalTractorPayable)}</div>
                    <div className="kpi-sub">{tk.tractors.length} tractor accounts tracked</div>
                  </div>
                </div>

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    background: "#ffffff",
                    border: "1.5px solid #cbd5e1",
                    borderRadius: 12,
                    padding: "8px 12px",
                    marginBottom: 12,
                    boxShadow: "0 1px 2px rgba(15, 23, 42, 0.04)",
                  }}
                >
                  <Search size={16} style={{ color: "#64748b", flexShrink: 0 }} />
                  <input
                    type="text"
                    value={partySearch}
                    onChange={(e) => setPartySearch(e.target.value)}
                    placeholder="Search party (WhatsApp style: type 1+ letter, small/capital, or phone)..."
                    style={{
                      flex: 1,
                      border: "none",
                      outline: "none",
                      fontSize: 14,
                      background: "transparent",
                      color: "#0f172a",
                    }}
                  />
                  {pq && (
                    <span style={{ fontSize: 12, color: "#64748b", whiteSpace: "nowrap" }}>
                      {visibleParties.length} of {parties.length}
                    </span>
                  )}
                  {partySearch && (
                    <button
                      type="button"
                      onClick={() => setPartySearch("")}
                      title="Clear search"
                      style={{
                        border: "none",
                        background: "#f1f5f9",
                        color: "#475569",
                        borderRadius: 999,
                        width: 22,
                        height: 22,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        cursor: "pointer",
                        padding: 0,
                      }}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>

                <div className="subtabs">
                  {[
                    ["khaata", `TRACTOR KHAATA (${tk.tractors.length})`],
                    ["payments", `BHADA PAYMENTS (${tractorPayments.length})`],
                    ["trips", `TRIPS (${gedaTrips.length})`],
                    ["tractors", `TRACTORS (${tractors.length})`],
                    ["drivers", `DRIVERS (${drivers.length})`],
                  ].map(([tt, lbl]) => (
                    <button key={tt} className={`subtab ${tractorTab === tt ? "active" : ""}`} onClick={() => setTractorTab(tt)}>
                      {lbl}
                    </button>
                  ))}
                </div>

                {tractorTab === "khaata" && (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Tractor Account</th>
                          <th>Driver</th>
                          <th className="num">Trips</th>
                          <th className="num">Credited (Cr)</th>
                          <th className="num">Paid / Debited (Dr)</th>
                          <th className="num">Balance</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {tk.tractors.map((k) => {
                          const tDoc = tractors.find((tr) => String(tr._id) === String(k.tractorId));
                          return (
                            <tr key={k.key}>
                              <td>
                                <b style={{ color: "#4f46e5", cursor: "pointer" }} onClick={() => setActiveTractor(k.key)}>
                                  {k.tractorName}
                                </b>
                              </td>
                              <td>{k.driverName || "—"}</td>
                              <td className="num">{k.totalTrips}</td>
                              <td className="num c-green">{rupee(k.totalCredited)}</td>
                              <td className="num c-red">{rupee(k.totalDebited)}</td>
                              <td className="num">
                                <b>{rupee(k.absBalance)}</b>{" "}
                                <span className={`badge ${k.balanceType === "cr" ? "badge-amber" : k.balanceType === "dr" ? "badge-indigo" : "badge-green"}`}>
                                  {k.balanceType === "cr" ? "Cr Payable" : k.balanceType === "dr" ? "Dr Advance" : "Settled"}
                                </span>
                              </td>
                              <td>
                                <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                                  <button className="btn btn-sm btn-primary" onClick={() => setActiveTractor(k.key)}>
                                    Open Khaata
                                  </button>
                                  {!user.readOnly && (
                                    <button
                                      className="btn btn-sm"
                                      onClick={() =>
                                        openCreate("tractor-payment", "Pay Tractor Bhada", {
                                          tractorId: k.tractorId || "__custom__",
                                          tractorName: k.tractorName,
                                          amount: k.payable > 0 ? k.payable : "",
                                          paidTo: k.driverName || "",
                                        })
                                      }
                                    >
                                      Pay Bhada
                                    </button>
                                  )}
                                  {!user.readOnly && tDoc && (
                                    <button className="btn btn-sm" onClick={() => openEdit(tDoc, "Tractor")}>
                                      <Edit3 size={12} />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                        {!tk.tractors.length && (
                          <tr><td colSpan={7} className="empty">No tractor accounts or trips yet — select a tractor on any Sale or add a Tractor!</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                )}

                {tractorTab === "payments" && (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Ref</th>
                          <th>Tractor</th>
                          <th>Paid To</th>
                          <th>Mode</th>
                          <th className="num">Amount (Dr / Kharcha)</th>
                          <th>Note</th>
                          <th>Proof</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {tractorPayments.map((r) => (
                          <tr key={r._id} className={r.voided ? "void" : ""}>
                            <td>{r.date}</td>
                            <td><span className="badge badge-indigo">{r.serialNo || "—"}</span></td>
                            <td><b>{r.data.tractorName || "—"}</b></td>
                            <td>{r.data.paidTo || "—"}</td>
                            <td>{r.data.mode}</td>
                            <td className="num c-red"><b>{rupee(r.data.amount)}</b></td>
                            <td>{r.data.note || "—"}</td>
                            <td>
                              {r.data.proof ? (
                                <button className="btn btn-sm" onClick={() => setMediaPreview(r.data.proof)}>
                                  <Eye size={12} />
                                </button>
                              ) : "—"}
                            </td>
                            <td>
                              {!user.readOnly && (
                                <button className="btn btn-sm" onClick={() => openEdit(r, "Tractor Bhada Payment")}>
                                  <Edit3 size={12} /> Edit
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                        {!tractorPayments.length && <tr><td colSpan={9} className="empty">{t.noData}</td></tr>}
                      </tbody>
                    </table>
                  </div>
                )}

                {tractorTab === "trips" && (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Party</th>
                        <th>Direction</th>
                        <th>Tractor / Driver</th>
                        <th>Location</th>
                        <th className="num">Charge</th>
                        <th className="num">Paid</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {gedaTrips.map((r) => {
                        const isSaleDelivery = r.kind === "sale";
                        const charge = isSaleDelivery ? r.data.deliveryCharge : r.data.charge;
                        return (
                          <tr key={r._id} className={r.voided ? "void" : ""}>
                            <td>{r.date}</td>
                            <td>
                              <b>{r.data.partyName || "—"}</b>
                              {isSaleDelivery && (
                                <>
                                  {" "}
                                  <span className="badge badge-indigo">Sale {r.serialNo}</span>
                                </>
                              )}
                            </td>
                            <td>
                              <span className={`badge ${r.data.direction === "payable" ? "badge-amber" : "badge-indigo"}`}>
                                {r.data.direction === "payable" ? "Payable (Cr)" : "Receivable (Dr)"}
                              </span>
                            </td>
                            <td>{r.data.tractorName || "—"} {r.data.driverName ? `· ${r.data.driverName}` : ""}</td>
                            <td>{r.data.location || r.data.note || "—"}</td>
                            <td className="num">{rupee(charge)}</td>
                            <td className="num c-green">{isSaleDelivery ? "See Sale" : rupee(r.data.paidAmount)}</td>
                            <td>
                              {!user.readOnly && (
                                <button className="btn btn-sm" onClick={() => openEdit(r, isSaleDelivery ? "Sale Bill" : "Geda Trip")}>
                                  <Edit3 size={12} /> Edit
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                      {!gedaTrips.length && <tr><td colSpan={8} className="empty">{t.noData}</td></tr>}
                    </tbody>
                  </table>
                </div>
              )}

              {tractorTab === "tractors" && (
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>Tractor</th><th>Assigned Driver</th><th>Actions</th></tr></thead>
                    <tbody>
                      {tractors.map((tr) => (
                        <tr key={tr._id}>
                          <td><b>{tr.data.name}</b></td>
                          <td>{tr.data.driverName || "—"}</td>
                          <td>{!user.readOnly && <button className="btn btn-sm" onClick={() => openEdit(tr, "Tractor")}><Edit3 size={12} /></button>}</td>
                        </tr>
                      ))}
                      {!tractors.length && <tr><td colSpan={3} className="empty">{t.noData}</td></tr>}
                    </tbody>
                  </table>
                </div>
              )}

              {tractorTab === "drivers" && (
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>Driver</th><th className="num">Monthly Salary</th><th>Actions</th></tr></thead>
                    <tbody>
                      {drivers.map((dr) => (
                        <tr key={dr._id}>
                          <td><b>{dr.data.name}</b></td>
                          <td className="num">{rupee(dr.data.monthlySalary)}</td>
                          <td>{!user.readOnly && <button className="btn btn-sm" onClick={() => openEdit(dr, "Driver")}><Edit3 size={12} /></button>}</td>
                        </tr>
                      ))}
                      {!drivers.length && <tr><td colSpan={3} className="empty">{t.noData}</td></tr>}
                    </tbody>
                  </table>
                </div>
              )}
            </>
            );
          })()}

          {/* 11. MAJDOORI & HOLDERS */}
          {tab === "wages" && (
            <WagesAndHoldersView
              t={t}
              user={user}
              summary={summary}
              records={records}
              workers={workers}
              wageTab={wageTab}
              setWageTab={setWageTab}
              onCreate={openCreate}
              onEdit={openEdit}
              onOpenLabour={(info) => setActiveLabour(info)}
            />
          )}

          {/* 12. EXPENSES */}
          {tab === "expenses" && (() => {
            const filteredExps = expensesList.filter((r) => {
              if (expFrom && r.date < expFrom) return false;
              if (expTo && r.date > expTo) return false;
              return true;
            });
            const activeExps = filteredExps.filter((r) => !r.voided);
            const totalExpAmt = activeExps.reduce((s, r) => s + Number(r.data.amount || 0), 0);
            const paidExpAmt = activeExps
              .filter((r) => r.kind === "holder-tx" || r.data.status !== "unpaid")
              .reduce((s, r) => s + Number(r.data.amount || 0), 0);
            const unpaidExpAmt = activeExps
              .filter((r) => r.kind === "expense" && r.data.status === "unpaid")
              .reduce((s, r) => s + Number(r.data.amount || 0), 0);

            return (
              <>
                <div className="page-head">
                  <div>
                    <h1>{t.expenses}</h1>
                    <p>Includes direct expenses and Holder-spent entries (editing updates everywhere)</p>
                  </div>
                  {!user.readOnly && (
                    <button className="btn btn-primary" onClick={() => openCreate("expense", "Add Expense")}>
                      <Plus size={15} /> Add Expense
                    </button>
                  )}
                </div>

                <div className="filter-bar">
                  <label>
                    From Date
                    <input type="date" value={expFrom} onChange={(e) => setExpFrom(e.target.value)} />
                  </label>
                  <label>
                    To Date
                    <input type="date" value={expTo} onChange={(e) => setExpTo(e.target.value)} />
                  </label>
                  <button className="btn btn-sm" onClick={() => { setExpFrom(today()); setExpTo(today()); }}>Today</button>
                  <button className="btn btn-sm" onClick={() => { setExpFrom(today().slice(0, 7) + "-01"); setExpTo(today()); }}>This Month</button>
                  {(expFrom || expTo) && (
                    <button className="btn btn-sm" onClick={() => { setExpFrom(""); setExpTo(""); }}>All Dates</button>
                  )}
                </div>

                <div className="kpi-grid">
                  <div className="kpi-card">
                    <div className="kpi-top">Period Expenses ({activeExps.length})</div>
                    <div className="kpi-val c-amber">{rupee(totalExpAmt)}</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-top">Paid (Incl. Holder)</div>
                    <div className="kpi-val c-green">{rupee(paidExpAmt)}</div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-top">Unpaid / Credit</div>
                    <div className="kpi-val c-red">{rupee(unpaidExpAmt)}</div>
                  </div>
                </div>

                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Category</th>
                        <th>Source / Paid To</th>
                        <th>Status</th>
                        <th>Mode</th>
                        <th className="num">Amount</th>
                        <th>Note</th>
                        <th>Proof</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredExps.map((r) => {
                        const isHolder = r.kind === "holder-tx";
                        const isTractorPay = r.kind === "tractor-payment";
                        const isWagePay = r.kind === "wage-payment";
                        return (
                          <tr key={r._id} className={r.voided ? "void" : ""}>
                            <td>{r.date}</td>
                            <td><b>{isTractorPay ? "Tractor Bhada" : isWagePay ? "Majdoori / Labour" : r.data.category || "Misc"}</b></td>
                            <td>
                              {isHolder ? (
                                <span className="badge badge-indigo">Via Holder: {r.data.personName}</span>
                              ) : isTractorPay ? (
                                <span className="badge badge-amber">Tractor: {r.data.tractorName}{r.data.paidTo ? ` (${r.data.paidTo})` : ""}</span>
                              ) : isWagePay ? (
                                <span className="badge badge-indigo">Labour: {r.data.workerName}{r.data.workType ? ` (${r.data.workType})` : ""}</span>
                              ) : (
                                r.data.paidTo || r.data.partyName || "—"
                              )}
                            </td>
                            <td>
                              <span className={`badge ${r.data.status === "unpaid" ? "badge-red" : "badge-green"}`}>
                                {isHolder ? "Paid (Holder)" : isTractorPay ? "Paid (Bhada)" : isWagePay ? "Paid (Majdoor)" : r.data.status}
                              </span>
                            </td>
                            <td>{r.data.mode}</td>
                            <td className="num">{rupee(r.data.amount)}</td>
                            <td>{r.data.note || "—"}</td>
                            <td>
                              {r.data.proof ? (
                                <button className="btn btn-sm" onClick={() => setMediaPreview(r.data.proof)}>
                                  <Eye size={12} />
                                </button>
                              ) : "—"}
                            </td>
                            <td>
                              {!user.readOnly && (
                                <button className="btn btn-sm" onClick={() => openEdit(r, isHolder ? "Holder Expense" : isTractorPay ? "Tractor Bhada Payment" : isWagePay ? "Labour Payment" : "Expense")}>
                                  <Edit3 size={12} /> Edit
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                      {!filteredExps.length && <tr><td colSpan={9} className="empty">{t.noData}</td></tr>}
                    </tbody>
                  </table>
                </div>
              </>
            );
          })()}

          {/* 13. LEADS & REMINDERS */}
          {tab === "crm" && (
            <>
              <div className="page-head">
                <div>
                  <h1>{t.crm}</h1>
                  <p>Convert enquiries directly into Sales bills and track payment collection follow-ups</p>
                </div>
                {!user.readOnly && (
                  <div style={{ display: "flex", gap: 8 }}>
                    <button className="btn btn-primary" onClick={() => openCreate("lead", "Add Brick Lead")}>
                      <Plus size={14} /> Add Lead
                    </button>
                    <button className="btn" onClick={() => openCreate("reminder", "Add Reminder")}>
                      <Plus size={14} /> Add Reminder
                    </button>
                  </div>
                )}
              </div>

              <div className="subtabs">
                <button className={`subtab ${crmTab === "leads" ? "active" : ""}`} onClick={() => setCrmTab("leads")}>
                  LEADS ({leads.length})
                </button>
                <button className={`subtab ${crmTab === "reminders" ? "active" : ""}`} onClick={() => setCrmTab("reminders")}>
                  REMINDERS ({reminders.length})
                </button>
              </div>

              {crmTab === "leads" && (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Lead Name</th>
                        <th>Location</th>
                        <th>Requirement</th>
                        <th>Stage</th>
                        <th>Quick Contact & Convert</th>
                      </tr>
                    </thead>
                    <tbody>
                      {leads.map((r) => (
                        <tr key={r._id}>
                          <td>{r.date}</td>
                          <td><b>{r.data.name}</b><br /><small style={{ color: "#64748b" }}>{r.data.phone}</small></td>
                          <td>{r.data.location || "—"}</td>
                          <td>{r.data.requirement || "—"}</td>
                          <td><span className="badge badge-indigo">{r.data.stage}</span></td>
                          <td>
                            <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                              {r.data.phone && (
                                <>
                                  <a className="btn btn-sm" href={`tel:${r.data.phone}`}><Phone size={12} /></a>
                                  <a
                                    className="btn btn-sm"
                                    target="_blank"
                                    rel="noreferrer"
                                    href={`https://wa.me/${String(r.data.phone).replace(/\D/g, "")}`}
                                  >
                                    <MessageCircle size={12} />
                                  </a>
                                </>
                              )}
                              {!user.readOnly && (
                                <>
                                  <button
                                    className="btn btn-sm btn-success"
                                    onClick={() => openCreate("sale", "Convert Lead to Sale", { note: `${r.data.name} · ${r.data.location || ""}` })}
                                  >
                                    Convert to Sale
                                  </button>
                                  <button className="btn btn-sm" onClick={() => openEdit(r, "Lead")}><Edit3 size={12} /></button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                      {!leads.length && <tr><td colSpan={6} className="empty">{t.noData}</td></tr>}
                    </tbody>
                  </table>
                </div>
              )}

              {crmTab === "reminders" && (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Due Date</th>
                        <th>Title</th>
                        <th>Party</th>
                        <th>Priority</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reminders.map((r) => (
                        <tr key={r._id}>
                          <td>{r.data.dueDate || r.date}</td>
                          <td><b>{r.data.title}</b></td>
                          <td>{r.data.partyName || "—"}</td>
                          <td><span className={`badge ${r.data.priority === "High" ? "badge-red" : "badge-slate"}`}>{r.data.priority || "Normal"}</span></td>
                          <td><span className={`badge ${r.data.status === "done" ? "badge-green" : "badge-amber"}`}>{r.data.status}</span></td>
                          <td>
                            <div style={{ display: "flex", gap: 5 }}>
                              {!user.readOnly && (
                                <>
                                  <button
                                    className="btn btn-sm"
                                    onClick={async () => {
                                      await api(`/records/${r._id}`, {
                                        method: "PATCH",
                                        body: JSON.stringify({
                                          data: { status: r.data.status === "done" ? "pending" : "done" },
                                        }),
                                      });
                                      await loadWorkspace();
                                    }}
                                  >
                                    <CheckCircle2 size={12} /> {r.data.status === "done" ? "Reopen" : "Done"}
                                  </button>
                                  <button className="btn btn-sm" onClick={() => openEdit(r, "Reminder")}><Edit3 size={12} /></button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                      {!reminders.length && <tr><td colSpan={6} className="empty">{t.noData}</td></tr>}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}

          {/* 14. REPORTS & AUDIT LOG */}
          {tab === "reports" && (
            <ReportsView
              t={t}
              company={company}
              summary={summary}
              records={records}
              ledgerByParty={ledgerByParty}
              reportTab={reportTab}
              setReportTab={setReportTab}
              user={user}
              onEdit={openEdit}
            />
          )}

          {/* 15. SETTINGS */}
          {tab === "settings" && (
            <SettingsView
              t={t}
              user={user}
              company={company}
              companies={companies}
              onSaved={loadWorkspace}
            />
          )}
        </main>
      </div>

      {kpiModal && (
        <KpiDetailModal
          type={kpiModal}
          selectedDate={selectedDate}
          summary={summary}
          records={records}
          ledgerByParty={ledgerByParty}
          user={user}
          onClose={() => setKpiModal(null)}
          onEditRecord={(rec, titleOverride) => openEdit(rec, titleOverride)}
          onPrintBill={(b) => setPrintBill(b)}
          onOpenParty={(p) => setActiveParty(p)}
          onQuickCreate={(kind, title, prefill) => openCreate(kind, title, prefill)}
          onNavigate={setTab}
          onPreviewMedia={setMediaPreview}
        />
      )}

      {modal && (
        <RecordModal
          modal={modal}
          records={records}
          user={user}
          t={t}
          onClose={() => setModal(null)}
          onSaved={loadWorkspace}
        />
      )}

      {activeParty && (
        <PartyLedgerDrawer
          party={activeParty}
          records={records}
          ledgerByParty={ledgerByParty}
          onClose={() => setActiveParty(null)}
          onEditRecord={(rec) => openEdit(rec)}
          onQuickAction={(kind, title, prefill) => openCreate(kind, title, prefill)}
          onSelectParty={(p) => setActiveParty(p)}
        />
      )}

      {activeTractor && (() => {
        const khaata = (summary?.tractorKhaatas?.tractors || []).find((k) => k.key === activeTractor);
        const tRec = khaata?.tractorId
          ? tractors.find((tr) => String(tr._id) === String(khaata.tractorId))
          : null;
        return khaata ? (
          <TractorKhaataDrawer
            khaata={khaata}
            tractorRecord={tRec}
            records={records}
            user={user}
            onClose={() => setActiveTractor(null)}
            onEditRecord={(rec, titleOverride) => openEdit(rec, titleOverride)}
            onPayBhada={(prefill) => openCreate("tractor-payment", "Pay Tractor Bhada", prefill)}
          />
        ) : null;
      })()}

      {activeLabour && (() => {
        const wagesData = summary?.wages || {};
        const list = activeLabour.workType
          ? wagesData.byWorkType?.[activeLabour.workType] || []
          : wagesData.workers || [];
        const labourObj = list.find(
          (w) => w.workerName.toLowerCase() === String(activeLabour.workerName || "").toLowerCase()
        );
        return labourObj ? (
          <LabourLedgerDrawer
            labour={labourObj}
            sectionLabel={activeLabour.sectionLabel || "Majdoor / Labour"}
            records={records}
            user={user}
            onClose={() => setActiveLabour(null)}
            onEditRecord={(rec, titleOverride) => openEdit(rec, titleOverride)}
            onPayLabour={(prefill) => openCreate("wage-payment", "Pay Labour", prefill)}
            onAddWork={(prefill) =>
              openCreate(
                "raseed",
                prefill.workType === "pather" ? "Add Brick Quantity (Pathai)" : "Add Work",
                prefill
              )
            }
          />
        ) : null;
      })()}

      {printBill && (
        <PrintBillModal
          bill={printBill}
          company={company}
          onClose={() => setPrintBill(null)}
        />
      )}

      {mediaPreview && (
        <div className="overlay" onClick={() => setMediaPreview("")}>
          <div className="dialog" onClick={(e) => e.stopPropagation()}>
            <div className="dialog-head">
              <h2>Attached Media Proof</h2>
              <button className="btn btn-sm" onClick={() => setMediaPreview("")}><X size={15} /></button>
            </div>
            {mediaPreview.startsWith("data:video") ? (
              <video src={mediaPreview} controls style={{ width: "100%", borderRadius: 10 }} />
            ) : (
              <img src={mediaPreview} alt="Proof" style={{ width: "100%", borderRadius: 10 }} />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- SUB-VIEWS ---------------- */

function PeriodView({ t, company, records, ledgerByParty, user, onEdit, onPrint, onPreviewMedia }) {
  const [from, setFrom] = useState(today().slice(0, 7) + "-01");
  const [to, setTo] = useState(today());
  const [section, setSection] = useState("all");
  const [periodData, setPeriodData] = useState(null);

  useEffect(() => {
    api(`/period-summary?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`)
      .then(setPeriodData)
      .catch(() => {});
  }, [from, to, records]);

  const shiftDays = (days) => {
    const d = new Date();
    d.setDate(d.getDate() - days);
    return d.toLocaleDateString("en-CA");
  };

  const inRange = useMemo(
    () =>
      (periodData?.records ||
        records.filter(
          (r) =>
            !r.voided &&
            !["item", "godown"].includes(r.kind) &&
            r.date >= from &&
            r.date <= to
        )).slice().sort((a, b) => b.date.localeCompare(a.date)),
    [periodData, records, from, to]
  );

  const salesRows = inRange.filter((r) => r.kind === "sale");
  const purchaseRows = inRange.filter((r) => r.kind === "purchase");
  const expenseRows = inRange.filter(
    (r) =>
      r.kind === "expense" ||
      (r.kind === "holder-tx" && r.data.type === "spent") ||
      (r.kind === "jalai" && Number(r.data.cashExpense || 0) > 0)
  );
  const paymentRows = inRange.filter((r) => r.kind === "payment");
  const kilnRows = inRange.filter((r) => ["raseed", "jalai"].includes(r.kind));
  const wageHolderRows = inRange.filter((r) =>
    ["attendance", "wage", "wage-payment", "holder-tx"].includes(r.kind)
  );
  const gedaStockRows = inRange.filter((r) =>
    ["geda", "delivery", "stock-tx", "cash-transfer"].includes(r.kind)
  );

  const visibleRows =
    section === "sales"
      ? salesRows
      : section === "purchases"
      ? purchaseRows
      : section === "expenses"
      ? expenseRows
      : section === "payments"
      ? paymentRows
      : section === "kiln"
      ? kilnRows
      : section === "wages"
      ? wageHolderRows
      : section === "geda"
      ? gedaStockRows
      : inRange;

  const pnl = periodData?.pnl || {};
  const totalSalesAmt = salesRows.reduce((s, r) => s + Number(r.data.total || 0), 0);
  const totalSalesBricks = salesRows.reduce((s, r) => s + Number(r.data.quantity || 0), 0);
  const totalSalesPaid = salesRows.reduce((s, r) => {
    const l = ledgerByParty?.[String(r.data.partyId)];
    const ch = l?.charges?.filter((c) => String(c.source) === String(r._id)) || [];
    return s + ch.reduce((cs, c) => cs + Number(c.paid || 0), 0);
  }, 0);

  const recAmount = (r) =>
    r.kind === "jalai"
      ? Number(r.data.cashExpense || 0)
      : Number(r.data.total || r.data.totalAmount || r.data.amount || r.data.charge || r.data.rate || r.data.earnedAmount || 0);

  const recPartyOrDetail = (r) =>
    r.data.partyName ||
    r.data.workerName ||
    r.data.personName ||
    r.data.batchName ||
    r.data.paidTo ||
    r.data.category ||
    r.data.name ||
    r.data.title ||
    "—";

  const recSubDetail = (r) => {
    const d = r.data || {};
    if (r.kind === "sale") {
      return `${d.itemName || d.brickType} · ${num(d.quantity)} @ ${rupee(d.rate)}${d.tractorName ? ` · 🚜 ${d.tractorName}` : ""}`;
    }
    if (r.kind === "purchase") {
      return `${d.itemName || "Material"} · ${num(d.quantity)} ${d.unit || ""} @ ${rupee(d.rate)}`;
    }
    if (r.kind === "raseed") {
      return `${d.workType} · ${num(d.quantity)} @ ${rupee(d.rate)}`;
    }
    if (r.kind === "jalai") {
      return `Kiln: ${d.kilnType || ""} · Output A:${num(d.awaalQty)} D:${num(d.doemQty)} T:${num(d.teemQty)}`;
    }
    if (r.kind === "holder-tx") {
      return `${d.type} · ${d.category || d.mode || ""}`;
    }
    return d.note || d.category || d.paymentType || d.status || "—";
  };

  const waPeriodText =
    `*${company?.businessName || "BrickField Hisab"} — Period Report (${from} to ${to})*\n` +
    `🧱 Sales (${salesRows.length} bills · ${num(totalSalesBricks)} qty): *${rupee(totalSalesAmt)}*\n` +
    `🛒 Purchases (${purchaseRows.length}): *${rupee(pnl.purchases)}*\n` +
    `💸 Expenses (${expenseRows.length}): *${rupee((pnl.totalExpenses || 0) + (pnl.jalaiDirectCost || 0))}*\n` +
    `💰 Receipts: *${rupee(pnl.receipts)}* · Payouts: *${rupee(pnl.payouts)}*\n` +
    `📊 Net Profit / (Loss): *${rupee(pnl.netProfit)}*`;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t.period}</h1>
          <p>Select starting & ending dates to view complete Sales and all business records for that period</p>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button
            className="btn btn-sm"
            onClick={() =>
              exportCsv(
                `period-data-${from}-to-${to}.csv`,
                ["Date", "Module", "Serial", "Party / Name", "Details", "Amount"],
                visibleRows.map((r) => [
                  r.date,
                  r.kind,
                  r.serialNo || "",
                  recPartyOrDetail(r),
                  recSubDetail(r),
                  recAmount(r),
                ])
              )
            }
          >
            <Download size={13} /> CSV
          </button>
          <button
            className="btn btn-sm"
            onClick={() =>
              exportExcelHtml(
                `period-data-${from}-to-${to}.xls`,
                `${company?.businessName || "BrickField Hisab"} (${from} to ${to})`,
                ["Date", "Module", "Serial", "Party / Name", "Details", "Amount (INR)"],
                visibleRows.map((r) => [
                  r.date,
                  r.kind,
                  r.serialNo || "",
                  recPartyOrDetail(r),
                  recSubDetail(r),
                  recAmount(r),
                ])
              )
            }
          >
            <Download size={13} /> Excel
          </button>
          <button className="btn btn-sm" onClick={() => window.print()}>
            <Printer size={13} /> Print / PDF
          </button>
          <button
            className="btn btn-sm btn-success"
            onClick={() => {
              const numClean = String(company?.whatsappNumber || "").replace(/\D/g, "");
              const prefix = numClean ? (numClean.length === 10 ? "91" + numClean : numClean) : "";
              window.open(`https://wa.me/${prefix}?text=${encodeURIComponent(waPeriodText)}`, "_blank");
            }}
          >
            <MessageCircle size={13} /> WhatsApp
          </button>
        </div>
      </div>

      <div className="filter-bar">
        <label>
          Starting Date
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label>
          Ending Date
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
        <button className="btn btn-sm" onClick={() => { setFrom(today()); setTo(today()); }}>Today</button>
        <button className="btn btn-sm" onClick={() => { const y = shiftDays(1); setFrom(y); setTo(y); }}>Yesterday</button>
        <button className="btn btn-sm" onClick={() => { setFrom(shiftDays(6)); setTo(today()); }}>Last 7 Days</button>
        <button className="btn btn-sm" onClick={() => { setFrom(today().slice(0, 7) + "-01"); setTo(today()); }}>This Month</button>
        <button className="btn btn-sm" onClick={() => { setFrom(shiftDays(29)); setTo(today()); }}>Last 30 Days</button>
        <button className="btn btn-sm" onClick={() => { setFrom(company?.financialYearStart || "2026-04-01"); setTo(today()); }}>Full Year</button>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card dark">
          <div className="kpi-top">Period Sales ({salesRows.length} bills · {num(totalSalesBricks)} qty)</div>
          <div className="kpi-val" style={{ color: "#818cf8" }}>{rupee(totalSalesAmt)}</div>
          <div className="kpi-sub">Paid: {rupee(totalSalesPaid)} · Due: {rupee(Math.max(0, totalSalesAmt - totalSalesPaid))}</div>
        </div>
        <div className="kpi-card dark">
          <div className="kpi-top">Period Purchases ({purchaseRows.length})</div>
          <div className="kpi-val" style={{ color: "#fbbf24" }}>{rupee(pnl.purchases)}</div>
          <div className="kpi-sub">Expenses: {rupee((pnl.totalExpenses || 0) + (pnl.jalaiDirectCost || 0))}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top">Receipts / Payouts</div>
          <div className="kpi-val c-green">{rupee(pnl.receipts)} <span className="c-red" style={{ fontSize: 15 }}>/ {rupee(pnl.payouts)}</span></div>
          <div className="kpi-sub">Wages Accrued: {rupee(pnl.totalWages)}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top">Period Net Profit / (Loss)</div>
          <div className={`kpi-val ${pnl.netProfit >= 0 ? "c-green" : "c-red"}`}>{rupee(pnl.netProfit)}</div>
          <div className="kpi-sub">Total Entries: {inRange.length}</div>
        </div>
      </div>

      {(periodData?.itemBreakdown?.length || 0) > 0 && (
        <div className="card">
          <div className="card-head">
            <h3>Brick / Item Sales Breakdown ({from} to {to})</h3>
          </div>
          <div className="kpi-grid" style={{ marginBottom: 0 }}>
            {periodData.itemBreakdown.map((b) => (
              <div className="kpi-card" key={b.item} style={{ padding: 12 }}>
                <div className="kpi-top">{b.item} ({b.count} bills)</div>
                <div className="kpi-val" style={{ fontSize: 19 }}>{num(b.quantity)}</div>
                <div className="kpi-sub">{rupee(b.amount)}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="subtabs">
        {[
          ["all", `ALL DATA (${inRange.length})`],
          ["sales", `SALES (${salesRows.length})`],
          ["purchases", `PURCHASES (${purchaseRows.length})`],
          ["expenses", `EXPENSES (${expenseRows.length})`],
          ["payments", `PAYMENTS (${paymentRows.length})`],
          ["kiln", `RASEED & JALAI (${kilnRows.length})`],
          ["wages", `WAGES & HOLDERS (${wageHolderRows.length})`],
          ["geda", `GEDA & STOCK (${gedaStockRows.length})`],
        ].map(([k, lbl]) => (
          <button key={k} className={`subtab ${section === k ? "active" : ""}`} onClick={() => setSection(k)}>
            {lbl}
          </button>
        ))}
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Module</th>
              <th>Bill / Ref</th>
              <th>Party / Person</th>
              <th>Details</th>
              <th className="num">Amount</th>
              <th>Proof</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((r) => (
              <tr key={r._id}>
                <td>{r.date}</td>
                <td><span className="badge badge-slate">{r.kind}</span></td>
                <td>{r.serialNo ? <span className="badge badge-indigo">{r.serialNo}</span> : "—"}</td>
                <td><b>{recPartyOrDetail(r)}</b></td>
                <td>{recSubDetail(r)}</td>
                <td className="num">{rupee(recAmount(r))}</td>
                <td>
                  {r.data?.proof ? (
                    <button className="btn btn-sm" onClick={() => onPreviewMedia(r.data.proof)}>
                      <Eye size={12} />
                    </button>
                  ) : "—"}
                </td>
                <td>
                  <div style={{ display: "flex", gap: 5 }}>
                    {["sale", "purchase", "raseed", "payment"].includes(r.kind) && (
                      <button className="btn btn-sm" onClick={() => onPrint(r)}><Printer size={12} /></button>
                    )}
                    {!user.readOnly && (
                      <button className="btn btn-sm" onClick={() => onEdit(r)}><Edit3 size={12} /> Edit</button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {!visibleRows.length && (
              <tr>
                <td colSpan={8} className="empty">
                  No records found between {from} and {to}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

function HomeView({ t, summary, liveRecords, selectedDate, onSelectDate, onOpenKpi, onEdit, onNavigate, onQuickCreate }) {
  const days = summary?.last7Days || [];
  const maxBar = Math.max(
    1,
    ...days.map((d) => Math.max(d.sales, d.purchases))
  );
  const compactK = (v) =>
    v >= 100000 ? `${(v / 100000).toFixed(1)}L` : v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v > 0 ? String(Math.round(v)) : "";

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t.home}</h1>
          <p>Real-time synchronized position as of {selectedDate} — click any card for full details</p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn" onClick={() => onNavigate("daybook")}>Open Day Book</button>
          <button className="btn btn-primary" onClick={() => onQuickCreate("sale", "New Sale Bill")}>
            <Plus size={14} /> {t.quickAdd}
          </button>
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card dark clickable" onClick={() => onOpenKpi("todaySales")}>
          <div className="kpi-top">
            <span>{t.todaySales}</span>
            <span style={{ fontSize: 11, color: "#818cf8" }}>Details →</span>
          </div>
          <div className="kpi-val" style={{ color: "#818cf8" }}>{rupee(summary?.todaySales)}</div>
          <div className="kpi-sub">Receipts Today: {rupee(summary?.todayReceipts)}</div>
        </div>
        <div className="kpi-card dark clickable" onClick={() => onOpenKpi("todayPurchases")}>
          <div className="kpi-top">
            <span>{t.todayPurchases}</span>
            <span style={{ fontSize: 11, color: "#fbbf24" }}>Details →</span>
          </div>
          <div className="kpi-val" style={{ color: "#fbbf24" }}>{rupee(summary?.todayPurchases)}</div>
          <div className="kpi-sub">Paid Out Today: {rupee(summary?.todayPayments)}</div>
        </div>
        <div className="kpi-card clickable" onClick={() => onOpenKpi("cashBank")}>
          <div className="kpi-top">
            <span>{t.cashBalance} / {t.onlineBalance}</span>
            <span style={{ fontSize: 11, color: "#059669" }}>Details →</span>
          </div>
          <div className="kpi-val c-green">{rupee(summary?.cashbook?.totalClosing)}</div>
          <div className="kpi-sub">
            Cash: {rupee(summary?.cashbook?.closing)} · Online: {rupee(summary?.cashbook?.closingOnline)}
          </div>
        </div>
        <div className="kpi-card clickable" onClick={() => onOpenKpi("receivables")}>
          <div className="kpi-top">
            <span>{t.receivables}</span>
            <span style={{ fontSize: 11, color: "#dc2626" }}>Details →</span>
          </div>
          <div className="kpi-val c-red">{rupee(summary?.totalReceivables)}</div>
          <div className="kpi-sub">Payables (Cr): {rupee(summary?.totalPayables)}</div>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-head">
            <h3>Sales vs Purchases — Last 7 Days</h3>
            <div style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 11.5 }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                <span style={{ width: 9, height: 9, borderRadius: 2, background: "#6366f1", display: "inline-block" }} /> Sales
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                <span style={{ width: 9, height: 9, borderRadius: 2, background: "#f59e0b", display: "inline-block" }} /> Purchases
              </span>
              <span className="badge badge-indigo">7D Trend</span>
            </div>
          </div>
          <div className="chart-bars">
            {days.map((d) => {
              const sH = d.sales > 0 ? Math.max(8, Math.round((d.sales / maxBar) * 102)) : 3;
              const pH = d.purchases > 0 ? Math.max(8, Math.round((d.purchases / maxBar) * 102)) : 3;
              const isSelected = d.date === selectedDate;
              return (
                <div
                  className="chart-col clickable"
                  key={d.date}
                  style={isSelected ? { background: "#eef2ff", outline: "1px solid #c7d2fe" } : undefined}
                  title={`${d.date}: Sales ${rupee(d.sales)} | Purchases ${rupee(d.purchases)}`}
                  onClick={() => onSelectDate(d.date)}
                >
                  <div style={{ fontSize: 10, color: "#64748b", minHeight: 14, fontWeight: 700 }}>
                    {compactK(d.sales) || (d.purchases > 0 ? compactK(d.purchases) : "—")}
                  </div>
                  <div className="chart-pair">
                    <div
                      className="bar-sales"
                      style={{ height: `${sH}px`, opacity: d.sales > 0 ? 1 : 0.2 }}
                    />
                    <div
                      className="bar-purch"
                      style={{ height: `${pH}px`, opacity: d.purchases > 0 ? 1 : 0.2 }}
                    />
                  </div>
                  <span className="chart-lbl">{d.label}</span>
                  <span style={{ fontSize: 10, color: "#94a3b8" }}>{d.shortDate || d.date.slice(5)}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <h3>Today's Brick Sales Breakdown</h3>
            <span className="badge badge-slate">{selectedDate}</span>
          </div>
          <div className="kpi-grid" style={{ marginBottom: 0 }}>
            {(summary?.brickBreakdown || []).map((b) => (
              <div className="kpi-card" key={b.type} style={{ padding: 12 }}>
                <div className="kpi-top">{b.type}</div>
                <div className="kpi-val" style={{ fontSize: 19 }}>{num(b.quantity)}</div>
                <div className="kpi-sub">{rupee(b.amount)}</div>
              </div>
            ))}
          </div>
          {((summary?.lowStockItems?.length || 0) > 0 || (summary?.pendingReminders?.length || 0) > 0) && (
            <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px solid #e2e8f0", fontSize: 12.5 }}>
              {summary.lowStockItems.map((it) => (
                <div key={it.itemId} style={{ color: "#b45309", display: "flex", gap: 6, alignItems: "center", marginBottom: 4 }}>
                  <AlertTriangle size={13} /> Low stock: <b>{it.name}</b> ({num(it.totalQty)} {it.unit})
                </div>
              ))}
              {summary.pendingReminders.slice(0, 3).map((rem) => (
                <div key={rem._id} style={{ color: "#4f46e5", display: "flex", gap: 6, alignItems: "center", marginBottom: 4 }}>
                  <BellRing size={13} /> Reminder ({rem.data.dueDate || rem.date}): <b>{rem.data.title}</b>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <h3>Recent Entries (Click any entry to Edit & Sync Everywhere)</h3>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Module</th>
                <th>Details</th>
                <th className="num">Amount</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {liveRecords
                .filter((r) => !["item", "godown"].includes(r.kind))
                .slice(0, 12)
                .map((r) => (
                  <tr key={r._id}>
                    <td>{r.date}</td>
                    <td><span className="badge badge-slate">{r.serialNo || r.kind}</span></td>
                    <td>
                      {r.data.partyName ||
                        r.data.name ||
                        r.data.workerName ||
                        r.data.personName ||
                        r.data.batchName ||
                        r.data.category ||
                        r.data.title ||
                        "—"}
                    </td>
                    <td className="num">
                      {rupee(r.data.total || r.data.totalAmount || r.data.amount || r.data.charge || r.data.rate || 0)}
                    </td>
                    <td>
                      <button className="btn btn-sm" onClick={() => onEdit(r)}>
                        <Edit3 size={12} /> Edit
                      </button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

function DayBookView({ t, company, summary, records, selectedDate, modeFilter, setModeFilter, onEdit, onQuickCreate, onPreviewMedia }) {
  const [waText, setWaText] = useState("");
  const cb = summary?.cashbook || { opening: 0, received: 0, paid: 0, closing: 0, openingOnline: 0, receivedOnline: 0, paidOnline: 0, closingOnline: 0, entries: [] };

  useEffect(() => {
    api(`/whatsapp-summary?date=${selectedDate}&lang=${company?.language || "hi"}`)
      .then((res) => setWaText(res.text))
      .catch(() => {});
  }, [selectedDate, records, company?.language]);

  const entries = (cb.entries || []).filter((e) => modeFilter === "all" || e.mode === modeFilter);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t.daybook} — {selectedDate}</h1>
          <p>Unified Cash & Online/Bank Roznamcha across every module</p>
        </div>
        <button className="btn btn-primary" onClick={() => onQuickCreate("cash-transfer", "Cash ↔ Bank Contra")}>
          <ArrowLeftRight size={14} /> Cash ↔ Bank Transfer
        </button>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-top">Cash Opening → Closing</div>
          <div className="kpi-val c-green">{rupee(cb.closing)}</div>
          <div className="kpi-sub">Open: {rupee(cb.opening)} · +In: {rupee(cb.received)} · -Out: {rupee(cb.paid)}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top">Online / Bank Opening → Closing</div>
          <div className="kpi-val c-indigo">{rupee(cb.closingOnline)}</div>
          <div className="kpi-sub">Open: {rupee(cb.openingOnline)} · +In: {rupee(cb.receivedOnline)} · -Out: {rupee(cb.paidOnline)}</div>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-head">
            <h3>Day Book Entries</h3>
            <div className="subtabs" style={{ margin: 0 }}>
              {["all", "cash", "online"].map((m) => (
                <button key={m} className={`subtab ${modeFilter === m ? "active" : ""}`} onClick={() => setModeFilter(m)}>
                  {m.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Particulars</th>
                  <th>Mode</th>
                  <th className="num">In (+)</th>
                  <th className="num">Out (-)</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e, idx) => {
                  const rec = records.find((r) => String(r._id) === String(e.recordId));
                  return (
                    <tr key={`${e.recordId}-${idx}`}>
                      <td>
                        <b>{e.label}</b>
                        {e.proof && (
                          <button className="btn btn-sm" style={{ marginLeft: 6 }} onClick={() => onPreviewMedia(e.proof)}>
                            <Eye size={11} />
                          </button>
                        )}
                      </td>
                      <td><span className="badge badge-slate">{e.mode}</span></td>
                      <td className="num c-green">{e.in ? rupee(e.in) : "—"}</td>
                      <td className="num c-red">{e.out ? rupee(e.out) : "—"}</td>
                      <td>
                        {rec && (
                          <button className="btn btn-sm" onClick={() => onEdit(rec)}>
                            <Edit3 size={12} />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {!entries.length && <tr><td colSpan={5} className="empty">No cash/online entries on {selectedDate}</td></tr>}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <h3>WhatsApp Day Book Summary</h3>
            <div style={{ display: "flex", gap: 6 }}>
              <button className="btn btn-sm" onClick={() => navigator.clipboard.writeText(waText)}>
                <Copy size={13} /> Copy
              </button>
              <button
                className="btn btn-sm btn-success"
                onClick={() => {
                  const numClean = String(company?.whatsappNumber || "").replace(/\D/g, "");
                  const prefix = numClean ? (numClean.length === 10 ? "91" + numClean : numClean) : "";
                  window.open(`https://wa.me/${prefix}?text=${encodeURIComponent(waText)}`, "_blank");
                }}
              >
                <MessageCircle size={13} /> Send WhatsApp
              </button>
            </div>
          </div>
          <div className="wa-box">{waText || "Generating daily summary..."}</div>
        </div>
      </div>
    </>
  );
}

function StockView({ t, user, summary, records, stockTab, setStockTab, onCreate, onEdit }) {
  const stock = summary?.stock || { items: [], godowns: [], movements: [], totalStockValue: 0 };
  const live = records.filter((r) => !r.voided);
  const items = live.filter((r) => r.kind === "item");
  const godowns = live.filter((r) => r.kind === "godown");

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t.stock}</h1>
          <p>Live multi-godown inventory synced with Purchases, Sales, Raseed, Jalai & Transfers · Valuation: <b>{rupee(stock.totalStockValue)}</b></p>
        </div>
        {!user.readOnly && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="btn btn-primary" onClick={() => onCreate("stock-tx", "Stock Transfer / Adjust")}>
              <Plus size={14} /> Transfer / Adjust
            </button>
            <button className="btn" onClick={() => onCreate("item", "Add Item")}>
              <Plus size={14} /> Add Item
            </button>
            <button className="btn" onClick={() => onCreate("godown", "Add Godown")}>
              <Plus size={14} /> Add Godown
            </button>
          </div>
        )}
      </div>

      <div className="subtabs">
        {["matrix", "movements", "godowns"].map((st) => (
          <button key={st} className={`subtab ${stockTab === st ? "active" : ""}`} onClick={() => setStockTab(st)}>
            {st.toUpperCase()}
          </button>
        ))}
      </div>

      {stockTab === "matrix" && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Item</th>
                <th>Unit</th>
                {stock.godowns.map((g) => (
                  <th key={g.godownId} className="num">{g.name}</th>
                ))}
                <th className="num">Total Qty</th>
                <th className="num">Est. Value</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {stock.items.map((it) => {
                const rawItem = items.find((x) => String(x._id) === String(it.itemId));
                const isLow = it.lowStockAlert > 0 && it.totalQty <= it.lowStockAlert;
                return (
                  <tr key={it.itemId}>
                    <td>
                      <b>{it.name}</b>{" "}
                      {isLow && <span className="badge badge-amber">LOW</span>}
                    </td>
                    <td>{it.unit}</td>
                    {stock.godowns.map((g) => (
                      <td key={g.godownId} className="num">{num(it.byGodown[g.godownId] || 0)}</td>
                    ))}
                    <td className="num c-indigo">{num(it.totalQty)}</td>
                    <td className="num">{rupee(it.stockValue)}</td>
                    <td>
                      {!user.readOnly && rawItem && (
                        <button className="btn btn-sm" onClick={() => onEdit(rawItem, "Item")}>
                          <Edit3 size={12} />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {stockTab === "movements" && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Source</th>
                <th>Item</th>
                <th>Godown</th>
                <th className="num">Qty Change</th>
              </tr>
            </thead>
            <tbody>
              {stock.movements.slice(0, 100).map((m, i) => (
                <tr key={i}>
                  <td>{m.date}</td>
                  <td>{m.source}</td>
                  <td>{stock.items.find((x) => x.itemId === m.itemId)?.name || "Item"}</td>
                  <td>{stock.godowns.find((x) => x.godownId === m.godownId)?.name || "Yard"}</td>
                  <td className={`num ${m.qty >= 0 ? "c-green" : "c-red"}`}>
                    {m.qty >= 0 ? "+" : ""}{num(m.qty)}
                  </td>
                </tr>
              ))}
              {!stock.movements.length && <tr><td colSpan={5} className="empty">No stock movements yet</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {stockTab === "godowns" && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Godown / Yard</th><th>Location</th><th>Actions</th></tr></thead>
            <tbody>
              {godowns.map((g) => (
                <tr key={g._id}>
                  <td><b>{g.data.name}</b></td>
                  <td>{g.data.location || "—"}</td>
                  <td>{!user.readOnly && <button className="btn btn-sm" onClick={() => onEdit(g, "Godown")}><Edit3 size={12} /></button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function WagesAndHoldersView({ t, user, summary, records, workers, wageTab, setWageTab, onCreate, onEdit, onOpenLabour }) {
  const wageWorkers = summary?.wages?.workers || [];
  const wagePayments = records.filter((r) => r.kind === "wage-payment");
  const holders = summary?.holders?.holders || [];
  const holderTxs = records.filter((r) => r.kind === "holder-tx");

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t.wages}</h1>
          <p>Individual labour accounts, Majdoori payments (auto-synced to Kharcha & Cashbook) & Holders</p>
        </div>
        {!user.readOnly && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="btn btn-primary" onClick={() => onCreate("wage-payment", "Pay Majdoor / Labour")}>
              <Plus size={14} /> Pay Majdoor
            </button>
            <button className="btn" onClick={() => onCreate("worker", "Add Worker / Staff")}>
              <Plus size={14} /> Add Labour
            </button>
            <button className="btn" onClick={() => onCreate("wage", "Add Wage Entry")}>
              <Plus size={14} /> Add Wage
            </button>
            <button className="btn" onClick={() => onCreate("holder-tx", "Holder Cash Movement")}>
              <Plus size={14} /> Holder Tx
            </button>
          </div>
        )}
      </div>

      <div className="subtabs">
        <button className={`subtab ${wageTab === "wages" ? "active" : ""}`} onClick={() => setWageTab("wages")}>
          LABOUR LEDGER ({wageWorkers.length})
        </button>
        <button className={`subtab ${wageTab === "payments" ? "active" : ""}`} onClick={() => setWageTab("payments")}>
          MAJDOOR PAYMENTS ({wagePayments.length})
        </button>
        <button className={`subtab ${wageTab === "holders" ? "active" : ""}`} onClick={() => setWageTab("holders")}>
          MONEY WITH PEOPLE / HOLDERS ({holders.length})
        </button>
      </div>

      {wageTab === "wages" && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Labour Name</th>
                <th>Role</th>
                <th className="num">Total Earned</th>
                <th className="num">Paid</th>
                <th className="num">Remaining Left</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {wageWorkers.map((w) => {
                const wDoc = workers.find((x) => String(x._id) === String(w.workerId));
                return (
                  <tr key={w.workerName}>
                    <td>
                      <b
                        style={{ color: "#4f46e5", cursor: "pointer" }}
                        onClick={() => onOpenLabour({ workerName: w.workerName, workType: "", sectionLabel: "Majdoor" })}
                      >
                        {w.workerName}
                      </b>
                    </td>
                    <td><span className="badge badge-slate">{w.role}</span></td>
                    <td className="num">{rupee(w.totalEarned)}</td>
                    <td className="num c-green">{rupee(w.totalPaid)}</td>
                    <td className="num c-red"><b>{rupee(w.netPayable)}</b></td>
                    <td>
                      <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                        <button
                          className="btn btn-sm btn-primary"
                          onClick={() => onOpenLabour({ workerName: w.workerName, workType: "", sectionLabel: "Majdoor" })}
                        >
                          Open Ledger
                        </button>
                        {!user.readOnly && (
                          <>
                            <button
                              className="btn btn-sm"
                              onClick={() =>
                                onCreate("wage-payment", "Pay Majdoor / Labour", {
                                  workerName: w.workerName,
                                  workerId: w.workerId || "",
                                  amount: w.netPayable > 0 ? w.netPayable : "",
                                })
                              }
                            >
                              Pay
                            </button>
                            {wDoc && (
                              <button className="btn btn-sm" onClick={() => onEdit(wDoc, "Labour")}>
                                <Edit3 size={12} />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!wageWorkers.length && <tr><td colSpan={6} className="empty">{t.noData}</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {wageTab === "payments" && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Labour Name</th>
                <th>Section</th>
                <th>Mode</th>
                <th className="num">Amount Paid (Kharcha)</th>
                <th>Note</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {wagePayments.map((r) => (
                <tr key={r._id} className={r.voided ? "void" : ""}>
                  <td>{r.date}</td>
                  <td><b>{r.data.workerName}</b></td>
                  <td><span className="badge badge-slate">{r.data.workType || "General"}</span></td>
                  <td>{r.data.mode}</td>
                  <td className="num c-green"><b>{rupee(r.data.amount)}</b></td>
                  <td>{r.data.note || "—"}</td>
                  <td>
                    {!user.readOnly && (
                      <button className="btn btn-sm" onClick={() => onEdit(r, "Labour Payment")}>
                        <Edit3 size={12} /> Edit
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {!wagePayments.length && <tr><td colSpan={7} className="empty">{t.noData}</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {wageTab === "holders" && (
        <>
          <div className="kpi-grid">
            {holders.map((h) => (
              <div className="kpi-card" key={h.personName}>
                <div className="kpi-top">{h.personName} (In Hand)</div>
                <div className="kpi-val c-indigo">{rupee(h.balance)}</div>
                <div className="kpi-sub">Given: {rupee(h.given)} · Spent: {rupee(h.spent)} · Ret: {rupee(h.returned)}</div>
              </div>
            ))}
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Person</th>
                  <th>Type</th>
                  <th>Category / Note</th>
                  <th className="num">Amount</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {holderTxs.map((r) => (
                  <tr key={r._id} className={r.voided ? "void" : ""}>
                    <td>{r.date}</td>
                    <td><b>{r.data.personName}</b></td>
                    <td><span className="badge badge-indigo">{r.data.type}</span></td>
                    <td>{r.data.category || "—"}</td>
                    <td className="num">{rupee(r.data.amount)}</td>
                    <td>
                      {!user.readOnly && (
                        <button className="btn btn-sm" onClick={() => onEdit(r, "Holder Movement")}>
                          <Edit3 size={12} /> Edit
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {!holderTxs.length && <tr><td colSpan={6} className="empty">{t.noData}</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}

function ReportsView({ t, company, summary, records, ledgerByParty, reportTab, setReportTab, user, onEdit }) {
  const [from, setFrom] = useState(company?.financialYearStart || "2026-04-01");
  const [to, setTo] = useState(today());
  const [rep, setRep] = useState(null);
  const [audits, setAudits] = useState([]);

  useEffect(() => {
    api(`/reports/summary?from=${from}&to=${to}`).then(setRep).catch(() => {});
  }, [from, to, summary]);

  useEffect(() => {
    if (reportTab === "audit" && ["owner", "manager"].includes(user?.role)) {
      api("/audit").then(setAudits).catch(() => {});
    }
  }, [reportTab, user?.role]);

  const pnl = rep?.pnl || {};
  const bs = rep?.balanceSheet || { assets: {}, liabilities: {}, netWorth: 0 };

  const periodSales = (records || []).filter(
    (r) => !r.voided && r.kind === "sale" && r.date >= from && r.date <= to
  );
  const periodExpenses = (records || []).filter(
    (r) =>
      !r.voided &&
      r.date >= from &&
      r.date <= to &&
      (r.kind === "expense" ||
        (r.kind === "holder-tx" && r.data.type === "spent") ||
        (r.kind === "jalai" && Number(r.data.cashExpense || 0) > 0))
  );

  const periodSalesTotal = periodSales.reduce((s, r) => s + Number(r.data.total || 0), 0);
  const periodSalesQty = periodSales.reduce((s, r) => s + Number(r.data.quantity || 0), 0);
  const periodExpTotal = periodExpenses.reduce(
    (s, r) => s + Number(r.kind === "jalai" ? r.data.cashExpense || 0 : r.data.amount || 0),
    0
  );

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t.reports}</h1>
          <p>Profit & Loss, Period Sales & Expenses Details, Balance Sheet, Outstanding & Audit Log</p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn btn-sm" onClick={() => window.print()}>
            <Printer size={13} /> Print / PDF
          </button>
          <button
            className="btn btn-sm"
            onClick={() =>
              exportExcelHtml(
                `brickfield-hisab-report-${from}-to-${to}.xls`,
                `${company?.businessName} Financial Report (${from} to ${to})`,
                ["Metric", "Amount (INR)"],
                [
                  ["Brick Sales", pnl.brickSales],
                  ["Delivery & Geda Income", pnl.deliveryAndGedaIncome],
                  ["Total Revenue", pnl.totalRevenue],
                  ["Purchases", pnl.purchases],
                  ["Total Wages (Raseed + Attendance + Manual)", pnl.totalWages],
                  ["Expenses (Direct + Holder Spent)", pnl.totalExpenses],
                  ["Jalai Direct Cost", pnl.jalaiDirectCost],
                  ["Net Profit / Loss", pnl.netProfit],
                ]
              )
            }
          >
            <Download size={13} /> Export Excel
          </button>
        </div>
      </div>

      <div className="filter-bar">
        <label>
          From Date
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label>
          To Date
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
        <button className="btn btn-sm" onClick={() => { setFrom(today()); setTo(today()); }}>Today</button>
        <button className="btn btn-sm" onClick={() => { setFrom(today().slice(0, 7) + "-01"); setTo(today()); }}>This Month</button>
      </div>

      <div className="subtabs">
        {[
          ["pnl", "PROFIT & LOSS"],
          ["sales-details", `SALES DETAILS (${periodSales.length})`],
          ["expenses-details", `EXPENSES DETAILS (${periodExpenses.length})`],
          ["balance", "BALANCE SHEET"],
          ["outstanding", "OUTSTANDING"],
          ["audit", "AUDIT LOG"],
        ].map(([rt, lbl]) => (
          <button key={rt} className={`subtab ${reportTab === rt ? "active" : ""}`} onClick={() => setReportTab(rt)}>
            {lbl}
          </button>
        ))}
      </div>

      {reportTab === "sales-details" && (
        <div className="card">
          <div className="card-head">
            <h3>All Sales Details ({from} to {to}) — {periodSales.length} Bills · {num(periodSalesQty)} Qty · {rupee(periodSalesTotal)}</h3>
            <button
              className="btn btn-sm"
              onClick={() =>
                exportCsv(
                  `sales-details-${from}-to-${to}.csv`,
                  ["Date", "Bill No", "Party", "Item", "Qty", "Rate", "Tractor", "Freight", "Total", "Note"],
                  periodSales.map((r) => [
                    r.date,
                    r.serialNo || "",
                    r.data.partyName || "",
                    r.data.itemName || r.data.brickType || "",
                    r.data.quantity || 0,
                    r.data.rate || 0,
                    r.data.tractorName || "",
                    r.data.deliveryCharge || 0,
                    r.data.total || 0,
                    r.data.note || "",
                  ])
                )
              }
            >
              <Download size={12} /> CSV
            </button>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Bill No</th>
                  <th>Party</th>
                  <th>Item</th>
                  <th className="num">Qty</th>
                  <th className="num">Rate</th>
                  <th>Tractor</th>
                  <th className="num">Freight</th>
                  <th className="num">Total</th>
                  <th className="num">Paid</th>
                  <th className="num">Due</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {periodSales.map((r) => {
                  const l = ledgerByParty?.[String(r.data.partyId)];
                  const ch = l?.charges?.filter((c) => String(c.source) === String(r._id)) || [];
                  const paid = ch.reduce((s, c) => s + Number(c.paid || 0), 0);
                  const total = Number(r.data.total || 0);
                  return (
                    <tr key={r._id}>
                      <td>{r.date}</td>
                      <td><span className="badge badge-indigo">{r.serialNo || "—"}</span></td>
                      <td><b>{r.data.partyName || "—"}</b></td>
                      <td>{r.data.itemName || r.data.brickType}</td>
                      <td className="num">{num(r.data.quantity)}</td>
                      <td className="num">{rupee(r.data.rate)}</td>
                      <td>{r.data.tractorName || "—"}</td>
                      <td className="num">{rupee(r.data.deliveryCharge)}</td>
                      <td className="num"><b>{rupee(total)}</b></td>
                      <td className="num c-green">{rupee(paid)}</td>
                      <td className="num c-red">{rupee(Math.max(0, total - paid))}</td>
                      <td>
                        {!user.readOnly && (
                          <button className="btn btn-sm" onClick={() => onEdit(r, "Sale Bill")}><Edit3 size={12} /></button>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {!periodSales.length && <tr><td colSpan={12} className="empty">No sales in selected date range</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {reportTab === "expenses-details" && (
        <div className="card">
          <div className="card-head">
            <h3>All Expenses Details ({from} to {to}) — {periodExpenses.length} Entries · Total {rupee(periodExpTotal)}</h3>
            <button
              className="btn btn-sm"
              onClick={() =>
                exportCsv(
                  `expenses-details-${from}-to-${to}.csv`,
                  ["Date", "Category", "Source / Paid To", "Status", "Mode", "Amount", "Note"],
                  periodExpenses.map((r) => [
                    r.date,
                    r.kind === "jalai" ? "Jalai Firing" : r.data.category || "Misc",
                    r.kind === "holder-tx" ? `Holder: ${r.data.personName}` : r.data.paidTo || r.data.partyName || "",
                    r.kind === "holder-tx" ? "Paid (Holder)" : r.kind === "jalai" ? "Paid" : r.data.status || "paid",
                    r.kind === "jalai" ? r.data.expenseMode || "cash" : r.data.mode || "cash",
                    r.kind === "jalai" ? r.data.cashExpense || 0 : r.data.amount || 0,
                    r.data.note || "",
                  ])
                )
              }
            >
              <Download size={12} /> CSV
            </button>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Category</th>
                  <th>Source / Paid To</th>
                  <th>Status</th>
                  <th>Mode</th>
                  <th className="num">Amount</th>
                  <th>Note</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {periodExpenses.map((r) => {
                  const isHolder = r.kind === "holder-tx";
                  const isJalai = r.kind === "jalai";
                  const isTractorPay = r.kind === "tractor-payment";
                  const isWagePay = r.kind === "wage-payment";
                  const amt = isJalai ? r.data.cashExpense : r.data.amount;
                  return (
                    <tr key={r._id}>
                      <td>{r.date}</td>
                      <td><b>{isJalai ? `Jalai (${r.data.batchName})` : isTractorPay ? "Tractor Bhada" : isWagePay ? "Majdoori / Labour" : r.data.category || "Misc"}</b></td>
                      <td>
                        {isHolder ? (
                          <span className="badge badge-indigo">Via Holder: {r.data.personName}</span>
                        ) : isTractorPay ? (
                          <span className="badge badge-amber">Tractor: {r.data.tractorName}</span>
                        ) : isWagePay ? (
                          <span className="badge badge-indigo">Labour: {r.data.workerName}</span>
                        ) : isJalai ? (
                          "Kiln Firing"
                        ) : (
                          r.data.paidTo || r.data.partyName || "—"
                        )}
                      </td>
                      <td>
                        <span className={`badge ${r.data.status === "unpaid" ? "badge-red" : "badge-green"}`}>
                          {isHolder ? "Paid (Holder)" : isTractorPay ? "Paid (Bhada)" : isWagePay ? "Paid (Majdoor)" : isJalai ? "Paid" : r.data.status}
                        </span>
                      </td>
                      <td>{isJalai ? r.data.expenseMode || "cash" : r.data.mode || "cash"}</td>
                      <td className="num c-amber"><b>{rupee(amt)}</b></td>
                      <td>{r.data.note || "—"}</td>
                      <td>
                        {!user.readOnly && (
                          <button className="btn btn-sm" onClick={() => onEdit(r)}><Edit3 size={12} /></button>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {!periodExpenses.length && <tr><td colSpan={8} className="empty">No expenses in selected date range</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {reportTab === "pnl" && (
        <div className="grid-2">
          <div className="card">
            <div className="card-head"><h3>Income / Revenue</h3></div>
            <table>
              <tbody>
                <tr><td>Brick Sales</td><td className="num c-green">{rupee(pnl.brickSales)}</td></tr>
                <tr><td>Tractor Delivery & Geda Income</td><td className="num c-green">{rupee(pnl.deliveryAndGedaIncome)}</td></tr>
                <tr><td><b>Total Revenue</b></td><td className="num"><b>{rupee(pnl.totalRevenue)}</b></td></tr>
              </tbody>
            </table>
          </div>
          <div className="card">
            <div className="card-head"><h3>Costs & Net Profit</h3></div>
            <table>
              <tbody>
                <tr><td>Material / Coal Purchases</td><td className="num">{rupee(pnl.purchases)}</td></tr>
                <tr><td>Wages (Raseed + Attendance + Manual)</td><td className="num">{rupee(pnl.totalWages)}</td></tr>
                <tr><td>Operating Expenses (Incl. Holder Spent)</td><td className="num">{rupee(pnl.totalExpenses)}</td></tr>
                <tr><td>Jalai & Hired Geda Costs</td><td className="num">{rupee((pnl.jalaiDirectCost || 0) + (pnl.gedaPayableCost || 0))}</td></tr>
                <tr><td><b>Net Profit / (Loss)</b></td><td className={`num ${pnl.netProfit >= 0 ? "c-green" : "c-red"}`}><b>{rupee(pnl.netProfit)}</b></td></tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {reportTab === "balance" && (
        <div className="grid-2">
          <div className="card">
            <div className="card-head"><h3>Assets (As of {to})</h3></div>
            <table>
              <tbody>
                <tr><td>Cash in Hand</td><td className="num">{rupee(bs.assets.cashInHand)}</td></tr>
                <tr><td>Online / Bank Balance</td><td className="num">{rupee(bs.assets.bankOnline)}</td></tr>
                <tr><td>Closing Stock Valuation</td><td className="num">{rupee(bs.assets.closingStockValue)}</td></tr>
                <tr><td>Party Receivables (Dr)</td><td className="num">{rupee(bs.assets.receivables)}</td></tr>
                <tr><td>Cash With Holders / Munshis</td><td className="num">{rupee(bs.assets.holderCash)}</td></tr>
                <tr><td><b>Total Assets</b></td><td className="num c-green"><b>{rupee(bs.assets.total)}</b></td></tr>
              </tbody>
            </table>
          </div>
          <div className="card">
            <div className="card-head"><h3>Liabilities & Net Worth</h3></div>
            <table>
              <tbody>
                <tr><td>Party Payables (Cr)</td><td className="num">{rupee(bs.liabilities.payables)}</td></tr>
                <tr><td>Unpaid Tractor Bhada (Cr)</td><td className="num">{rupee(bs.liabilities.unpaidTractorBhada)}</td></tr>
                <tr><td>Unpaid Worker Wages</td><td className="num">{rupee(bs.liabilities.unpaidWages)}</td></tr>
                <tr><td>Unpaid Credit Expenses</td><td className="num">{rupee(bs.liabilities.unpaidExpenses)}</td></tr>
                <tr><td>Customer Advances Held</td><td className="num">{rupee(bs.liabilities.customerAdvances)}</td></tr>
                <tr><td><b>Total Liabilities</b></td><td className="num c-red"><b>{rupee(bs.liabilities.total)}</b></td></tr>
                <tr><td><b>Net Capital / Worth</b></td><td className="num c-indigo"><b>{rupee(bs.netWorth)}</b></td></tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {reportTab === "outstanding" && (
        <div className="card">
          <div className="card-head">
            <h3>Party Outstanding Report</h3>
            <button
              className="btn btn-sm"
              onClick={() =>
                exportCsv(
                  "party-outstanding.csv",
                  ["Party", "Type", "Balance", "Dr/Cr", "Advance"],
                  (summary?.partyLedgers || []).map((p) => [
                    p.partyName,
                    p.partyType,
                    p.absBalance,
                    p.balanceType.toUpperCase(),
                    p.advance,
                  ])
                )
              }
            >
              <Download size={12} /> CSV
            </button>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Party</th><th>Type</th><th className="num">Balance</th><th>Dr/Cr</th><th className="num">Advance</th></tr>
              </thead>
              <tbody>
                {(summary?.partyLedgers || [])
                  .filter((p) => p.absBalance > 0 || p.advance > 0)
                  .map((p) => (
                    <tr key={p.partyId}>
                      <td><b>{p.partyName}</b></td>
                      <td>{p.partyType}</td>
                      <td className="num">{rupee(p.absBalance)}</td>
                      <td><span className={`badge ${p.balanceType === "dr" ? "badge-red" : "badge-green"}`}>{p.balanceType.toUpperCase()}</span></td>
                      <td className="num">{rupee(p.advance)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {reportTab === "audit" && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Time</th><th>User</th><th>Action</th><th>Module</th><th>Detail</th></tr></thead>
            <tbody>
              {audits.map((a) => (
                <tr key={a._id}>
                  <td>{new Date(a.at).toLocaleString("en-IN")}</td>
                  <td><b>{a.actor}</b></td>
                  <td><span className="badge badge-slate">{a.action}</span></td>
                  <td>{a.recordKind || "—"}</td>
                  <td>{a.detail || "—"}</td>
                </tr>
              ))}
              {!audits.length && <tr><td colSpan={5} className="empty">No audit events yet</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function SettingsView({ t, user, company, companies, onSaved }) {
  const [form, setForm] = useState(company || {});
  const [users, setUsers] = useState([]);
  const [msg, setMsg] = useState("");
  const [newCompName, setNewCompName] = useState("");
  const [newUser, setNewUser] = useState({ name: "", pin: "", role: "accountant", readOnly: false });

  useEffect(() => { setForm(company || {}); }, [company]);
  useEffect(() => {
    if (["owner", "manager"].includes(user?.role)) {
      api("/users").then(setUsers).catch(() => {});
    }
  }, [user?.role]);

  const saveBusiness = async (e) => {
    e.preventDefault();
    await api("/business", {
      method: "PATCH",
      body: JSON.stringify({
        ...form,
        openingCash: Number(form.openingCash || 0),
        openingOnline: Number(form.openingOnline || 0),
      }),
    });
    setMsg("Company settings saved & synced!");
    await onSaved();
  };

  const addCompany = async () => {
    if (!newCompName.trim()) return;
    const c = await api("/companies", {
      method: "POST",
      body: JSON.stringify({ businessName: newCompName.trim() }),
    });
    localStorage.setItem("bh_company_id", String(c._id));
    setNewCompName("");
    await onSaved();
  };

  const createUser = async (e) => {
    e.preventDefault();
    await api("/users", { method: "POST", body: JSON.stringify(newUser) });
    setNewUser({ name: "", pin: "", role: "accountant", readOnly: false });
    setUsers(await api("/users"));
  };

  const downloadVisualBackup = async () => {
    await downloadVisualBackupFile(`brickfield-hisab-backup-${today()}.html`);
    setMsg("App-View Backup (.html) downloaded! Opens offline & can also be used to restore.");
    await onSaved();
  };

  const downloadBackup = async () => {
    const b = await api("/backup");
    const blob = new Blob([JSON.stringify(b, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `brickfield-hisab-backup-${today()}.json`;
    a.click();
    setMsg("JSON Backup downloaded!");
    await onSaved();
  };

  const restoreBackup = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!confirm("Restore backup? This replaces current records with the backup file.")) return;
    const raw = await file.text();
    let json;
    if (file.name.toLowerCase().endsWith(".html") || raw.trim().startsWith("<")) {
      const m = raw.match(/<script[^>]*id=["']brickfield-backup-json["'][^>]*>([\s\S]*?)<\/script>/i);
      if (!m) {
        alert("Could not find embedded backup data inside this HTML file.");
        return;
      }
      json = JSON.parse(m[1]);
    } else {
      json = JSON.parse(raw);
    }
    await api("/restore", { method: "POST", body: JSON.stringify(json) });
    setMsg("Backup restored!");
    await onSaved();
  };

  const toggleMonthlyReminder = async (checked) => {
    await api("/business", {
      method: "PATCH",
      body: JSON.stringify({ autoBackupMonthly: checked }),
    });
    setMsg(checked ? "Monthly backup reminder enabled (every 30 days)" : "Monthly backup reminder paused");
    await onSaved();
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t.settings}</h1>
          <p>Personal Edition — Unlimited companies, users & features unlocked</p>
        </div>
      </div>

      {msg && <div className="badge badge-green" style={{ marginBottom: 14, padding: "8px 12px" }}>{msg}</div>}

      <div className="grid-2">
        <form className="card" onSubmit={saveBusiness}>
          <div className="card-head"><h3>Active Brickfield / Company Settings</h3></div>
          <div className="form-grid">
            <div className="field">
              <label>Business Name</label>
              <input value={form.businessName || ""} onChange={(e) => setForm({ ...form, businessName: e.target.value })} />
            </div>
            <div className="field">
              <label>Financial Year Label</label>
              <input value={form.activeFinancialYear || "2026-27"} onChange={(e) => setForm({ ...form, activeFinancialYear: e.target.value })} />
            </div>
            <div className="field">
              <label>Opening Cash (₹)</label>
              <input type="number" value={form.openingCash ?? 0} onChange={(e) => setForm({ ...form, openingCash: e.target.value })} />
            </div>
            <div className="field">
              <label>Opening Bank / Online (₹)</label>
              <input type="number" value={form.openingOnline ?? 0} onChange={(e) => setForm({ ...form, openingOnline: e.target.value })} />
            </div>
            <div className="field">
              <label>WhatsApp Day Book Recipient</label>
              <input value={form.whatsappNumber || ""} placeholder="10-digit mobile" onChange={(e) => setForm({ ...form, whatsappNumber: e.target.value })} />
            </div>
            <div className="field">
              <label>GSTIN / Phone</label>
              <input value={form.phone || ""} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </div>
            <div className="field full">
              <label>Address</label>
              <input value={form.address || ""} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            </div>
          </div>
          {["owner", "manager"].includes(user.role) && (
            <button className="btn btn-primary" style={{ marginTop: 14 }}>Save Company Settings</button>
          )}
        </form>

        <div className="card">
          <div className="card-head"><h3>Multi-Company & Backup</h3></div>
          {user.role === "owner" && (
            <>
              <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
                <input
                  style={{ flex: 1, padding: 8, borderRadius: 8, border: "1px solid #cbd5e1" }}
                  placeholder="New brickfield / yard name..."
                  value={newCompName}
                  onChange={(e) => setNewCompName(e.target.value)}
                />
                <button className="btn btn-primary" onClick={addCompany}>+ Add Site</button>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
                <button className="btn btn-primary" onClick={downloadVisualBackup}>
                  <Download size={14} /> Download App-View Backup (.html)
                </button>
                <button className="btn" onClick={downloadBackup}>
                  <Download size={14} /> JSON Backup (.json)
                </button>
                <label className="btn" style={{ cursor: "pointer" }}>
                  Restore Backup (.html / .json)
                  <input type="file" accept=".json,.html,.htm" style={{ display: "none" }} onChange={restoreBackup} />
                </label>
              </div>
              <div
                style={{
                  background: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  borderRadius: 8,
                  padding: "10px 12px",
                  marginBottom: 12,
                  fontSize: 12.5,
                  color: "#334155",
                }}
              >
                <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={company?.autoBackupMonthly !== false}
                    onChange={(e) => toggleMonthlyReminder(e.target.checked)}
                  />
                  Monthly Backup Reminder (every 30 days)
                </label>
                <div style={{ marginTop: 6, color: "#64748b" }}>
                  Last Backup: <b>{company?.lastBackupAt ? String(company.lastBackupAt).slice(0, 10) : "Never"}</b>
                  {company?.lastBackupAt && (
                    <>
                      {" · "}Next Monthly Due:{" "}
                      <b>
                        {new Date(new Date(company.lastBackupAt).getTime() + 30 * 24 * 60 * 60 * 1000)
                          .toISOString()
                          .slice(0, 10)}
                      </b>
                    </>
                  )}
                </div>
              </div>
            </>
          )}
          <div style={{ fontSize: 13, color: "#64748b" }}>
            Companies configured: {companies.length}. Signed in as <b>{user.name}</b> ({user.role}).
          </div>
        </div>
      </div>

      {user.role === "owner" && (
        <div className="card">
          <div className="card-head"><h3>Team & Munshi Accounts</h3></div>
          <form onSubmit={createUser} style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
            <input placeholder="Name" value={newUser.name} onChange={(e) => setNewUser({ ...newUser, name: e.target.value })} required style={{ padding: 8, borderRadius: 8, border: "1px solid #cbd5e1" }} />
            <input placeholder="4-6 digit PIN" value={newUser.pin} onChange={(e) => setNewUser({ ...newUser, pin: e.target.value })} required pattern="[0-9]{4,6}" style={{ padding: 8, borderRadius: 8, border: "1px solid #cbd5e1" }} />
            <select value={newUser.role} onChange={(e) => setNewUser({ ...newUser, role: e.target.value })} style={{ padding: 8, borderRadius: 8, border: "1px solid #cbd5e1" }}>
              <option value="accountant">Munshi / Accountant</option>
              <option value="manager">Manager</option>
              <option value="staff">Yard Staff</option>
            </select>
            <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 13 }}>
              <input type="checkbox" checked={newUser.readOnly} onChange={(e) => setNewUser({ ...newUser, readOnly: e.target.checked })} /> Read-only
            </label>
            <button className="btn btn-primary">+ Add User</button>
          </form>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Name</th><th>Role</th><th>Mode</th><th>Status</th><th>Toggle</th></tr></thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u._id}>
                    <td><b>{u.name}</b></td>
                    <td>{u.role}</td>
                    <td>{u.readOnly ? "Read-only" : "Read/Write"}</td>
                    <td><span className={`badge ${u.active ? "badge-green" : "badge-red"}`}>{u.active ? "Active" : "Disabled"}</span></td>
                    <td>
                      {u.role !== "owner" && (
                        <button
                          className="btn btn-sm"
                          onClick={async () => {
                            await api(`/users/${u._id}`, { method: "PATCH", body: JSON.stringify({ active: !u.active }) });
                            setUsers(await api("/users"));
                          }}
                        >
                          {u.active ? "Disable" : "Enable"}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
