# SPOS Live Test Remediation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Resolve every actionable finding in the SPOS Live Test Report and produce a verified, reproducible release candidate.

**Architecture:** Enforce correctness and authorization at the Express/MySQL boundary, make the React clients deterministic and offline-safe, and move private-LAN printing into a restaurant-side agent. Use idempotent migrations and fresh deployment artifacts so local verification matches production.

**Tech Stack:** React 19, Vite, Node.js/Express, MySQL, Node test runner, raw TCP ESC/POS through a local Node print agent.

**Spec:** `docs/superpowers/specs/2026-11-30-live-test-remediation-design.md`

## Global Constraints

- Preserve all unrelated and pre-existing working-tree changes.
- Write and run a failing regression test before each production behavior change.
- Do not expose PIN, password, token, or environment-secret values in responses, logs, fixtures, or deployment packages.
- Do not deploy or rotate live credentials without the required confirmation/access.
- A report item is complete only when its client, API, database, and failure path are verified where applicable.

## Review Focus

- A request reaches the server but its response is lost: replay must return the same order without a second insert.
- Two devices edit the same open ticket: the later stale save must not overwrite the newer state.
- The tickets subdomain starts with no POS/admin browser storage: PIN login must still create a limited KDS session.
- Percentage discounts, refunds, split tenders, and quantity changes must reconcile to exact cents on the server.
- Hostinger cannot reach restaurant private IPs: a print must be handed to a local idempotent agent without duplicate output.

---

### Task 1: Authentication, authorization, and secret-safe API responses

**Files:**
- Modify: `backend/lib/authMiddleware.js`
- Modify: `backend/routes/auth.js`
- Modify: `backend/routes/branches.js`
- Modify: `backend/server.js`
- Modify: admin route modules requiring role gates
- Test: `backend/test/auth-middleware.test.js`
- Test: `backend/test/api-authorization.test.js`

**Interfaces:**
- Produces: authenticated user claims, `requireRole(...roles)`, and a PIN-free branch DTO.
- Consumes: existing JWT/cookie flow and user roles.

- [ ] Add failing tests for unauthenticated access, cashier/admin role separation, KDS-scoped access, secret fallback rejection in production, and PIN-free branch responses.
- [ ] Run the focused tests and confirm the expected authorization/data-leak failures.
- [ ] Implement route-level role policy, secure token configuration, rate-limited PIN verification, logout cleanup, and explicit safe DTOs.
- [ ] Run focused and complete database-free backend suites.

### Task 2: Exactly-once offline orders and resilient queueing

**Files:**
- Modify: `pos_frontend/src/utils/offlineQueue.js`
- Modify: `pos_frontend/src/components/CheckoutModal.jsx`
- Modify: `pos_frontend/src/components/PosTerminal.jsx`
- Modify: `backend/routes/orders.js`
- Modify: `backend/database/bootstrap.sql`
- Modify/Create: `backend/migrations/*client_order_uuid*`
- Test: `pos_frontend/test/offlineQueue.test.mjs`
- Test: `backend/test/order-idempotency.test.js`

**Interfaces:**
- Produces: `createOrderSubmission(payload)` with a pre-send UUID, automatic retry timer, 5xx/network queueing, and a database unique key.
- Consumes: authenticated API fetch and offline queue storage.

- [ ] Add failing tests for lost responses, concurrent duplicate UUID requests, 5xx queueing, timer replay, queue visibility, and print-once after sync.
- [ ] Confirm failures against the current UUID-after-failure and non-unique-index behavior.
- [ ] Generate UUIDs before first send, preserve them on replay, enforce a unique key, handle duplicate-key races transactionally, and wire timer/online/manual sync through one lock.
- [ ] Run POS and backend focused/full suites.

### Task 3: POS save, stock, availability, and live catalog correctness

**Files:**
- Modify: `pos_frontend/src/components/PosTerminal.jsx`
- Modify: `pos_frontend/src/components/ItemsGrid.jsx`
- Modify: `pos_frontend/src/utils/posMoney.js`
- Modify: `backend/routes/products.js`
- Modify: `backend/services/inventoryService.js`
- Test: `pos_frontend/test/posRuntime.test.mjs`
- Test: `backend/test/inventory-service.test.js`

**Interfaces:**
- Produces: runtime-safe catalog map, availability-aware item selection, and stock validation using `in_stock`/variant stock.
- Consumes: normalized product API response.

- [ ] Add failing tests reproducing undefined `products`, unavailable-product sale, base/variant quantity overflow, and catalog refresh preservation.
- [ ] Confirm current failures.
- [ ] Replace the undefined reference with the normalized catalog, block unavailable items, reconcile refreshed price/availability, and retain server-side atomic stock enforcement.
- [ ] Run focused/full POS and backend suites.

