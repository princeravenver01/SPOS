# SPOS Production Reliability Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the deployed SPOS resilient to the Nov. 7 pilot failures while preserving existing production data.

**Architecture:** Add small pure boundary helpers with Node tests, then use them from the existing React and Express code. Keep order/stock changes transactional, make shift selection device-first, and share report branch/date behavior across report screens.

**Tech Stack:** React 19, Vite 8, Express 5, mysql2, Node built-in test runner

**Spec:** `docs/superpowers/specs/2026-11-08-production-reliability-design.md`

## Global Constraints

- No new runtime dependencies.
- Preserve existing uncommitted deployment work.
- Do not mutate or deploy to production during implementation.
- Asia/Manila is the business timezone.
- Tracked stock must never be reduced below zero.

## Review Focus

- A 500/HTML/object response from a list API leaves the POS usable and visibly reports the load failure.
- A device with an assigned open shift never adopts an unrelated legacy cashier shift.
- Midnight in Manila produces the correct local report date and SQL range.
- All report endpoints apply `branchId` without breaking parameter order in aggregate/detail queries.
- Concurrent or repeated checkout cannot make base or variant stock negative.

---

### Task 1: Safe list API boundaries and VAT normalization

**Files:**
- Create: `pos_frontend/src/utils/apiData.js`
- Create: `pos_frontend/test/apiData.test.mjs`
- Modify: `pos_frontend/src/components/ItemsGrid.jsx`
- Modify: `pos_frontend/src/components/PosTerminal.jsx`
- Modify: `frontend/src/components/AdminSettings.jsx`

**Interfaces:**
- Produces: `readJsonArray(response, label)` and `normalizeTax(tax)`.

- [ ] Write tests for valid arrays, object error payloads, non-OK responses, and snake_case VAT fields.
- [ ] Run the tests and confirm they fail because the helpers do not exist.
- [ ] Implement the helpers and wire list fetches to preserve arrays and show recoverable errors.
- [ ] Run the focused tests and POS/admin builds.

### Task 2: Device-consistent shift restoration

**Files:**
- Create: `backend/lib/shiftScope.js`
- Create: `backend/test/shift-scope.test.js`
- Modify: `backend/routes/shifts.js`
- Modify: `pos_frontend/src/components/PosTerminal.jsx`
- Modify: `pos_frontend/src/components/ShiftManagement.jsx`

**Interfaces:**
- Consumes: branch, cashier, and optional POS device IDs.
- Produces: deterministic device-first shift lookup and conflict-safe legacy fallback.

- [ ] Write tests for device match, legacy cashier fallback, and conflicting device ownership.
- [ ] Run the tests and confirm RED.
- [ ] Implement query selection and pass `pos_device_id` from the POS.
- [ ] Re-fetch the authoritative current shift after opening instead of trusting transient UI state.
- [ ] Run focused and backend tests.

### Task 3: Manila-local dates and branch-aware reports

**Files:**
- Create: `frontend/src/utils/reportFilters.js`
- Create: `frontend/test/reportFilters.test.mjs`
- Create: `frontend/src/components/reports/ReportBranchFilter.jsx`
- Modify: `frontend/src/components/reports/Admin*.jsx`
- Create: `backend/lib/reportFilters.js`
- Create: `backend/test/report-filters.test.js`
- Modify: `backend/routes/reports.js`

**Interfaces:**
- Produces: local `YYYY-MM-DD` formatting, branch query construction, and SQL branch predicates.

- [ ] Write tests covering Manila midnight, All Branches, a selected branch, and parameter ordering.
- [ ] Run the tests and confirm RED.
- [ ] Implement shared utilities/component.
- [ ] Replace UTC date initialization/navigation and add the branch selector/query parameter to every report.
- [ ] Apply the branch predicate to every report endpoint and detail query.
- [ ] Run focused tests and admin build.

### Task 4: Atomic, variant-aware inventory deduction

**Files:**
- Create: `backend/services/inventoryService.js`
- Create: `backend/test/inventory-service.test.js`
- Modify: `backend/routes/orders.js`

**Interfaces:**
- Produces: `deductTrackedStock(connection, item, context)` with insufficient-stock errors and inventory history.

- [ ] Write tests for untracked items, sufficient base stock, insufficient base stock, sufficient variant stock, and insufficient variant stock.
- [ ] Run the tests and confirm RED.
- [ ] Implement conditional SQL updates and inventory history.
- [ ] Replace both direct-sale and saved-ticket checkout deduction loops.
- [ ] Map insufficient stock to HTTP 409 while rolling back the order transaction.
- [ ] Run focused and backend tests.

### Task 5: Branch-correct dashboard product totals

**Files:**
- Create: `backend/test/dashboard-branch-products.test.js`
- Modify: `backend/routes/dashboard.js`

**Interfaces:**
- Consumes: each branch row.
- Produces: `totalProducts` and `lowStockAlerts` scoped to that branch.

- [ ] Write a failing route/query contract test for per-branch counts.
- [ ] Implement grouped product counts joined by branch.
- [ ] Run focused and backend tests.

### Task 6: Full verification and deployable artifacts

**Files:**
- Modify only generated `frontend/dist`, `pos_frontend/dist`, and `hostinger_deploy/public_html` artifacts through the existing build script.

**Interfaces:**
- Consumes: all completed source tasks.
- Produces: locally verified Hostinger-ready artifacts; no live deployment.

- [ ] Run all backend and frontend unit tests.
- [ ] Run POS and admin lint/build commands.
- [ ] Re-run tests after builds and inspect the final diff for unrelated changes.
- [ ] Build the Hostinger package and verify the generated asset references exist.

