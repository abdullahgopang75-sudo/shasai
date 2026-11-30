# Testing report

Environment: sandbox with no internet, so Supabase, GitHub and Netlify could not be reached.

## Passed (automated)
- `node tests/checkout.test.js`: real checkout/admin handlers against a fake Supabase API: DB price used even if the browser sends a different price; duplicate submit creates one order; invalid phone, unknown product, missing size, out-of-stock rejected; stock decremented; 6th order in 10 minutes from one IP gets 429; admin calls rejected with no/invalid token; non-image and >4 MB uploads rejected.
- `python3 tests/e2e.py` (headless Chromium, local server with fake backend): homepage loads; 57 products (Bedding 40, Nightwear 5, Hoodies 2, Sweatshirts 4, Tracksuits 6) each with its own page; every product image returns HTTP 200; every product page shows its category price; add/remove/quantity, cart persists after reload, totals correct; checkout → confirmation with reference, Easypaisa details and a WhatsApp link to 923089776345 containing the reference; mobile (390px) has no horizontal overflow and the menu opens. The only console errors were Google Fonts failing to load (no internet here).

## NOT tested (needs your accounts)
- Real Supabase: running the SQL, RLS behaviour, orders actually saved, image storage uploads.
- Admin login and admin UI in a browser, adding/editing products, order status updates (handler logic is covered only by the mock tests above).
- Netlify deployment and functions in production; no live URL exists.
- Email/WhatsApp delivery: the WhatsApp step is a prefilled wa.me link the customer sends manually.
