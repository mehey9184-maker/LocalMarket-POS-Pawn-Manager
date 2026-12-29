# LocalMarket paired catalogue

Use this branch with LocalMarket-for-clients branch feature/customer-chat-search-media.
This opt-in synthetic practice pair runs on one trusted computer. Do not expose it through a proxy or port forwarding.
The merchant API has no account authentication and stores full synthetic preview snapshots. Use fictional data only.

From the POS repository root, use Node 22+, PostgreSQL 17 binaries (set PG_BIN to their directory)
and the dependencies in local-catalogue/package.json. If missing, run npm install --prefix local-catalogue.
The test requires Chromium for Playwright or a compatible CHROMIUM executable path.
Replace ../LocalMarket with the path to the customer repository.

    node local-catalogue/server.cjs ../LocalMarket

- Open http://127.0.0.1:4782/business/#choose and http://127.0.0.1:4781/
- Choose Clothing & footwear. In Catalogue add a variant of the sneakers, list it and select it on the customer product page. Edit its price and receive stock under Stock & suppliers.
- Stop the HTTP process with Ctrl+C. To stop the dedicated cluster run node local-catalogue/database.cjs stop.
- Run node local-catalogue/test.cjs ../LocalMarket for the browser and API suite. It uses ports 4791/4792 and creates and removes its own random PostgreSQL schema.

The launcher initializes a separate PostgreSQL cluster on 127.0.0.1 port 55887.
Keep .market-local private. It contains the local database and generated password.
No application connection string, hosted database or production migration is used.
The standalone dashboard works without the launcher.

GET /api/shops and versioned PUT /api/shops/{kind} on 4782 serve the original five retail previews.
Conflicting saves return 409 and require review. The merchant UI saves the entire shop together
to keep stock and its existing reservation records consistent. This is a trusted local preview,
without production authorization or full server-side enforcement of every preview workflow.

Only published product fields and fixture shop identities are projected to GET /api/catalogue on 4781.
Stock equals quantity less reservations. Prices are integer cents in the public response.
Shop SKU numbers are scoped to each shop. PostgreSQL allocates distinct customer IDs.

## Standard cart checkout

POST /api/checkout on 4781 accepts hold, pay, release and status for a random per-checkout token.
Amounts and fees use integer cents. PostgreSQL stores the 15-minute holds, paid order IDs
and shop snapshots. The connected payment is fictional. Courier operations remain simulated.

Open Online orders in each shop and use Accept order. POST /api/orders on 4782 checks
the expected previous status. Repeating an old transition cannot advance a second time.
Reservations convert to a stock deduction at collection or handover. Unpaid holds
are reclaimed lazily when either API checks expiry. The transaction locks all five
shops in a stable order, a tradeoff for this small local rehearsal. It is not intended
for a production workload. Browser polling can skip intermediate status displays.

Run node local-catalogue/test-checkout.cjs ../LocalMarket separately from test.cjs.
Both use the same test ports and isolate synthetic changes in a fresh schema.
The checkout suite exercises two Chromium buyers, simultaneous API calls, a simulated
server clock for expiry, price changes and dropped responses after commit.

## Cancellation review and rejection

In Online orders, reject a connected paid order only before acceptance. A customer
may submit a cancellation request before collection or LocalRide handover. Review
pauses fulfilment without releasing stock. Approve to close the order or decline
to resume the previous stage. Rejection and approval release each reserved line
once in the same PostgreSQL transaction as the decision. Physical quantities,
other orders in the same checkout and the simulated payment record stay intact.

The merchant API checks the displayed order revision. When another decision wins,
check the latest order before retrying. Status polling reconciles lost replies.
The customer checkout token scopes requests to the matching merchant order.
Only the original cancellation details and sample evidence flag are shared.
Cancellation follow-ups remain browser-local. This rehearsal neither authorizes nor executes refunds.

Run the checkout suite above for competing decisions, duplicate submissions,
independent reservations, lost responses and browser recovery. Use fictional data only.

## Shared after-sales cases

