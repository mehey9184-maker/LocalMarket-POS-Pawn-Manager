# LocalMarket POS & Pawn Manager — review build
27 December 2026 · baseline `df5c88b15bc2f1e50e00397d2c450b79aca4854a`

## Goal

Preserve the existing shop-operating system and its master state machine. Improve the real cashier workflow rather than rebuild it as a separate mock. LocalMarket marketplace is a distinct channel, not an instruction to treat every pawn transaction as an online retail transaction. This review does not authorize live records, deployment, database migration, new financial products or a production release.

## Changes

- Official LocalMarket sparkle-eyed mark, green accent and gold mark; offline bundled DM Sans (OFL), responsive two-row toolbar, local icons, existing shop name and uploaded shop logo retained. The operational UI distinguishes management from cashiers.
- Mobile: searchable toolbar, horizontally scrollable primary workspaces, compact sale items with a no-photo state, early basket summary and accessible profile/switch controls; vault and register start more compactly.
- Owner/manager home uses actual loaded record totals and attention events; ordinary cashier remains task-first. Local/queued/sync conditions are not proof of remote totals.
- Global search avoids unauthorized pawn/identity records and filters by current shop. Direct route/mount checks extend existing protections. Seller and pawn-customer actions pass explicit typed references, not interchangeable identities; ongoing intake is not overwritten.
- Sales receipts, seller records and transaction headers now hydrate within current authorized shop scope, preserve queued local edits, prevent cross-shop overwrites, keep local-only records and retain existing item details. Refresh and failure state are visible in seller directory. Complete cloud item-level transaction history and real cross-device consistency remain to be verified. Owner’s receipt history and today’s total restore from the synthetic cloud fixture.
- Non-empty SAPS, pawn and buy ledgers use the installed AutoSizer library's renderProp API instead of the unsupported children pattern. Earlier browser fixture found one counted register record but a blank table.
- Buy ledger links compliance records by exact SKU rather than title/empty serial and counts actual verified, non-cancelled links. Printed SKU labels are explicitly text-only pending barcode hardware integration. Register sheet opens the browser print flow with actual selected entry data, including correction status, rather than a false success toast. Session-only inspection notes no longer claim permanent certification.
- Onboarding no longer waits for a nonexistent shop terminal; vault guidance no longer tells staff to swipe-delete statutory records.
- Service worker caches only approved static shell assets, not arbitrary API/session/remote data. IndexedDB and existing shop-scoped outbox remain the operational offline storage. Legacy application cache is removed during activation; no shop records are deleted.

## Marketplace readiness (future integration contract; not implemented)

| Need | Required design before connecting |
|---|---|
| Same LocalMarket ecosystem | A verified, authorized merchant maps to an explicit shop/branch. Distinguish independent merchant from LocalMarket itself. Merchant account roles and seller/pawn identity are separate. |
| Stock to online catalogue | Only eligible, shop-owned, saleable retail stock with truthful condition, item-specific photos and accurate available quantity can publish. Pawn collateral, reserved/unavailable items and compliance records are never exposed. No full database/table publication. Public listing projection, approved seller/payout checks, and ownership verification are required. |
| Offline counter sale vs web order | Shared atomic inventory reservation/idempotency and conflict policy. Do not promise stock twice or permit offline override of online reservations. Existing POS sales remain independent of online orders until verified. |
| Merchant order inbox | An online checkout may contain multiple merchants; each sees only its own child order. Review/prepare/ready/handover, cancellation, refund, payment reconciliation and audit must be implemented as authorized server-side flows. |
| Bargain requests | Complete offer only, goods budget or all-in, first valid exact match or explicit accepted counteroffer, single merchant per bundle, 60-minute reserved hold; server handles concurrency/expiry. Merchant UI should have eligible requests, accept/counter/decline, original terms snapshot and order handoff. |
| Fulfilment | Collection or LocalRide delivery only. Merchant prepares and hands over. No merchant-owned independent delivery option. Provide accurate public shop location; private customer delivery address only when authorized. |
| Revenue | 5% online marketplace commission on net merchandise, excluding delivery; merchant bears actual provider fee under approved terms, no separate customer card surcharge. Do not apply this commission to normal in-store POS or pawn business. Provider contracts, fees, refund handling, taxes and settlement require verification. |
| Payments, communication, storage | Existing project uses Supabase and server-side B2 references. Future LocalMarket target is Supabase, FCM and Cloudflare R2; evaluate a controlled migration, no live credentials or migration here. Email/SMS choice remains deferred. |
| Legal and privacy | Verify second-hand dealer/pawn eligibility, record retention, financial terms, returns, POPIA and authorized audits with qualified local advisers. Never place unverified persons' identities under another business to bypass onboarding. Cashier permission, shop isolation, backup recovery, secure server validation and audit are launch gates. |

## Review and test limitations

The application is real source tested with synthetic browser responses; it is not a live merchant or financial service. Data records in screenshots are entirely fictional. Browser tests route all requests inside Chromium, permit only synthetic session RPCs, block actual external networks and business mutation, exercise existing renderer, and capture screens. Test counts are scoped and not exhaustive. Existing installed Windows/Linux artifacts under release/ are historical and unchanged; no new installer, printer, real card/pawn transaction, cross-device Supabase/RLS, actual payment provider, live dispatch, or real-device hardware proof. Existing GitHub release workflow targets the Production environment on main and pull requests: keep review branch separate and do not open a PR or merge until approved. Cloudflare only for any future separately approved staging.

Run:
- `npm ci --ignore-scripts --no-audit --no-fund` (isolated dependency install)
- `npm run lint`
- `npm run build`
- `node --import tsx src/tests/index.ts`
- `node --import tsx src/tests/merchantReviewHardening.test.ts`
- `CHROMIUM=/path/to/chromium node tests/review-browser.cjs` (requires Playwright installed; local fixture intercepts all requests, no server or live project).

Do not use production credentials during review. Test against a disposable, sanitized shop environment before launch.

## Final local evidence

The locked build and TypeScript check passed. The complete existing test suite recorded 621 PASS lines before the final scoped sales-receipt restoration refinement. On the final source, the existing suite recorded 616 PASS lines before the execution review stopped the run at an existing hosting/provider-related test; it did not establish complete final-suite success. No Vercel hosting was performed. Four added hardening scenarios pass (scoped receipt and seller merge, search gating and static-only Service Worker). Populated browser journey tests exercise 8 role/viewport cases: owner 320/390/768/1440; cashier 390/1440; new owner 390 and unauthenticated guest 390. All 9 main authenticated screens, seller intake handoff, actual populated pawn/buy/SAPS ledgers, adding a sample item to a basket and invoking the register print path are covered where the role is authorized. The tests forbid real business mutations and external requests, stub terminal lease RPCs and browser printing, and assert no document overflow or uncaught browser errors. 72 screenshots include real renderer views. Browser test fixture uses fictional sample data, not an actual Supabase database.

Remaining: production authorization, legal approval, real data isolation/RLS and signed device tests; genuine barcode/tag output, actual printer, full Windows installer build; live marketplace integration and dispatch. Build reports a 1.97 MB minified startup JS chunk (~507 KB gzip); code splitting/performance on actual low-end devices needs its own measurement.
