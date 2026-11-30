# SPOS Production Reliability Design

## Intent

Resolve the Nov. 7 pilot findings without deleting or rewriting existing production data. The POS must survive malformed API responses, restore the correct open register shift after reload, use Philippine-local reporting dates, separate branch data, and prevent tracked inventory from becoming negative.

## Agreed behavior

- Reports default to **All Branches** and provide an explicit branch selector.
- Dates shown and selected by staff use Asia/Manila calendar dates.
- A POS device restores its own open shift first. Legacy open shifts without a device may be recovered by cashier only when doing so cannot conflict with another shift already assigned to that device.
- Tracked inventory is hard-blocked when the applicable base-product or selected-variant stock is insufficient.
- Variant sales deduct variant stock, not the parent product's base stock.
- VAT wording follows the persisted `calculation_type`; the current live VAT 12 rule remains included in price.
- Existing live shifts and stock values are inspected but not silently edited by the application update.

## Constraints

- Preserve the heavily modified working tree and current deployed-source changes.
- Use existing React, Express, mysql2, and Node test tooling; add no runtime dependency.
- API failures must produce a recoverable screen/message rather than a React error-boundary crash.
- Database updates that affect orders and stock remain transactional.
- Publishing to Hostinger is a separate external side effect after tests and builds pass.

## Approaches

1. **Crash/date hotfix only.** Smallest patch, but leaves ambiguous shifts, cross-branch reports, and negative inventory. Rejected because it leaves data-integrity risks found by the pilot.
2. **Reliability pass (selected).** Normalize API boundaries, centralize report date/branch handling, make shift selection device-aware, and enforce inventory atomically. This is broader but addresses the observed causes rather than their UI symptoms.
3. **Data cleanup only.** Manually close/attach shifts and reset stock. Rejected because the same defects would recur.

## Non-goals

- Automatically closing old shifts.
- Guessing which person created Shift 2.
- Changing VAT rates or converting included VAT to added VAT.
- Deploying or mutating live production data without the final deployment gate.

