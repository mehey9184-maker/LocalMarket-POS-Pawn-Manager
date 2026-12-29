# Business-type workspaces — design rehearsal
The founder requested a different everyday management experience per registered shop type, not a universal pawn interface. The approved existing pawn/second-hand specialist workspace stays accessible, and business type selection is explicit. This standalone review uses fictional state, local only, no actual account, licence, payment, R2/Supabase or LocalRide calls. It is **not a finished merchant backend**.

References inspected: [House & Home](https://www.houseandhome.co.za/about-us) and [delivery](https://www.houseandhome.co.za/delivery-service) (furniture, homewares, appliances, technology, supplier orders, collection/delivery); [OK Furniture](https://www.okfurniture.co.za/about-us/) and [delivery](https://www.okfurniture.co.za/delivery-information) (furniture and appliance retail, branches, order logistics); [Amazon ZA seller onboarding](https://sellercentral.amazon.co.za/welcome/sell-online/the-beginners-guide) and [listings](https://sellercentral.amazon.co.za/welcome/sell-online/list-your-products) (assortment, listings, inventory, fulfilment). These are reference patterns; no copied branding or claims of affiliation.

- Furniture & appliances: warm home/warehouse presentation, sizes, finishes, dimensions/weight, bulky dispatch, warranty and supplier receiving.
- Electronics: technical blue layout, models, serial requirements and warranties.
- Fashion: collection-focused purple/accent view, size/colour variants and exchanges.
- General retail: marketplace listings, barcodes, stock receiving and order overview.
- Hardware/building supplies: unit/bulk stock and preparation for appropriate LocalRide transport.
- Pawn/second-hand: original verified source review with vault, identity and register features. No pawn modules shown in general retail views; business type alone must not grant regulated permissions.

All retail views share the same brand and cross-merchant business rules. Sample stock receiving, listing toggle, product draft, order transitions, accepted/counter Bargain hold, local fulfilment and support review are interactive. Online checkout is synthetic; no real buyer payment, refund or messages. No merchant self-delivery. A 60-minute hold records a local expiry and releases unpaid stock; real first-winner concurrency requires the future server. Reports are illustrative and commission not profit. Product images reuse user's generated customer prototype sample images. Future production onboarding stores approved business type/capabilities at shop scope and enforces role, provider and regulatory requirements server-side. Retail UI role/scoped backend, categories/variants, supplier purchase orders, real inventory sync, payment and dispatch remain future implementation.

## Reviewing business profiles

Choose a fictional business and open **Shop settings**. Edit its name, tagline, initials and theme, set weekly display hours, or open a pending task. Counts include paid orders awaiting preparation or being prepared, open Bargains and support cases awaiting review. The picker shows a summary for shops with saved activity. Names change only the local display. The business type, permissions and specialist workspace remain separate.

Changing business closes the current editor. If a different tab has already saved the same shop, the preview reloads the newer state and asks you to review it. This browser storage check cannot guarantee atomic updates across concurrent writers. If storage fails, retry before considering a reset. Reset discards the selected fictional shop's saved data.

Run `node preview/test-workspace.cjs` from the repository root with Playwright and Chromium available. Set `CHROMIUM` to the browser executable if necessary. The test uses local assets and disposable browser contexts.

## Reviewing products and receiving

Under **Products**, choose **Add variant** to create a separate unpublished SKU with its own price and stock. Use **Edit price** for that SKU. Existing orders, offered Bargain amounts and reservations retain their original terms. The preview keeps the R1 minimum and allows cents. Each business has its own specification prompt. Serial, warranty, handling and barcode notes are descriptive demo fields.

Under **Stock & suppliers**, search by name, SKU or variant. **Low** shows variants with two or fewer available units after reservations. Select **Receive stock** to preview the change. Choose a recent supplier or type a sample name. **Suppliers** groups receipts by supplier within the current shop. A delivery note reference is optional. When provided, the same supplier and reference can cover several SKUs, with one entry per SKU per shop. Combine quantities for repeated lines before saving. Without a reference the preview cannot distinguish two separate deliveries from repeated entry. The supplier summary counts receipt entries and distinct identified SKUs. Older receipts without SKU information remain in history.

Run `node preview/test-retail.cjs` with the same Playwright and Chromium setup as the workspace tests. The tests use disposable local browser state. This standalone test uses browser storage. The paired local PostgreSQL preview also synchronizes published variants, prices and availability with the customer app. The supplier directory uses receiving history. It does not place orders with suppliers.

## Reviewing merchant orders

Open **Fulfilment** and select **Order details** to focus that order. The card shows its SKU, variant and quantity. Expand **Order history** to see transitions recorded since this update. Existing orders keep their saved stage.

- A simulated verified payment reserves available units. A paid Bargain converts its existing hold once.
- Collection goes from paid to preparing, ready and collected. LocalRide goes from paid to preparing, ready, handed to LocalRide and delivered. Stock leaves the shop at collection or handover. Marking delivery complete does not deduct it again.
- While the browser reports offline, the preview displays saved orders and pauses order changes. Reconnect and review the current stage before choosing an action. No automatic retry or background dispatch runs.
- A short tap guard protects newly rendered controls. Where supported, the Web Locks API serialises order actions for the same fictional shop across tabs. Other browser storage writes still use the existing snapshot check. Separate devices and live payment and dispatch services would need server-side coordination.

Run `node preview/test-orders.cjs` with Playwright and Chromium. The suite uses local assets, two tabs, browser offline events, a delayed storage lock and a simulated interruption immediately after writing the order. It creates no real orders or payments.

## Reviewing negotiations

In **Bargain inbox**, compare the requested quantity, variant and goods budget with available stock. Enter a **Counteroffer** as the total for the whole quantity in rand, excluding delivery. A revision replaces the pending quote. Expand **Quote history** to see the previous amounts and decisions. No stock is held for an unaccepted quote.

New sample requests use the customer preview's 24-hour request window and two-hour quote window. Quotes cannot outlive their request. Previously saved requests and quotes without timestamps keep their original availability until they change. A new sample request is available after expiry. As elsewhere in the preview, fresh fixtures become persistent on the first save.

An exact match or simulated buyer acceptance reserves the full quantity for 60 minutes. Use **Competing shop preview** to simulate another shop matching first. This closes the local opportunity for the duration of that hold without changing local inventory. Releasing a hold or letting it expire reopens a still-valid request. Simulated verified payment transfers the existing reservation to one collection order. The accepted amount covers the full quantity.

Run `node preview/test-bargain.cjs` with Playwright and Chromium. The test queues conflicting actions from two tabs under a controlled lock, reverses which side wins, advances the demo clock, and checks inventory and completed order totals. This is a single-SKU fictional request in a single shop's browser storage. A separate merchant, the customer app and a shared marketplace server are not connected. Reliable arbitration across devices requires a backend. Without Web Locks the local preview relies on snapshot checks alone.

## Reviewing after-sales support

From **Online orders**, use **Order support** to open the selected order in **Returns & warranty**. Use **New demo request** to record a fictional question, return, refund, dispute or other listed issue. The existing sample case stays separate. Each order shows its SKU, variant, quantity, current stage and merchandise total. The initial stage is saved with the case.

Use **Messages and history** to add a merchant response or simulate a buyer follow-up. **Quick reply** fills an empty message for editing. A buyer follow-up returns a reviewed case to the review queue. Add information to an existing case for the same order and issue. **Mark reviewed** records review only. It does not approve a return, move inventory, cancel an order or issue a refund.

Use fictional details only. The evidence checkbox records a marker without uploading a file. Drafts use session storage in the current tab. Submitted cases use this shop's browser storage. A disconnected browser can keep drafting. Reconnect and submit manually. If another tab updated the shop, review the latest case before retrying. There is no live customer integration, external messaging, automatic moderation or payment processing.

Run `node preview/test-support.cjs` using the Playwright and Chromium setup above. The suite tests all five shops at four widths with synthetic orders and local browser storage.

### Standalone preview settings

- Opening hours support one same-day interval per weekday, in South African time. Hours do not gate checkout.
- Staff presets are editable planning examples only. The standalone preview runs as owner and has no staff authentication or role enforcement.
- Hide screen is a privacy cover. Anyone can resume. An optional confirmation asks the merchant to check the incremental amount before a simulated refund.
- Profile changes apply to the merchant view. Customer listings, payment data and live shop details are outside this demo.
- Run `node local-catalogue/test-settings.cjs ../LocalMarket` from the repository root separately from other connected tests. It uses temporary PostgreSQL data.

The connected launcher now uses local owner and staff accounts, shop-scoped permissions and opening hours. See [local setup](../../local-catalogue/README.md).
