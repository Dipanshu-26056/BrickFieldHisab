# Bhatta Hisab Cloud

A mobile-friendly, bilingual (Hindi/English) web app/PWA starter for one brickfield and one kiln. It is designed to run on a PC browser and Android browser; Android users can install the website from Chrome's **Add to Home screen** menu. All signed-in devices use the same MongoDB-backed API.

## Included in this build

- Owner setup and individual accountant PIN login (PIN hashes use bcrypt; API sessions use signed JWTs).
- Customer and dealer records with opening dues.
- Awaal, Doem, Teem sales, variable per-1,000 rates and separately recorded tractor charges.
- FIFO allocation of normal payments against oldest outstanding charges.
- Separate advances and explicit manual advance-adjustment entries.
- Expenses with paid/unpaid status and cash/online mode.
- Money-with-people records and transaction categories.
- Wage entries for fixed weekly, per-1,000 and work-based labour; wage payments.
- Tractor, driver and delivery records.
- Daily sales dashboard, cashbook endpoint, date-range summary reports.
- Owner-only voiding, audit events, and downloadable JSON backup.
- Hindi/English UI labels and installable PWA manifest.

## Important scope choices from your requirements

- One brickfield and one kiln.
- Three brick types; rates can vary per sale.
- Dealer sales are recorded only in the dealer's account.
- Separate transport charge.
- Multiple tractors; drivers are paid monthly.
- Labour is paid weekly; fixed and production-based methods are supported.
- Do **not** enable stock balance or daily production tracking in this version, as you explicitly said you do not want those.
- No offline synchronization; internet is available.
- Target accounting start: 1 April 2027. Enter notebook opening dues and opening cash during setup.

## Run locally

Requirements: Node.js 20+ and MongoDB (local or hosted).

1. Copy `.env.example` to `.env`.
2. Set `MONGODB_URI` to your MongoDB connection string.
3. Set `JWT_SECRET` to a unique random secret of at least 32 characters.
4. Install dependencies: `npm install`
5. Start development: `npm run dev`
6. Open `http://localhost:5173`.

For production, set `CLIENT_ORIGIN` to your deployed website origin, build with `npm run build`, and serve the built `dist` directory from a static host or configure your reverse proxy. Run `npm start` for the API.

## Deployment needed before real use

This archive is source code, not a live hosted service. To make it available on your PC and phones, deploy the API and website and attach a managed MongoDB database. You must own the hosting and database accounts. HTTPS is required for secure browser/PWA use.

Recommended production controls:
- Managed MongoDB with daily automated backups and restore drills.
- HTTPS, strong JWT secret, firewall, database network allowlist.
- Rate limiting and monitoring at the reverse proxy.
- Owner recovery process and separate accountant accounts.
- Export a backup before any bulk import or correction.
- Reconcile the app against the notebook for at least several sample transactions before using real accounts.

## Accounting cautions / items to finish before production

This is a runnable foundation, not yet certified accounting software. In particular:
- The current FIFO ledger engine allocates payments in chronological order at query time. A production release should store explicit allocation rows so historical payment allocation remains reproducible if entries are backdated.
- Advance-adjustment entries need a UI flow that enforces the party's available advance and records the target sale(s); add this before relying on it.
- Delivery records are currently operational records; transport charges should be posted through the linked sale to avoid duplicate income.
- Wage accrual and wage-payment matching needs a dedicated worker ledger before calculating payable balances.
- Money-with-people `spent` entries need to create exactly one expense record and settle against the person's advance; this needs a single atomic workflow before live use.
- Add request rate limiting, PIN attempt throttling, password/PIN reset and session revocation, automated backup scheduling, restore validation, and integration tests before production.
- Do not expose the API directly to the public internet without HTTPS, rate limiting, and deployment hardening.

## Data model

Each business record is stored as an append-only `Record` with `kind`, `date`, `data`, `createdBy`, and void metadata. Voiding does not delete the original record. The `Audit` collection records who performed important actions. All devices query the same API/database.
