# LocalMarket Dashboard — Cloudflare review only

This is a separate, **fictional, non-production** browser review of the Dashboard review branch. It uses the actual compiled React frontend and a local browser-only transport shim; it does not contain or invoke the Express backend, Supabase, live payments, mail, messages, real identity, printer hardware or data stores. The preview's role selection is for UI comparison, not real authentication or authorization.

Build from the repository root with the locked dependencies installed: `npm run lint`, `npx vite build`, then `python preview/build-review.py`. Output is `review-static/`; deploy only that folder on a dedicated Cloudflare Pages project, branch review. Never deploy the preview shim to a production application. The generated _headers deny network connections, external frames, form submissions and workers. The shim supplies synthetic reads and the terminal lease fixture and rejects other RPC and business writes; outbound links are disabled. Local UI work may be saved in this preview browser only.

Use `CHROMIUM=/path/to/chromium node preview/test-preview.cjs` with Playwright to run against the local static fixture. Set PREVIEW_URL to the immutable deployed preview URL for an actual hosted check. All data displayed is fictional. Check the review-only banner before testing. Choose Owner, Manager, Senior cashier, Cashier, New shop setup or Sign-in screen without using credentials. Reset demo clears this isolated origin's synthetic data only. Do not enter personal or payment details.

Display title: LocalMarket Dashboard. The npm package identifier, desktop data location and historical installers intentionally remain unchanged. Desktop source window title is updated for a future build; no installer is generated here.
