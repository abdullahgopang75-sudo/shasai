(() => {
const $ = (s, r = document) => r.querySelector(s), app = $("#app");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const rs = (n) => "Rs. " + Number(n).toLocaleString("en-PK");
const off = (p) => p.compare_at_price > p.price ? Math.round((1 - p.price / p.compare_at_price) * 100) : 0;
const FEATURED_CATS = ["bedding", "nightwear", "hoodies", "sweatshirts", "tracksuits"];
const SOON = ["Women's Suits", "Mama & Baby", "Hand Embroidery", "Accessories"];
const DESC = { bedding: "Bedding", nightwear: "women's nightwear", hoodies: "men's hoodies", sweatshirts: "men's sweatshirts", tracksuits: "men's tracksuits" };
let DB = { categories: [], products: [], backend: false };
let cart = JSON.parse(localStorage.getItem("shasai_cart") || "[]");
const save = () => { localStorage.setItem("shasai_cart", JSON.stringify(cart)); $("#cartCount").textContent = cart.reduce((s, i) => s + i.quantity, 0); };
const toast = (m) => { const t = $("#toast"); t.textContent = m; t.classList.add("on"); setTimeout(() => t.classList.remove("on"), 2200); };
const byCat = (c) => DB.products.filter(p => p.category === c);
const catName = (s) => (DB.categories.find(c => c.slug === s) || {}).name || s;
const desc = (p) => p.description || `${p.name} from the SHASAI ${DESC[p.category] || "collection"}. Shown as photographed. Message us on WhatsApp for sizes, colours and availability.`;

async function load() {
  try { const r = await fetch("/api/products"); if (!r.ok) throw 0; const d = await r.json(); DB = { ...d, backend: true }; }
  catch { // Backend not connected: fall back to the static catalogue so the storefront still browses.
    const p = await (await fetch("/products.json")).json();
    DB = { backend: false, products: p.map(x => ({ ...x, id: x.sku, in_stock: true, description: "" })),
      categories: [["bedding", "Bedding"], ["nightwear", "Women's Nightwear"], ["hoodies", "Men's Hoodies"], ["sweatshirts", "Men's Sweatshirts"], ["tracksuits", "Men's Tracksuits"]].map(([slug, name]) => ({ slug, name })) };
  }
}
function nav() {
  const live = DB.categories.filter(c => !c.coming_soon && FEATURED_CATS.includes(c.slug) || (!c.coming_soon && c.slug));
  $("#nav").innerHTML = live.map(c => `<a href="#/c/${esc(c.slug)}" data-c="${esc(c.slug)}">${esc(c.name)}</a>`).join("") +
    SOON.map(n => `<span class="soon">${n}<small>Soon</small></span>`).join("") +
    `<form class="search m-only" onsubmit="location.hash='#/search/'+encodeURIComponent(this.q.value);return false"><input name="q" placeholder="Search products"></form>`;
}
const card = (p) => `<a class="card" href="#/p/${esc(p.slug)}"><div class="im"><img loading="lazy" src="${esc(p.images[0])}" alt="${esc(p.name)}">${off(p) ? `<span class="badge">-${off(p)}%</span>` : ""}</div>
 <h3>${esc(p.name)}</h3><div class="price">${rs(p.price)} ${p.compare_at_price > p.price ? `<s>${rs(p.compare_at_price)}</s>` : ""}</div></a>`;

function home() {
  const feat = DB.products.filter(p => p.featured); const featured = (feat.length ? feat : DB.products.filter((_, i) => i % 7 === 0)).slice(0, 8);
  const newest = DB.products.slice(-8).reverse();
  const hero = byCat("bedding")[0] || DB.products[0];
  app.innerHTML = `<section class="hero"><div><div class="eyebrow">New collection</div><h1>Comfort, considered.</h1><p>Bedding, women's nightwear and men's knitwear and tracksuits, chosen for everyday comfort.</p><p><a class="btn" href="#/c/bedding">Shop bedding</a> &nbsp; <a class="btn ghost" href="#/c/tracksuits">Shop tracksuits</a></p></div>
    <img src="${esc(hero.images[0])}" alt="${esc(hero.name)}"></section>
  <section class="sec"><div class="sec-h"><h2>Explore collections</h2><span class="eyebrow">The SHASAI edit</span></div><div class="category-circles">${DB.categories.filter(c => !c.coming_soon).map(c => { const p = byCat(c.slug)[0]; return `<a class="category-tile" href="#/c/${esc(c.slug)}"><div class="category-circle">${p ? `<img loading="lazy" src="${esc(p.images[0])}" alt="${esc(c.name)}">` : ""}</div><span>${esc(c.name)}</span></a>`; }).join("")}</div></section>
  <section class="sec"><div class="sec-h"><h2>Featured picks</h2></div><div class="grid">${featured.map(card).join("")}</div></section>
  <section class="band"><div class="eyebrow">Limited-time pricing</div><h2>Savings shown on every product</h2><p>Every item lists its regular price next to the current SHASAI price.</p><a class="btn" href="#/c/nightwear">Shop nightwear</a></section>
  <section class="sec"><div class="sec-h"><h2>New arrivals</h2></div><div class="grid">${newest.map(card).join("")}</div></section>
  <section class="sec"><h2>About SHASAI</h2><p style="max-width:680px;color:var(--mute)">SHASAI is a Pakistani online store for bedding, women's nightwear and men's hoodies, sweatshirts and tracksuits. Coming soon: women's suits, mama &amp; baby, hand embroidery and accessories.</p></section>
  <section class="sec feat"><div><b>WhatsApp support</b>Questions about sizes or colours? Message 0308 9776345.</div><div><b>Easypaisa payment</b>Pay via Easypaisa and send the screenshot on WhatsApp.</div><div><b>Manual confirmation</b>Each order is checked by our team before it is processed.</div></section>`;
}
function category(slug) {
  const c = DB.categories.find(x => x.slug === slug);
  if (!c) return app.innerHTML = `<p class="soonbox">Collection not found. <a href="#/">Back home</a></p>`;
  const list = byCat(slug);
  app.innerHTML = `<div class="crumbs"><a href="#/">Home</a> / ${esc(c.name)}</div><h1>${esc(c.name)}</h1>` + (c.coming_soon ? `<div class="soonbox"><h2>Coming soon</h2><p>This collection is not available yet.</p></div>` : `<p class="sku">${list.length} products</p><div class="grid">${list.map(card).join("")}</div>`);
  document.querySelectorAll(".nav a").forEach(a => a.classList.toggle("on", a.dataset.c === slug));
}
function search(q) {
  q = decodeURIComponent(q || "").toLowerCase().trim();
  const r = DB.products.filter(p => [p.name, p.sku, catName(p.category)].join(" ").toLowerCase().includes(q));
  app.innerHTML = `<h1>Search: “${esc(q)}”</h1>${r.length ? `<div class="grid">${r.map(card).join("")}</div>` : `<p>No products found.</p>`}`;
}
function product(slug) {
  const p = DB.products.find(x => x.slug === slug);
  if (!p) return app.innerHTML = `<p class="soonbox">Product not found. <a href="#/">Back home</a></p>`;
  let size = null, colour = null, q = 1, img = 0;
  const related = DB.products.filter(x => x.category === p.category && x.id !== p.id).slice(0, 4);
  const draw = () => {
    app.innerHTML = `<div class="crumbs"><a href="#/">Home</a> / <a href="#/c/${esc(p.category)}">${esc(catName(p.category))}</a> / ${esc(p.name)}</div>
    <div class="pdp"><div class="gal"><div class="main"><img src="${esc(p.images[img])}" alt="${esc(p.name)}"></div>${p.images.length > 1 ? `<div class="thumbs">${p.images.map((u, i) => `<img data-i="${i}" class="${i === img ? "on" : ""}" src="${esc(u)}" alt="">`).join("")}</div>` : ""}</div>
    <div><h1>${esc(p.name)}</h1><div class="sku">SKU: ${esc(p.sku)} · ${esc(catName(p.category))}</div>
    <div class="price">${rs(p.price)} ${p.compare_at_price > p.price ? `<s>${rs(p.compare_at_price)}</s><span class="off">Save ${off(p)}%</span>` : ""}</div>
    <p>${esc(desc(p))}</p>
    ${p.sizes?.length ? `<div class="opts"><label>Size</label><div class="chips">${p.sizes.map(s => `<button class="chip ${s === size ? "on" : ""}" data-size="${esc(s)}">${esc(s)}</button>`).join("")}</div></div>` : ""}
    ${p.colours?.length ? `<div class="opts"><label>Colour</label><div class="chips">${p.colours.map(s => `<button class="chip ${s === colour ? "on" : ""}" data-col="${esc(s)}">${esc(s)}</button>`).join("")}</div></div>` : ""}
    ${!p.sizes?.length && !p.colours?.length ? `<p class="note">Sizes and colours for this item are confirmed on WhatsApp when you order.</p>` : ""}
    <div class="opts"><label>Quantity</label><div class="qty"><button data-q="-1">−</button><span>${q}</span><button data-q="1">+</button></div></div>
    <div class="stock ${p.in_stock === false ? "no" : ""}">${p.in_stock === false ? "Out of stock" : "In stock"}</div>
    <div class="actions"><button class="btn ghost" id="add" ${p.in_stock === false ? "disabled" : ""}>Add to bag</button><button class="btn" id="buy" ${p.in_stock === false ? "disabled" : ""}>Buy now</button></div></div></div>
    ${related.length ? `<section class="sec"><h2>You may also like</h2><div class="grid">${related.map(card).join("")}</div></section>` : ""}`;
    app.querySelectorAll("[data-i]").forEach(e => e.onclick = () => { img = +e.dataset.i; draw(); });
    app.querySelectorAll("[data-size]").forEach(e => e.onclick = () => { size = e.dataset.size; draw(); });
    app.querySelectorAll("[data-col]").forEach(e => e.onclick = () => { colour = e.dataset.col; draw(); });
    app.querySelectorAll("[data-q]").forEach(e => e.onclick = () => { q = Math.min(20, Math.max(1, q + +e.dataset.q)); draw(); });
    const add = () => { if (p.sizes?.length && !size) return toast("Please choose a size"), false; if (p.colours?.length && !colour) return toast("Please choose a colour"), false;
      const k = cart.find(i => i.sku === p.sku && i.size === size && i.colour === colour); if (k) k.quantity = Math.min(20, k.quantity + q); else cart.push({ sku: p.sku, size, colour, quantity: q }); save(); return true; };
    $("#add").onclick = () => add() && toast("Added to bag");
    $("#buy").onclick = () => add() && (location.hash = "#/checkout");
  };
  draw();
}
const lines = () => cart.map(i => ({ ...i, p: DB.products.find(p => p.sku === i.sku) })).filter(l => l.p);
const total = () => lines().reduce((s, l) => s + l.p.price * l.quantity, 0);
function cartPage() {
  const L = lines();
  if (!L.length) return app.innerHTML = `<h1>Your bag</h1><p>Your bag is empty.</p><a class="btn" href="#/">Continue shopping</a>`;
  app.innerHTML = `<h1>Your bag</h1><div class="two"><table class="tbl">${L.map((l, i) => `<tr><td><a class="line" href="#/p/${esc(l.p.slug)}"><img src="${esc(l.p.images[0])}" alt=""><span>${esc(l.p.name)}<br><small class="sku">${esc([l.size, l.colour].filter(Boolean).join(" · "))}</small></span></a></td>
    <td><div class="qty"><button data-d="${i}:-1">−</button><span>${l.quantity}</span><button data-d="${i}:1">+</button></div></td><td>${rs(l.p.price * l.quantity)}</td><td><button class="icon" data-rm="${i}" aria-label="Remove">✕</button></td></tr>`).join("")}</table>
    <div class="box"><div class="sum"><span>Subtotal</span><span>${rs(total())}</span></div><div class="sum"><span>Delivery</span><span>Confirmed on WhatsApp</span></div><div class="sum t"><span>Total</span><span>${rs(total())}</span></div><p><a class="btn" style="width:100%;text-align:center" href="#/checkout">Checkout</a></p></div></div>`;
  app.querySelectorAll("[data-d]").forEach(e => e.onclick = () => { const [i, d] = e.dataset.d.split(":").map(Number); const l = lines()[i]; const k = cart.find(c => c.sku === l.sku && c.size === l.size && c.colour === l.colour); k.quantity = Math.min(20, Math.max(1, k.quantity + d)); save(); cartPage(); });
  app.querySelectorAll("[data-rm]").forEach(e => e.onclick = () => { const l = lines()[+e.dataset.rm]; cart = cart.filter(c => !(c.sku === l.sku && c.size === l.size && c.colour === l.colour)); save(); cartPage(); });
}
function checkout() {
  const L = lines(); if (!L.length) return location.hash = "#/cart";
  const key = sessionStorage.getItem("shasai_idem") || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random()); sessionStorage.setItem("shasai_idem", key);
  app.innerHTML = `<h1>Checkout</h1><div class="two"><form id="co" class="f box"><h3>Delivery details</h3>
   <label>Full name<input name="name" required maxlength="100" autocomplete="name"></label>
   <label>Phone number<input name="phone" required inputmode="tel" placeholder="03XXXXXXXXX" autocomplete="tel"></label>
   <label>WhatsApp number<input name="whatsapp" required inputmode="tel" placeholder="03XXXXXXXXX"></label>
   <label>Complete address<textarea name="address" required rows="3" maxlength="300"></textarea></label>
   <label>City<input name="city" required maxlength="80"></label>
   <label>Delivery instructions (optional)<textarea name="instructions" rows="2" maxlength="300"></textarea></label>
   ${DB.backend ? "" : `<p class="err">The order system is not connected yet, so orders cannot be placed right now.</p>`}
   <div id="coErr" class="err"></div><button class="btn" ${DB.backend ? "" : "disabled"}>Place order</button></form>
   <div class="box"><h3>Order summary</h3>${L.map(l => `<div class="sum"><span>${esc(l.p.name)} × ${l.quantity}</span><span>${rs(l.p.price * l.quantity)}</span></div>`).join("")}<div class="sum t"><span>Total</span><span>${rs(total())}</span></div>
   <p class="note">Payment is by Easypaisa. After placing your order you'll get payment details and a WhatsApp link to send your payment screenshot. Your order is processed once our team verifies the payment manually.</p></div></div>`;
  $("#co").onsubmit = async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)), btn = e.target.querySelector("button"); btn.disabled = true; $("#coErr").textContent = "";
    try { const r = await fetch("/api/checkout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, idempotency_key: key, items: cart }) }); const d = await r.json();
      if (!r.ok) { $("#coErr").textContent = ({ invalid_phone: d.message, out_of_stock: `${d.name || "An item"} is out of stock.`, rate_limited: "Too many orders from this connection. Please wait a few minutes.", missing_fields: "Please fill in every required field." })[d.error] || "Sorry, we couldn't place your order. Please try again or message us on WhatsApp."; btn.disabled = false; return; }
      sessionStorage.setItem("shasai_order", JSON.stringify(d)); sessionStorage.removeItem("shasai_idem"); cart = []; save(); location.hash = "#/confirmation";
    } catch { $("#coErr").textContent = "Network problem. Please try again."; btn.disabled = false; }
  };
}
function confirmation() {
  const o = JSON.parse(sessionStorage.getItem("shasai_order") || "null"); if (!o) return location.hash = "#/";
  const msg = `Hello SHASAI, my order reference is ${o.reference}.\n` + (o.lines || []).map(l => `${l.quantity} x ${l.name} (${l.sku})${[l.size, l.colour].filter(Boolean).length ? " - " + [l.size, l.colour].filter(Boolean).join("/") : ""}`).join("\n") + `\nTotal: ${rs(o.total)}\nI am sending my payment screenshot.`;
  app.innerHTML = `<div class="box" style="max-width:640px;margin:40px auto"><div class="eyebrow">Order received</div><h1>Thank you!</h1><p>Your order reference: <b>${esc(o.reference)}</b><br>Total to pay: <b>${rs(o.total)}</b></p>
  <div class="pay"><b>Pay via Easypaisa</b><br>Account number: <b>03162133972</b><br>Account name: <b>Shazia</b></div>
  <p>Next: pay the total above, then send your <b>payment screenshot and order reference</b> on WhatsApp. We verify payments manually and confirm your order after that.</p>
  <a class="btn" target="_blank" rel="noopener" href="https://wa.me/${esc(o.whatsapp)}?text=${encodeURIComponent(msg)}">Send on WhatsApp</a> &nbsp; <a class="btn ghost" href="#/">Keep shopping</a></div>`;
}
const PAGES = { shipping: ["Shipping & payment", "Payment is by Easypaisa to the account shown after you place your order. Send your payment screenshot on WhatsApp (0308 9776345) with your order reference. Orders are processed after our team manually verifies the payment. Delivery time and charges are confirmed with you on WhatsApp."],
  returns: ["Returns", "For return or exchange questions, message us on WhatsApp at 0308 9776345 with your order reference and we will help."],
  privacy: ["Privacy", "We collect your name, phone, WhatsApp number and delivery address only to process and deliver your order. We don't sell your information."],
  contact: ["Contact", "WhatsApp: 0308 9776345. We reply to order and product questions there."] };