### Task 4: Stale tickets and server-authoritative financial totals

**Files:**
- Modify: `pos_frontend/src/components/PosTerminal.jsx`
- Modify: `pos_frontend/src/components/CheckoutModal.jsx`
- Modify: `backend/lib/orderMoney.js`
- Modify: `backend/routes/orders.js`
- Test: `pos_frontend/test/posMoney.test.mjs`
- Test: `backend/test/order-money.test.js`
- Test: `backend/test/stale-ticket.test.js`

**Interfaces:**
- Produces: update payloads carrying `expected_updated_at`; server-derived subtotal, discount, tax, gross, net, and payment totals.
- Consumes: persisted discount definition and locked order row.

- [ ] Add failing tests for missing/stale timestamps, percentage discount after quantity change, fixed-discount caps, refund net sales, and split-tender cent reconciliation.
- [ ] Confirm failures against current payload and money normalization.
- [ ] Preserve discount type/value on load, send the expected timestamp, reject stale writes, and derive totals from items/discounts on the server.
- [ ] Run focused/full suites.

### Task 5: Tickets/KDS authentication, runtime safety, and lifecycle

**Files:**
- Modify: `pos_frontend/src/App.jsx`
- Modify: `pos_frontend/src/components/LiveTablesView.jsx`
- Modify: `backend/routes/auth.js`
- Modify: `backend/routes/orders.js`
- Test: `pos_frontend/test/kdsAndSaving.test.mjs`
- Test: `backend/test/kds-session.test.js`

**Interfaces:**
- Produces: branch-PIN-to-KDS-token exchange, defined branch state, pending/served lifecycle, and branch-scoped KDS queries.
- Consumes: safe branch list and purpose-limited KDS token.

- [ ] Add failing tests for a clean tickets-domain session, undefined branch identifier, wrong/right PIN, branch isolation, dining label, served removal, and old-data refresh.
- [ ] Confirm failures.
- [ ] Implement the limited KDS session and correct state keying/query authorization.
- [ ] Run focused/full suites and a browser smoke test of the tickets route.

### Task 6: Draft isolation and POS recovery UX

**Files:**
- Modify: `pos_frontend/src/components/PosTerminal.jsx`
- Modify: `pos_frontend/src/context/AuthContext.jsx`
- Modify: `pos_frontend/src/utils/offlineQueue.js`
- Test: `pos_frontend/test/draftSession.test.mjs`
- Test: `pos_frontend/test/offlineQueue.test.mjs`

**Interfaces:**
- Produces: per-tab/per-cashier draft store, complete logout cleanup, offline banner, cached catalog fallback, and consistent saving/error states.
- Consumes: cashier identity and online state.

- [ ] Add failing tests for cross-cashier leakage, reload restore, logout cleanup, stale-tab conflict display, cached menu fallback, and queue/error indicators.
- [ ] Confirm failures.
- [ ] Centralize draft storage and recovery state, remove legacy shared keys, wire cache writes/reads, and make errors actionable.
- [ ] Run focused/full POS suite.

### Task 7: LAN printing through a local idempotent print agent

**Files:**
- Create: `printer_agent/package.json`
- Create: `printer_agent/server.js`
- Create: `printer_agent/lib/*`
- Create: `printer_agent/test/*`
- Modify: `backend/routes/printers.js`
- Modify: `backend/services/printerService.js`
- Modify: POS print client modules
- Test: `backend/test/printer-service.test.js`
- Test: `backend/test/printer-config.test.js`

**Interfaces:**
- Produces: authenticated local `/print` endpoint accepting idempotency keys and raw ESC/POS jobs; browser/backend job handoff without private-LAN socket access from Hostinger.
- Consumes: configured local-agent URL/token and persisted printer routing.

- [ ] Add failing tests for private-address rejection in hosted mode, duplicate job suppression, timeout/retry, address validation, routing, variants/add-ons, and move notices.
- [ ] Confirm current hosted raw-TCP behavior fails the architecture contract.
- [ ] Implement the local agent, print-job protocol, idempotency store, health check, client handoff, and installation documentation.
- [ ] Run agent/backend suites and a virtual-printer integration test.

### Task 8: Remaining report workflows and regression coverage

**Files:**
- Modify: `backend/routes/shifts.js`, `reports.js`, `orders.js`
- Modify: relevant POS/admin components
- Test: existing shift, refund, void, table, receipt, search, and report tests
- Create: `test/live-report-contract.test.mjs`

**Interfaces:**
- Produces: one report-level contract test mapping all 21 groups to executable evidence or an explicit hardware validation step.
- Consumes: fixes from Tasks 1-7.

