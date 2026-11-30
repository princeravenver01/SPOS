# Live QA Remediation Design

## Intent

Remediate the actionable findings in the November 6-11, 2026 live QA report without discarding the reliability work already present in the uncommitted workspace. The release must prevent invalid money records at the API boundary, keep reports and shift views consistent after reload, and preserve ticket/receipt data through normal POS workflows.

## Goals

- Exclude open tickets from sales dashboards and sales reports while retaining paid/refunded audit behavior.
- Reject negative order totals and under-collected payment sets in both create and ticket-checkout APIs; make the POS show the same rules before submission.
- Preserve branch, device, pax, discount, totals, and item snapshots when tickets are split or merged.
- Apply Manila business dates consistently.
- Complete an inventory count using the values currently visible in the count screen and log stock history.
- Keep open shifts visible and show current shift sales from finalized orders.
- Use employee display names and modifier/variant details on receipts.
- Correct the category-report columns, discount names, blank payment labels, VAT wording/calculation, and manual catalog refresh.

## Non-goals

- Deleting QA data or changing live credentials without explicit replacement values.
- Changing the intentional 30-minute admin timeout.
- Inventing Senior/PWD VAT-exemption policy.
- Making a cloud-hosted Hostinger server connect directly to a private-LAN printer.
- Automatically creating missing destination-branch products for stock transfers.

## Constraints

- The current checkout is already on `codex/production-reliability` with extensive uncommitted deployed work; a clean worktree would omit that state.
- Existing user changes must be preserved.
- Production data is not mutated during implementation or automated verification.
- Money comparisons use cent precision and server-side validation is authoritative.

## Approaches

1. UI-only guards. Fast, but direct API/offline submissions could still create corrupt orders. Rejected.
2. Route-local patches. Safer, but duplicates money rules and makes split/merge/report behavior drift again. Rejected.
3. Small pure helpers plus route/UI integration. Chosen because it gives testable money, report, ticket-total, shift-summary, and receipt-format contracts while keeping the existing architecture.

## Design

- Add pure backend helpers for finalized-order SQL predicates, order/payment validation, and proportional split totals.
- Add pure POS helpers for capped discounts, discounted tax bases, totals, and exact split-payment checks.
- Apply the helpers in order creation, ticket checkout, split, merge, dashboard, and reports.
- Pass current inventory-count values to completion and persist/apply them in one transaction.
- Extend current-shift lookup with finalized-order aggregates and render them in Shift Management.
- Preserve and render customization snapshots on receipts and reprints.
- Refresh the POS catalog on Sync and prefer current product data over stale page-tile snapshots.

## Success Criteria

- Regression tests fail against the pre-fix behavior and pass after implementation.
- All database-free backend/admin/POS tests pass.
- Backend syntax checks and both Vite production builds succeed.
- Existing MySQL integration tests are reported separately if credentials remain unavailable.
