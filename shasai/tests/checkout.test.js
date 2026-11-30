// Runs the REAL checkout/admin handlers against an in-memory fake of the Supabase REST API (no network needed).
process.env.SUPABASE_URL = "http://fake"; process.env.SUPABASE_SERVICE_ROLE_KEY = "svc";
const assert = require("assert");
const prods = [{ id: "p1", sku: "SH-BED-001", name: "Bedding Design 01", price: 5999, sizes: [], colours: [], track_inventory: false, stock_qty: 0, active: true },
  { id: "p2", sku: "SH-NW-001", name: "Nightwear 01", price: 1999, sizes: ["M", "L"], colours: [], track_inventory: true, stock_qty: 2, active: true }];
const db = { orders: [], order_items: [], order_events: [], activity_log: [], admins: [{ user_id: "u1" }] };
global.fetch = async (url, o = {}) => {
  const u = new URL(url), p = u.pathname, body = o.body && typeof o.body === "string" ? JSON.parse(o.body) : null;
  const ok = (d, s = 200) => ({ ok: s < 300, status: s, text: async () => JSON.stringify(d), json: async () => d });
  if (p === "/auth/v1/user") return (o.headers.Authorization === "Bearer goodtoken") ? ok({ id: "u1", email: "a@x.com" }) : ok({}, 401);
  if (p === "/rest/v1/admins") return ok(db.admins);
  if (p === "/rest/v1/products" && (o.method || "GET") === "GET") { const m = decodeURIComponent(u.search).match(/sku=in\.\((.*?)\)&/); const s = m ? m[1].replace(/"/g, "").split(",") : []; return ok(prods.filter(x => s.includes(x.sku))); }
  if (p === "/rest/v1/products" && o.method === "PATCH") { Object.assign(prods.find(x => "eq." + x.id === u.searchParams.get("id")), body); return ok([]); }
  if (p === "/rest/v1/orders" && (o.method || "GET") === "GET") {
    const k = u.searchParams.get("idempotency_key"); if (k) return ok(db.orders.filter(x => "eq." + x.idempotency_key === k));
    return ok(db.orders.filter(x => "eq." + x.ip_hash === u.searchParams.get("ip_hash")));
  }
  if (p === "/rest/v1/orders" && o.method === "POST") { db.orders.push({ id: "o" + db.orders.length, ...body }); return ok([db.orders.at(-1)]); }
  if (p === "/rest/v1/order_items") { db.order_items.push(...body); return ok(body); }
  if (p === "/rest/v1/order_events") { db.order_events.push(body); return ok([body]); }
  if (p === "/rest/v1/activity_log") { db.activity_log.push(body); return ok([body]); }
  return ok([]);
};
const checkout = require("../netlify/functions/checkout").handler, admin = require("../netlify/functions/admin").handler;
const ev = (b, h = {}) => ({ httpMethod: "POST", headers: { "x-nf-client-connection-ip": "1.2.3.4", ...h }, body: JSON.stringify(b) });
const base = { name: "Ali", phone: "03001234567", whatsapp: "03001234567", address: "House 1, Street 2", city: "Karachi", idempotency_key: "key-0001-abcdef", items: [{ sku: "SH-BED-001", quantity: 2, price: 1 }] };
(async () => {
  let r = await checkout(ev(base)); let d = JSON.parse(r.body);
  assert.equal(r.statusCode, 200); assert.equal(d.total, 11998, "tampered client price ignored, DB price used"); assert.match(d.reference, /^SH-\d{6}-[0-9A-F]{6}$/);
  r = await checkout(ev(base)); d = JSON.parse(r.body); assert.equal(d.duplicate, true); assert.equal(db.orders.length, 1, "duplicate submit creates no 2nd order");
  r = await checkout(ev({ ...base, idempotency_key: "key-0002-abcdef", phone: "123" })); assert.equal(r.statusCode, 400);
  r = await checkout(ev({ ...base, idempotency_key: "key-0003-abcdef", items: [{ sku: "NOPE", quantity: 1 }] })); assert.equal(JSON.parse(r.body).error, "unknown_product");
  r = await checkout(ev({ ...base, idempotency_key: "key-0004-abcdef", items: [{ sku: "SH-NW-001", quantity: 1 }] })); assert.equal(JSON.parse(r.body).error, "size_required");
  r = await checkout(ev({ ...base, idempotency_key: "key-0005-abcdef", items: [{ sku: "SH-NW-001", quantity: 3, size: "M" }] })); assert.equal(r.statusCode, 409, "out of stock blocked");
  r = await checkout(ev({ ...base, idempotency_key: "key-0006-abcdef", items: [{ sku: "SH-NW-001", quantity: 1, size: "M" }] })); assert.equal(JSON.parse(r.body).total, 1999); assert.equal(prods[1].stock_qty, 1, "stock decremented");
  for (let i = 0; i < 5; i++) await checkout(ev({ ...base, idempotency_key: "key-1" + i + "-abcdef" }));
  r = await checkout(ev({ ...base, idempotency_key: "key-9999-abcdef" })); assert.equal(r.statusCode, 429, "rate limited after 5 recent orders from same IP");
  r = await admin(ev({ action: "stats" })); assert.equal(r.statusCode, 401, "admin without token rejected");
  r = await admin(ev({ action: "stats" }, { authorization: "Bearer bad" })); assert.equal(r.statusCode, 401, "admin with bad token rejected");
  r = await admin(ev({ action: "whoami" }, { authorization: "Bearer goodtoken" })); assert.equal(r.statusCode, 200);
  const evil = Buffer.from("<?php echo 1;").toString("base64"); r = await admin(ev({ action: "uploadImage", product_id: "p1", data: evil }, { authorization: "Bearer goodtoken" })); assert.equal(JSON.parse(r.body).error, "only_jpg_png_webp_allowed", "non-image upload rejected");
  r = await admin(ev({ action: "uploadImage", product_id: "p1", data: Buffer.alloc(5 * 1024 * 1024, 0xff).toString("base64") }, { authorization: "Bearer goodtoken" })); assert.equal(JSON.parse(r.body).error, "file_too_large_or_empty");
  console.log("ALL TESTS PASSED");
})().catch(e => { console.error("FAIL:", e.message); process.exit(1); });