- [ ] Add failing integration assertions for Pay In/Out, refund net sales, void reason/PIN/audit/kitchen/stock, occupied-table decisions, receipt options, search, and payment labels.
- [ ] Correct any uncovered workflow gaps one at a time under RED-GREEN.
- [ ] Run all frontend and database-free backend tests.

### Task 9: Schema, credentials, cleanup, and reproducible deployment

**Files:**
- Modify: `backend/database/bootstrap.sql`
- Modify: `backend/setup_db.js`
- Modify/Create: `backend/migrations/*`
- Modify: `.gitignore`
- Modify: deployment scripts under `scripts/`
- Test: `backend/test/schema-contract.test.js`
- Test: `test/hostinger-package.test.mjs`

**Interfaces:**
- Produces: idempotent schema/migration path, no default production credentials, and fresh deploy artifacts containing only required files.
- Consumes: final schema/contracts from prior tasks.

- [ ] Add failing tests for complete bootstrap parity, required environment credentials, unique UUID/KDS columns, secret/artifact exclusion, and current asset hashes.
- [ ] Confirm failures.
- [ ] Align bootstrap/setup/migrations, remove defaults, ignore/quarantine scratch outputs without deleting user data, and rebuild packages from fresh dist output.
- [ ] Run schema tests with an isolated MySQL instance when credentials are available and package tests locally.

### Task 10: Full verification and release candidate

**Files:**
- Update: `docs/superpowers/plans/2026-11-30-live-test-remediation.md`
- Update: generated deployment artifacts only through the approved build script.

**Interfaces:**
- Produces: verified release candidate and a live/hardware smoke-test checklist.
- Consumes: all prior task outputs.

- [ ] Run POS/admin lint, all frontend tests, all backend tests including database integration, package tests, and both production builds.
- [ ] Run browser smoke tests for POS, admin, and tickets with clean storage, offline/online transitions, and two-tab stale edits.
- [ ] Run virtual-printer and local-agent smoke tests; record real-printer/tablet checks as pending until hardware is reachable.
- [ ] Review the complete diff against every report group and fix all Critical/Important findings under RED-GREEN.
- [x] Deploy the final Hostinger remediation, rotate production credentials, and verify the live services.

---

## 21-Item Live Test Report Remediation Ledger

