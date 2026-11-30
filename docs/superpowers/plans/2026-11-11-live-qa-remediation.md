# Live QA Remediation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Correct the actionable money, reporting, ticket, inventory, shift, receipt, and refresh failures found by live QA.

**Architecture:** Introduce small pure helpers at the POS and API boundaries, then integrate them into the existing routes and React screens. Keep server validation authoritative and use the same canonical finalized-order and total semantics everywhere.

**Tech Stack:** Node.js CommonJS API, MySQL, React 19, Vite, Node test runner

**Spec:** `docs/superpowers/specs/2026-11-11-live-qa-remediation-design.md`

## Global Constraints

- Preserve all existing uncommitted work in `C:\SPOS`.
- Do not mutate live Hostinger data or credentials during implementation.
- Compare currency at cent precision.
- Paid and refunded orders are finalized; open orders are not sales.

## Review Focus

- Empty, malformed, negative, overpaid, and underpaid payment arrays.
- Fixed and percentage discounts at, below, and above subtotal.
- Split/merge rounding where cents must still reconcile to the original total.
- Legacy rows with null display names, customization, branch, or device fields.
- Open shifts whose device is null and whose aggregate period has no finalized orders.

---

### Task 1: Money and finalized-sales invariants

**Files:**
- Create: `backend/lib/orderMoney.js`
- Create: `backend/lib/reportOrders.js`
- Create: `backend/test/order-money.test.js`
- Create: `backend/test/report-orders.test.js`
- Create: `pos_frontend/src/utils/posMoney.js`
- Create: `pos_frontend/test/posMoney.test.mjs`
- Modify: `backend/routes/orders.js`
- Modify: `backend/routes/reports.js`
- Modify: `backend/routes/dashboard.js`
- Modify: `backend/lib/dashboardQueries.js`
- Modify: `pos_frontend/src/components/PosTerminal.jsx`
- Modify: `pos_frontend/src/components/CheckoutModal.jsx`

**Interfaces:**
- Produces: `normalizeOrderMoney`, `validatePayments`, `finalizedOrdersWhere`, `calculatePosMoney`, `paymentsMatchTotal`.

- [ ] Write failing tests for capped discounts, discounted VAT, invalid totals, exact payment sums, and finalized-order predicates.
- [ ] Run the focused tests and confirm they fail for missing helpers.
- [ ] Implement helpers and integrate them into create/checkout/report/dashboard/POS flows.
- [ ] Run focused and database-free backend/POS tests.

### Task 2: Ticket split/merge integrity

**Files:**
- Create: `backend/lib/ticketTotals.js`
- Create: `backend/test/ticket-totals.test.js`
- Modify: `backend/routes/orders.js`

**Interfaces:**
- Consumes: cent-safe money normalization from Task 1.
- Produces: proportional discount allocation whose per-ticket cents reconcile to the source order.

- [ ] Write failing tests for branch/device/pax metadata inputs and cent-reconciled proportional discounts.
- [ ] Run the focused tests and confirm failure.
- [ ] Copy ticket metadata and update gross, discount, net, and total amounts for split and merge.
- [ ] Run focused and backend database-free tests.

### Task 3: Inventory count and shift consistency

**Files:**
- Create: `backend/lib/inventoryCount.js`
- Create: `backend/test/inventory-count.test.js`
- Modify: `backend/routes/inventory_counts.js`
- Modify: `frontend/src/components/AdminInventoryCounts.jsx`
- Modify: `backend/lib/shiftScope.js`
- Modify: `backend/test/shift-scope.test.js`
- Modify: `pos_frontend/src/components/ShiftManagement.jsx`
- Modify: `pos_frontend/src/components/CheckoutModal.jsx`

**Interfaces:**
- Produces: normalized count updates and current-shift sales aggregates.

- [ ] Write failing tests for unsaved count values and finalized-order shift aggregates.
- [ ] Confirm focused failures.
- [ ] Persist visible count values inside completion and render/update shift sales summaries.
- [ ] Run focused and database-free suites.

### Task 4: Receipt and report presentation integrity

**Files:**
- Create: `backend/test/printer-format.test.js`
- Modify: `backend/services/printerService.js`
- Modify: `backend/routes/orders.js`
- Modify: `backend/routes/reports.js`
- Modify: `frontend/src/components/reports/AdminReceipts.jsx`
- Modify: `frontend/src/components/reports/AdminSalesByDiscount.jsx`
- Modify: `frontend/src/components/reports/AdminSalesByCategory.jsx`
- Modify: `frontend/src/components/AdminSettings.jsx`

**Interfaces:**
- Produces: receipt item detail lines and named discount/payment groups.

- [ ] Write failing tests for modifier/variant receipt detail formatting.
- [ ] Confirm focused failure.
- [ ] Use display names, preserve customization in reprints, group discount names, normalize blank payment labels, and align category headers.
- [ ] Run focused tests and admin/POS builds.

### Task 5: Catalog refresh and final verification

**Files:**
- Modify: `pos_frontend/src/components/ItemsGrid.jsx`
- Modify: `pos_frontend/src/components/PosTerminal.jsx`
- Modify: `pos_frontend/test/apiData.test.mjs`

**Interfaces:**
- Produces: a Sync-triggered catalog refresh and page tiles rendered from current product records.

- [ ] Write a failing pure-data test for preferring current products over stale tile snapshots.
- [ ] Confirm focused failure.
- [ ] Integrate a catalog refresh key and current-product tile rendering.
- [ ] Run all database-free tests, syntax checks, linters, and production builds.
