# SPOS Live Test Remediation Design

## Intent

Bring the local SPOS codebase and the deployed POS, admin, and tickets applications into conformance with every actionable item in the 26 November 2026 Live Test Report. Success means the reported behavior is fixed at the source, protected by regression tests, deployable from one reproducible package, and then validated against the live domains and restaurant hardware.

## Goals

- Prevent duplicate, ghost, stale, or financially incorrect orders in online and offline workflows.
- Make POS save, checkout, KDS, table, void, refund, shift, stock, receipt, search, and draft workflows reliable.
- Require authenticated, role-authorized access without leaking PINs or default credentials.
- Support recoverable offline operation with visible queue state, automatic retry, cached catalog data, and exactly-once replay.
- Route LAN printing through a restaurant-side print agent instead of expecting Hostinger to reach private IP addresses.
- Produce an idempotent database migration and a clean, reproducible deployment package.

## Non-goals

- Redesigning the visual identity or replacing the existing React/Express/MySQL stack.
- Rebuilding unrelated inventory and purchasing features that are outside the report.
- Claiming physical printer or tablet validation without exercising the real devices.

## Anti-goals

- No partial deploy while known release blockers remain.
- No security-through-hidden-UI; authorization must be enforced by the API.
- No client-generated financial totals accepted without server reconciliation.
- No manual database edits that are absent from the migration/bootstrap path.

## Constraints

- Preserve the existing Vite React frontends, Express backend, and MySQL schema.
- Preserve existing user work in the dirty `codex/production-reliability` checkout.
- Every behavioral change starts with a failing regression test.
- Deployment requires a separate confirmation because it overwrites live applications.
- Real-device validation requires access to the restaurant tablet, database, and LAN printers.

## Approaches considered

1. **Patch only the visible crashes.** Fast, but leaves duplicate orders, stale totals, authorization gaps, printing architecture, and deployment drift unresolved. Rejected.
2. **Replace the POS stack.** Could simplify some architecture but creates migration risk and is far beyond the report. Rejected.
3. **Stabilize the existing stack end to end.** Add enforceable server contracts, deterministic client payloads, a local print bridge, regression/integration tests, migrations, and one deploy pipeline. Selected because it fixes the source problems while preserving the deployed product.

## Architecture

- The client creates an immutable `client_order_uuid` before the first submission and reuses it for every retry. The database enforces uniqueness and the API returns the existing order for duplicate submissions.
- Ticket updates carry `expected_updated_at`; the API locks the row and rejects stale writes with a conflict response the POS can recover from.
- The backend derives money, discount, tax, refund, and payment totals from saved catalog/order data and validates exact tender amounts.
- All protected routes require authentication; administrative mutations and reports additionally require appropriate roles. Public responses never contain PIN/password fields.
- The POS owns a per-cashier, per-tab draft and a single offline queue with automatic retry. Cached menu and configuration data are read only when the network is unavailable and are visibly marked as offline.
- The tickets application receives a purpose-limited KDS session after branch-PIN verification; it does not depend on another subdomain's local storage.
- A restaurant-side print agent accepts authenticated idempotent jobs from the browser and performs raw TCP printing on the LAN. The hosted backend records/returns print jobs but never attempts to open a private LAN socket.
- Bootstrap SQL and idempotent migrations describe the same schema. Deployment packages are generated from fresh builds and exclude scratch files and secrets.

## Completion boundary

Software completion requires all automated tests, lint, builds, schema tests, and local integration checks to pass. Live completion additionally requires the confirmed deployment, credential rotation, and a physical smoke test covering offline replay, midnight/date boundaries, tablet behavior, and each configured printer.