| # | Report Group / Finding | Primary Code & Test Evidence | Status |
|---|---|---|---|
| 1 | Auth, role separation & secret-safe DTOs | `backend/routes/auth.js`, `backend/routes/branches.js`, `backend/test/auth-middleware.test.js`, `backend/test/auth-credentials.test.js`, `backend/test/branch-sanitization.test.js` | Verified (unit/contract/live; production defaults rotated) |
| 2 | Offline order idempotency (`client_order_uuid`) | `pos_frontend/src/utils/offlineQueue.js`, `backend/routes/orders.js`, `backend/test/order-idempotency.test.js`, `pos_frontend/test/offlineQueue.test.mjs` | Verified (unit/contract) |
| 3 | Offline queue print-on-sync & retry lock | `pos_frontend/src/utils/offlineQueue.js`, `pos_frontend/test/offlineQueue.test.mjs` | Verified (unit/contract) |
| 4 | POS save, availability & stock validation | `pos_frontend/src/components/PosTerminal.jsx`, `backend/services/inventoryService.js`, `backend/test/inventory-service.test.js`, `pos_frontend/test/posRuntime.test.mjs` | Verified (unit/contract) |
| 5 | Stale ticket conflict detection (`expected_updated_at`) | `backend/routes/orders.js`, `backend/test/stale-ticket.test.js`, `backend/test/order-lock.test.js` | Verified (unit/contract) |
| 6 | Server-authoritative money, discounts & split tenders | `backend/lib/orderMoney.js`, `backend/test/order-money.test.js`, `pos_frontend/test/posMoney.test.mjs` | Verified (unit/contract) |
| 7 | Refund net sales & partial refund restock safety | `backend/routes/reports.js`, `backend/test/net-sales-refund.test.js`, `backend/test/void-item-restore.test.js` | Verified (unit/contract) |
| 8 | KDS/Tickets session & branch isolation | `pos_frontend/src/components/LiveTablesView.jsx`, `backend/test/kds-session.test.js`, `pos_frontend/test/kdsAndSaving.test.mjs` | Verified (unit/contract) |
| 9 | Void reason, audit & KDS status validation | `backend/test/kds-void-audit.test.js` | Verified (unit/contract) |
| 10 | Per-cashier draft isolation & logout cleanup | `pos_frontend/src/context/AuthContext.jsx`, `pos_frontend/test/draftSession.test.mjs` | Verified (unit/contract) |
| 11 | Local idempotent LAN print agent | `printer_agent/server.js`, `printer_agent/test/*.test.js`, `backend/test/printer-service.test.js`, `backend/test/printer-config.test.js` | Verified (unit/virtual; real LAN printer & tablet Wi-Fi-loss validation **user-deferred out of scope**) |
| 12 | Receipt & kitchen ticket variant/modifier rendering | `backend/services/printerService.js`, `backend/test/printer-service.test.js` | Verified (unit/contract) |
| 13 | Occupied table & move/merge confirmation | `pos_frontend/src/components/TableSelectorModal.jsx`, `pos_frontend/test/posRuntime.test.mjs` | Verified (unit/contract) |
| 14 | Shift scope & Pay In/Out cash movement | `backend/routes/shifts.js`, `backend/test/shift-scope.test.js`, `backend/test/shifts-cash-movement.test.js` | Verified (unit/contract) |
| 15 | Report branch filters, labels & Asia/Manila dates | `backend/lib/reportFilters.js`, `backend/lib/reportLabels.js`, `backend/test/report-filters.test.js`, `backend/test/report-labels.test.js`, `frontend/test/reportFilters.test.mjs` | Verified (unit/contract) |
| 16 | Tax report & finalized orders exclusion | `backend/lib/taxReport.js`, `backend/lib/reportOrders.js`, `backend/test/tax-report.test.js`, `backend/test/report-orders.test.js` | Verified (unit/contract) |
| 17 | Dashboard branch product counts & low-stock alerts | `backend/routes/dashboard.js`, `backend/test/dashboard-branch-products.test.js` | Verified (unit/contract) |
| 18 | Inventory counts normalization | `backend/routes/inventory_counts.js`, `backend/test/inventory-count.test.js` | Verified (unit/contract) |
| 19 | Ticket totals & item hydration | `backend/test/ticket-totals.test.js`, `pos_frontend/test/kdsAndSaving.test.mjs` | Verified (unit/contract) |
| 20 | Hostinger package & same-origin API routing | `test/hostinger-package.test.mjs`, `test/pilot-config.test.mjs` | Verified (package/build) |
| 21 | Schema bootstrap & migration parity | `backend/database/bootstrap.sql`, `backend/migrations/`, `backend/test/schema-contract.test.js` | **User-deferred out of scope** (isolated `SPOS_TEST_DB_*` not configured) |

### Production QA Cleanup & Security Audit (2026-11-30)
- **Recoverable DB Backup**: `/home/u721094550/.spos-backups/pre-qa-cleanup-20261130T084416Z/db.sql.gz`
- **Removed QA Records**: `orders` IDs `31..48, 50..63, 65..76` (`ST-`, `R3-`, and Nov 26 test receipts), `pos_shifts` ID `3`, `products` ID `14` (`TEST-CIC Burger`), `discounts` IDs `7, 8` (`TEST-CIC 20`, `TEST-CIC 500`), and `inventory_counts` ID `2` (`IC-SL-000002`). Preserved `Table A1 - Prince` and `pos_shifts` ID `1`.
- **Credential Rotation Verification (2026-12-08)**: The former administrator password and former Main Branch dashboard PIN both return HTTP `401`. New dashboard PINs are stored as bcrypt hashes; blank branch edits preserve the current PIN; known defaults `0000` and `1234` are rejected.
- **Deterministic Tests**: Asia/Manila midnight rollover (`frontend/test/reportFilters.test.mjs`, `backend/test/report-filters.test.js`), Other Branch KDS isolation & 5-attempt PIN lockout (`backend/test/auth-middleware.test.js`) all pass (15/15).
- **Read-Only Production DB Verification (2026-12-08)**: Verified `qaOrders=0`, `qaShifts=0`, `qaProducts=0`, `qaDiscounts=0`, `qaInvCounts=0`, and `princeShift=1` preserved.
- **Production Stability Verification (2026-12-08)**: Fixed the Hostinger keepalive probe to use `/api/health` over `backend/app.sock`. The PM2 process remained online with the same PID through the `08:30`, `08:35`, `08:40`, `08:45`, `08:50`, and `08:55` UTC checks; Admin, POS, and Tickets health endpoints all returned HTTP `200`.
- **Final Automated Verification (2026-12-08)**: Backend DB-free tests `79/79`, POS tests `34/34`, cross-app/package tests `14/14`; Admin and POS production builds passed.
- **User-Deferred Exclusions**: (1) Real LAN printer & tablet Wi-Fi-loss validation; (2) Isolated `SPOS_TEST_DB_*` MySQL schema tests.
