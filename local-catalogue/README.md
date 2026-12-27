# LocalMarket paired catalogue

Use this branch with LocalMarket-for-clients branch feature/customer-local-catalogue.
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
Customer checkout, orders, account data, messaging, payments and Bargains are still simulations
and do not write back to the merchant. No pawn workflow is connected.