function page(k) { const [t, b] = PAGES[k] || ["Not found", ""]; app.innerHTML = `<h1>${esc(t)}</h1><p style="max-width:680px">${esc(b)}</p>`; }
function route() {
  const [, a, b] = (location.hash || "#/").split("/"); window.scrollTo(0, 0); $("#nav").classList.remove("open");
  document.querySelectorAll(".nav a").forEach(x => x.classList.remove("on"));
  ({ "": home, c: () => category(b), p: () => product(b), cart: cartPage, checkout, confirmation, search: () => search(b), page: () => page(b) }[a || ""] || home)();
}
$("#menuBtn").onclick = () => $("#nav").classList.toggle("open");
$("#searchForm").onsubmit = (e) => { e.preventDefault(); location.hash = "#/search/" + encodeURIComponent($("#q").value); };
$("#nl").onsubmit = async (e) => { e.preventDefault(); const m = $("#nlMsg"); try { const r = await fetch("/api/newsletter", { method: "POST", body: JSON.stringify({ email: e.target.email.value }) }); m.textContent = r.ok ? "Subscribed — thank you!" : "Couldn't subscribe right now."; if (r.ok) e.target.reset(); } catch { m.textContent = "Couldn't subscribe right now."; } };
window.addEventListener("hashchange", route);
load().then(() => { nav(); save(); route(); });
})();
