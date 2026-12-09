# BrickField Hisab — Brickfield & Kiln ERP

A complete, synchronized brickfield (`Eent Bhatta`) accounting, inventory, and kiln operations web app — with **every module unlocked for personal use** and **real-time cross-module synchronization** (editing or voiding any record anywhere immediately updates Party Ledgers, Stock, Cash/Bank Day Book, Wages, Holders, Dashboard, and Financial Reports).

## Features Included

- **Home & Analytics Dashboard**: Live Today's Sales & Purchases, Cash & Bank/Online position, Receivables (`Dr`) & Payables (`Cr`), 7-day sales/purchase trend chart, brick-type breakdown, low-stock & reminder alerts, and clickable Recent Entries.
- **Day Book (`Roznamcha`) & WhatsApp Summary**: Dual Cash + Online/Bank opening/closing balances, Cash ↔ Bank contra transfers, photo/video proof previews, and 1-click Copy / Send WhatsApp Daily Summary.
- **Party Khata & Ledger (`Customers, Dealers, Suppliers, Labour, Contractors`)**: Unlimited parties with `Dr`/`Cr` opening balances, live chronological statement, FIFO invoice settlement (`Paid`/`Partial`/`Unpaid`), inline Edit from inside the ledger, CSV export, Print/PDF, and WhatsApp reminders.
- **Serial-Numbered Sales & Purchases**: Auto-serial `INV-` & `PUR-` bills, inline party creation, multi-godown stock deduction/addition, tractor rent, payment proof attachments, and printable bill preview.
- **Payments & Vouchers**: Receipts, Supplier/Labour Payouts, Advances, Advance Adjustments (validated against available advance), and timestamped photo/video proof attachments.
- **Raseed, Pather, Kachi Bhari & Brick Machine Register**: Track moulding (`pather`), stacking/loading (`bharai`), brick machine standing, and unloading (`nikashi`) — automatically updates both **Labour Khata** and **Godown Stock**.
- **Jalai Register**: Track firing rounds (`Gher`/`Paya`), kiln types (`Zigzag`/`Hoffmann`/`Fixed Chimney`), coal/fuel consumption, kacha bricks fired, and `Awaal`/`Doem`/`Teem` output yield directly into Stock.
- **Items & Multi-Godown Stock Journal**: Live matrix across multiple yards/godowns, transfers, manual adjustments, low-stock alerts, and stock valuation.
- **Geda, Tractor & Driver Register**: Manage tractors, drivers, customer delivery charges, and hired contractor trips.
- **Attendance, Wages & Money-With-People (`Holders`)**: Daily 1-click attendance sheet, unified worker wage ledger (`Attendance + Raseed + Wages - Payments`), and Holder cash tracking (`give`, `return`, `spent` — `spent` atomically syncs with Expenses & P&L).
- **Expenses, Leads & Reminders**: Direct + holder-linked expenses, lead enquiry pipeline with 1-tap Call / WhatsApp / Convert-to-Sale, and due-date reminders.
- **Financial Reports & Audit Log**: Profit & Loss (`P&L`), Balance Sheet, Party Outstanding, immutable Audit Log, Excel (`.xls`), CSV, and Print/PDF exports.
- **Multi-Company, Bilingual (`Hindi / English`), Team Permissions & Backup**: Switch brickfields/financial years, add Munshi/Manager/Staff PIN accounts with read-only or module permissions, and download/restore full JSON backups.

## Quick Start (Zero-Config Local Mode or MongoDB)

Requirements: Node.js 20+ (MongoDB is **optional** — if `MONGODB_URI` is not set, data is automatically persisted locally in `data/brickfield-hisab.json`).

1. Install dependencies:
   ```bash
   npm install
   ```
2. Optional: Copy `.env.example` to `.env` if you want to connect MongoDB (`MONGODB_URI`) or customize `JWT_SECRET` / `PORT`.
3. Run development server (API + Vite):
   ```bash
   npm run dev
   ```
   Open `http://localhost:5173`.
4. Production build & run:
   ```bash
   npm run build
   npm start
   ```
5. Run automated cross-module sync tests:
   ```bash
   npm test
   ```
