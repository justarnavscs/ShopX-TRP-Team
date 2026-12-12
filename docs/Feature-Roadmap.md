# ShopX coverage roadmap

ShopX is an independent retail and accounting application. The goal is to cover the underlying business workflows, not to reproduce another vendor's license system, branding, closed APIs, or companion services. Existing features and their limits are documented in [Feature Reference](Feature-Reference.md). The order below is not a release-date commitment.

## Phase 1 · Reliable use and operating controls

- Keep the account-free app usable on desktop and mobile browsers, including offline after its assets are cached. Team stays online to its own trusted company server while staff use it.
- Complete permission boundaries for actual staff. Use a least-privilege accountant role, with viewing and correction handled as separate responsibilities.
- Record physical counts separately from stock movements. Review exact quantity and value variances before posting balanced adjustments. Capture who counted, who approved, and the source reference. A single-store count is not a warehouse module.
- Improve portable backups, restore drills, version-safe rollout and integration tests for both editions. Record anything that requires a real printer, scanner, camera, bank or device.

## Phase 2 · Inventory and operating documents

- Location-level quantities and values, inter-location transfers, stock in transit, location restrictions and report tie-outs.
- Separate data models and acceptance cases for batch/lot expiry, serials, packaging/unit conversion, reorder forecasting, stock aging, cost revaluation and selectable costing. Do not retroactively change posted valuation when a setting changes.
- Supplier and sales document chains: quote or purchase order → receipt or dispatch → invoice or returns → payment, with partial fulfilment and traceable links.
- Dated price lists, stock categories, quantity breaks and customer terms. Require deterministic price precedence and preserve prices on historical documents.

## Phase 3 · Accounting breadth and controls

- Bill allocations, partial settlement, advances, credit notes, limits and aging tied to the receivables/payables control accounts.
- Fiscal-year control, opening and closing flows, configurable voucher numbering, review and approvals, role-visible audit reports and verified recovery.
- Company selection, full company isolation, group consolidation, and per-company access in Team. Before this stage, separate Team instances are the supported model.
- Generalised cost centres/categories, budgets and scenarios; independently validate multi-currency, exchange rates, revaluation, rounding, rate sources and closing balances before enabling it.
- Standard financial and exception reports, reconciliation and print/CSV exports. Preserve source links and permission checks for every detail page and export.

## Phase 4 · Statutory, payroll and specialist systems

- Design India GST treatment and reporting against documented current rules, with reviewed edge-case fixtures, before adding any connection to government services. Validate imports and exports with an accounting and tax specialist. The current configurable tax rate and GSTIN fields are not a compliance engine.
- Treat e-invoicing, e-way bills, withholding, collections and local reporting as separate capabilities with their own secure credentials, eligibility checks, audit records and no silent submissions.
- Build payroll, attendance and legally required reports as a separate data and permissions domain. Validate jurisdiction, retention and calculations; no real payroll transactions are part of automated tests.
- Add manufacturing and job work around bills of materials, issues, returns, work-in-progress, production costs, wastage, and reconciliation.
- Treat international tax and localisation as explicit regional packages, not a blanket feature of generic tax fields.

## Phase 5 · Connected services and extension

- Optional bank, payment, document capture and messaging connectors only when a supported provider, credentials, permissions, privacy review and test environment are in place. Verify settlements independently before reporting payment as complete.
- Offer independent import/export or extension interfaces with published versioning and validation. Do not claim third-party format or product parity without tested support.
- For remote access or multi-branch operation, first establish a persistent host, trusted HTTPS, backup/restore, audit, monitoring, and a tested data-ownership and sync model. A private LAN deployment is not an internet-hosted service.

## Release gate per feature

Before calling a capability complete, define what it does and who may use it, test the whole normal workflow and rejected cases using synthetic data, check that the accounts and inventory still reconcile, and document migration and rollback. For regulated functions, verify the actual jurisdiction and release-date rules. Use manual hardware/device acceptance where browser automation cannot prove it.