Run node local-catalogue/test-refunds.cjs ../LocalMarket separately from the other suites.
Use Returns & warranty and select the merchant order. The paired apps share new return,
dispute and refund cases, messages, review status and sample evidence flags. No files are sent.
An order can have one case for each of those reasons. The merchant can review without
a refund or approve a simulated amount. Neither action restocks products or makes a payment.

Enter the new cumulative merchandise approval total. For example, after R120.25 was
approved on one case, R150.00 on another case adds R29.75. The dialog displays the
increment before confirmation. Each case allows one approval. PostgreSQL serializes
the decision with the shop snapshot and checks the case revision, prior approved
balance and paid goods ceiling. Stale decisions require review. The amount excludes
delivery. The case panel shows projected commission at 5% of remaining merchandise.
The original receipt, financial records and gross demo reports remain unchanged.

Only fictional data belongs here. This is a local approval rehearsal with no money
movement, automatic return intake, adjudication service or real refund processor.

## Start a Bargain locally

Use fictional details. Choose a listed product, start a Bargain and post a budget.
Open the corresponding shop's Bargain inbox. Local requests appear above the
separate sample requests. Select listed variants for the entire bundle. Free-text
exact matches require the listing name or name with variant. For other products
the buyer must allow alternatives. Only new stock is available.
A budget match reserves immediately. A counteroffer holds nothing until accepted.
Requests last 24 hours, quotes up to two hours and unpaid holds 60 minutes.
Checkout, cancellation and expiry share the PostgreSQL inventory ledger.
The practice pair polls while open. Buyer access is stored in that tab's session,
so reload in the same tab. This is a trusted loopback demo without real accounts,
cross-device recovery, external notifications or payments.
Run node local-catalogue/test-bargains.cjs from the merchant repository for
isolated browser and database tests with the customer repository at ../LocalMarket.

## Local messages

In the same buyer tab, sign in to the demo and use Ask the shop on a product,
Ask shop on a specific offer or Message shop on a connected order. Choose
Messages in that shop’s dashboard. Replies appear automatically. Each offer
revision has a separate history. Messages do not change quotes, stock or payments.

Use fictional text only. POST /api/chat stays on loopback. The database keeps
messages and blocks. Buyer access and drafts use the current tab session.
Reload that tab to recover. Retry reuses the original message key. General
chat is separate from formal after-sales cases. This trusted practice server
has no real account authentication or production moderation. Do not expose it.
Run node local-catalogue/test-chat.cjs from the merchant repository with the
customer repository at ../LocalMarket and ports 4791 and 4792 free.

### Paired chat workspace

Start the two matching branches together. The merchant launcher serves the
shared chat controls and styles to both loopback apps. The standalone previews
keep their original offline views. Use Share product for listed variants at
the same shop. Quick replies fill the draft for review before sending.
The merchant can review an existing Bargain from its conversation and submit
a new quote through the regular stock and budget checks.

Sent means the server saved the message. Delivered requires a receiving app
acknowledgement. Read means the thread was visible at the latest message,
without an open dialog. It cannot prove human attention. Typing expires in
a few seconds and does not transmit draft text. These practice apps poll full
conversations. Use synthetic data only. No external notifications.

### Search and attachments

Use Search messages or Unread in the inbox. Select Reply to quote a message.
Attach previews one JPG, PNG or PDF up to 1 MiB or a voice recording of up
to 30 seconds on browsers supporting WebM recording. Send explicitly after
review. Reopen Retry file in the same tab after a lost connection. Discard
removes the pending copy only and cannot retract a committed message.

Both branches are required. PostgreSQL stores file bytes separately from
chat history. Open fetches the file on demand. Retry uses the original key.
The local demo uses synthetic identities, file size and signature checks only.
It does not scan contents, remove metadata, enforce contact rules inside
files or expire saved files. Never use real documents or personal information.

Run node local-catalogue/test-media.cjs from the merchant project with
the same environment as test-chat.cjs to exercise both apps in Chromium.
