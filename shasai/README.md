# SHASAI store

Static storefront + Netlify Functions + Supabase. No npm dependencies.

```
public/              storefront (index.html, app.js, styles.css) + admin (admin.html, admin.js) + product images
netlify/functions/   products, checkout, newsletter, config, admin  (served at /api/*)
supabase/            schema.sql (tables, RLS, storage bucket, categories) + seed.sql (57 products)
data/                products.json (catalogue source), skipped_duplicates.json
scripts/             build_catalogue.py (rebuilds images + products.json from the original photos)
tests/               checkout.test.js (handlers vs fake Supabase), devserver.js + e2e.py (browser tests)
```

## Setup
1. **Supabase**: create a project. SQL editor → run `supabase/schema.sql`, then `supabase/seed.sql`.
2. **Admin user**: Authentication → Users → *Add user* (email + password, auto-confirm). Then run:
   `insert into admins (user_id, email) select id, email from auth.users where email = 'YOU@EXAMPLE.COM';`
3. **GitHub → Netlify**: push this folder to `main` of the repo, then in Netlify *Import from Git*. Build settings come from `netlify.toml` (publish `public`, functions `netlify/functions`; no build command).
4. **Netlify env vars** (Site settings → Environment variables), names in `.env.example`:
   `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (secret, server only), `IP_SALT`.
5. Redeploy, open `/admin`, sign in, and review every product (see below).

## Local preview (no Supabase needed)
`node tests/devserver.js` → http://localhost:8899 (in-memory fake backend; orders are not saved). Admin does not work in this mode.

## Things to review in admin before launch
- **Product names, SKUs, sizes, colours and descriptions are placeholders.** The photo files carried none, so nothing was invented: names are "Bedding Design 01" etc., SKUs are generated (`SH-BED-001`), and sizes/colours are empty (the product page then says they are confirmed on WhatsApp). Each product lists what needs review.
- Several photos contain another brand's text ("Saifullah Fabric") and models; decide whether to keep or replace them.
- Inventory tracking is OFF by default (stock was not supplied). Turn it on per product and set quantities.
- Prices are seeded per your category prices and verified server-side at checkout. Admin may edit them.

## Security notes
RLS is enabled on every table. Anonymous users can only read active categories/products/images; orders, customers, admins and logs have no public policies and are reachable only through functions using the service-role key. Checkout recalculates prices from the database, blocks duplicate submits (idempotency key) and limits to 5 orders per 10 minutes per IP. Admin functions verify the Supabase session and the `admins` table on every call; uploads are validated by file signature and capped at 4 MB. Admin actions are written to `activity_log`.
