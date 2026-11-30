// Local preview/test server: serves /public and runs the REAL Netlify handlers against an in-memory fake Supabase.
// Usage: node tests/devserver.js  (port 8899). NOT for production.
process.env.SUPABASE_URL = "http://fake"; process.env.SUPABASE_SERVICE_ROLE_KEY = "svc"; process.env.SUPABASE_ANON_KEY = "anon";
const http = require("http"), fs = require("fs"), path = require("path");
const P = require("../data/products.json").map((p, i) => ({ id: "id" + i, sku: p.sku, slug: p.slug, name: p.name, category_slug: p.category, price: p.price, compare_at_price: p.compare_at_price, sizes: [], colours: [], track_inventory: false, stock_qty: 0, active: true, description: "", product_images: p.images.map((u, j) => ({ url: u, sort_order: j })) }));
const CATS = [["bedding", "Bedding"], ["nightwear", "Women's Nightwear"], ["hoodies", "Men's Hoodies"], ["sweatshirts", "Men's Sweatshirts"], ["tracksuits", "Men's Tracksuits"], ["womens-suits", "Women's Suits", 1], ["mama-baby", "Mama & Baby", 1]].map(([slug, name, s], i) => ({ slug, name, sort_order: i, coming_soon: !!s, active: true }));
const db = { orders: [], order_items: [], order_events: [] };
global.fetch = async (url, o = {}) => { const u = new URL(url), p = u.pathname, body = o.body && JSON.parse(o.body); const ok = (d, s = 200) => ({ ok: s < 300, status: s, text: async () => JSON.stringify(d) });
  if (p === "/rest/v1/categories") return ok(CATS);
  if (p === "/rest/v1/products") { const m = decodeURIComponent(u.search).match(/sku=in\.\((.*?)\)&/); return ok(m ? P.filter(x => m[1].replace(/"/g, "").split(",").includes(x.sku)) : P); }
  if (p === "/rest/v1/orders" && (o.method || "GET") === "GET") return ok(db.orders.filter(x => u.search.includes(x.idempotency_key)));
  if (p === "/rest/v1/orders") { db.orders.push(body); return ok([{ id: "o1", ...body }]); }
  if (p === "/rest/v1/order_items") { db.order_items.push(...body); return ok(body); }
  return ok([]); };
const h = { products: require("../netlify/functions/products").handler, checkout: require("../netlify/functions/checkout").handler, config: require("../netlify/functions/config").handler, newsletter: require("../netlify/functions/newsletter").handler };
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".jpg": "image/jpeg", ".json": "application/json" };
http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname.startsWith("/api/")) { let body = ""; for await (const c of req) body += c; const r = await (h[url.pathname.slice(5)] || (async () => ({ statusCode: 404, body: "{}" })))({ httpMethod: req.method, headers: req.headers, body });
    res.writeHead(r.statusCode, r.headers || {}); return res.end(r.body); }
  const f = path.join(__dirname, "../public", url.pathname === "/" ? "index.html" : url.pathname === "/admin" ? "admin.html" : url.pathname);
  fs.readFile(f, (e, d) => e ? (res.writeHead(404), res.end("nf")) : (res.writeHead(200, { "Content-Type": mime[path.extname(f)] || "application/octet-stream" }), res.end(d)));
}).listen(8899, () => console.log("http://localhost:8899"));
