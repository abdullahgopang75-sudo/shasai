(() => {
const $ = (s, r = document) => r.querySelector(s), root = $("#root");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const rs = (n) => "Rs. " + Number(n).toLocaleString("en-PK");
const toast = (m) => { const t = $("#toast"); t.textContent = m; t.classList.add("on"); setTimeout(() => t.classList.remove("on"), 2600); };
let cfg, session = JSON.parse(sessionStorage.getItem("shasai_admin") || "null"), tab = "dashboard", cats = [];
async function api(action, data = {}) {
  const r = await fetch("/api/admin", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token }, body: JSON.stringify({ action, ...data }) });
  if (r.status === 401) { session = null; sessionStorage.removeItem("shasai_admin"); init(); throw new Error("Session expired - sign in again"); }
  const d = await r.json(); if (!r.ok) throw new Error(d.message || d.error || "Request failed"); return d;
}
async function login(email, password) {
  if (String(email).trim().toLowerCase() !== "labdu4419@gmail.com") throw new Error("Only labdu4419@gmail.com is authorized.");
  const r = await fetch(`${cfg.supabaseUrl}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: cfg.anonKey, "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
  if (!r.ok) throw new Error("Wrong email or password"); session = await r.json(); sessionStorage.setItem("shasai_admin", JSON.stringify({ access_token: session.access_token }));
  try { await api("whoami"); } catch { sessionStorage.removeItem("shasai_admin"); session = null; throw new Error("This account is not an admin"); }
}
async function init() {
  cfg = await (await fetch("/api/config")).json();
  if (!cfg.supabaseUrl) return root.innerHTML = `<h1>Admin</h1><p class="err">Backend not configured: set SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY in Netlify.</p>`;
  if (!session) return root.innerHTML = `<form id="lg" class="f box" style="max-width:380px;margin:80px auto"><div class="logo">SHASAI</div><h3>Admin sign in</h3><label>Authorized email<input name="e" type="email" value="labdu4419@gmail.com" readonly autocomplete="username"></label><label>Password<input name="p" type="password" required autocomplete="current-password"></label><div class="err" id="le"></div><button class="btn">Sign in</button></form>`,
    $("#lg").onsubmit = async (e) => { e.preventDefault(); try { await login(e.target.e.value, e.target.p.value); init(); } catch (x) { $("#le").textContent = x.message; } };
  cats = await api("listCategories"); shell();
}
function shell() {
  root.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;padding:16px 0"><div class="logo">SHASAI <small style="font:13px Inter;letter-spacing:0">Admin</small></div><button class="btn sm ghost" id="out">Sign out</button></div>
  <div class="tabs">${["dashboard", "orders", "products", "categories", "activity", "assistant"].map(t => `<button data-t="${t}" class="${t === tab ? "on" : ""}">${t[0].toUpperCase() + t.slice(1)}</button>`).join("")}</div><div id="pane"></div>`;
  root.querySelectorAll("[data-t]").forEach(b => b.onclick = () => { tab = b.dataset.t; shell(); });
  $("#out").onclick = () => { sessionStorage.removeItem("shasai_admin"); session = null; init(); };
  ({ dashboard, orders, products, categories, activity, assistant }[tab])().catch(e => toast(e.message));
}
async function dashboard() { const s = await api("stats"); $("#pane").innerHTML = `<div class="stats">${[["Orders", s.orders], ["Awaiting payment", s.awaiting_payment], ["Paid, to fulfil", s.to_fulfil], ["Verified revenue", rs(s.verified_revenue)], ["Products", `${s.active_products} / ${s.products}`]].map(([k, v]) => `<div class="box"><b>${v}</b>${k}</div>`).join("")}</div>`; }
const PAY = ["awaiting_payment", "screenshot_received", "verified", "rejected", "refunded"], FUL = ["new", "confirmed", "packed", "shipped", "delivered", "cancelled"];
async function orders(filter = {}) {
  const list = await api("listOrders", filter);
  $("#pane").innerHTML = `<div class="row"><input id="os" placeholder="Search ref, name, phone" value="${esc(filter.search || "")}"><select id="op"><option value="">All payment</option>${PAY.map(p => `<option ${filter.payment_status === p ? "selected" : ""}>${p}</option>`).join("")}</select><select id="of"><option value="">All fulfilment</option>${FUL.map(p => `<option ${filter.fulfilment_status === p ? "selected" : ""}>${p}</option>`).join("")}</select><button class="btn sm" id="ogo">Filter</button></div>
  <div style="overflow:auto"><table class="tbl"><tr><th>Ref</th><th>Customer</th><th>Total</th><th>Payment</th><th>Fulfilment</th><th>Date</th><th></th></tr>${list.map(o => `<tr><td><b>${esc(o.reference)}</b></td><td>${esc(o.customer_name)}<br><small>${esc(o.whatsapp)}</small></td><td>${rs(o.total)}</td><td><span class="pill">${o.payment_status}</span></td><td><span class="pill">${o.fulfilment_status}</span></td><td>${new Date(o.created_at).toLocaleString()}</td><td><button class="btn sm ghost" data-o="${o.id}">Open</button></td></tr>`).join("") || `<tr><td colspan="7">No orders.</td></tr>`}</table></div><div id="od"></div>`;
  $("#ogo").onclick = () => orders({ search: $("#os").value, payment_status: $("#op").value, fulfilment_status: $("#of").value });
  document.querySelectorAll("[data-o]").forEach(b => b.onclick = async () => { const o = list.find(x => x.id === b.dataset.o), ev = await api("orderEvents", { order_id: o.id });
    $("#od").innerHTML = `<div class="box" style="margin-top:18px"><h3>${esc(o.reference)}</h3><p>${esc(o.customer_name)} · ${esc(o.phone)} · WhatsApp ${esc(o.whatsapp)}<br>${esc(o.address)}, ${esc(o.city)}${o.instructions ? `<br><i>${esc(o.instructions)}</i>` : ""}</p>
    <table class="tbl">${o.order_items.map(i => `<tr><td>${esc(i.name)} <small>${esc(i.sku)} ${esc([i.size, i.colour].filter(Boolean).join("/"))}</small></td><td>× ${i.quantity}</td><td>${rs(i.unit_price * i.quantity)}</td></tr>`).join("")}<tr><td colspan="2"><b>Total</b></td><td><b>${rs(o.total)}</b></td></tr></table>
    <div class="row"><select id="np">${PAY.map(p => `<option ${o.payment_status === p ? "selected" : ""}>${p}</option>`).join("")}</select><select id="nf">${FUL.map(p => `<option ${o.fulfilment_status === p ? "selected" : ""}>${p}</option>`).join("")}</select><button class="btn sm" id="sv">Save status</button></div>
    <h4>History</h4>${ev.map(e => `<div><small>${new Date(e.created_at).toLocaleString()} · ${esc(e.actor)}</small> ${esc(e.event)}</div>`).join("")}</div>`;
    $("#sv").onclick = async () => { try { await api("updateOrder", { order_id: o.id, payment_status: $("#np").value, fulfilment_status: $("#nf").value }); toast("Order updated"); orders(filter); } catch (e) { toast(e.message); } }; $("#od").scrollIntoView({ behavior: "smooth" }); });
}
async function products() {
  const list = await api("listProducts");
  $("#pane").innerHTML = `<div class="row"><input id="ps" placeholder="Filter by name or SKU"><button class="btn sm" id="pn" type="button">+ New product</button><button class="btn sm ghost" id="pb" type="button">Import products + photos</button></div><div id="bulkpanel"></div><div style="overflow:auto"><table class="tbl" id="pt"></table></div><div id="pe"></div>`;
  const draw = () => { const q = $("#ps").value.toLowerCase(); $("#pt").innerHTML = `<tr><th></th><th>Name / SKU</th><th>Category</th><th>Price</th><th>Status</th><th></th></tr>` + list.filter(p => (p.name + p.sku).toLowerCase().includes(q)).map(p => `<tr><td><img src="${esc((p.product_images.sort((a, b) => a.sort_order - b.sort_order)[0] || {}).url || "")}" alt=""></td><td>${esc(p.name)}<br><small>${esc(p.sku)}</small>${p.needs_review?.length ? `<br><small class="rv">${p.needs_review.length} to review</small>` : ""}</td><td>${esc(p.category_slug)}</td><td>${rs(p.price)}<br><small><s>${p.compare_at_price ? rs(p.compare_at_price) : ""}</s></small></td><td>${p.active ? "Active" : "Hidden"}</td><td><button class="btn sm ghost" data-e="${p.id}">Edit</button></td></tr>`).join(""); document.querySelectorAll("[data-e]").forEach(b => b.onclick = () => edit(list.find(x => x.id === b.dataset.e))); };
  $("#ps").oninput = draw;
  $("#pn").onclick = () => edit({ active: true, price: "", sku: "SH-NEW-" + Date.now().toString().slice(-6), category_slug: cats.find(c => !c.coming_soon)?.slug, product_images: [] });
  $("#pb").onclick = showBulkImport;
  draw();
  function showBulkImport() {
    $("#bulkpanel").innerHTML = `<div class="box" style="margin:12px 0"><h3>Bulk import products</h3><p>Choose the SHASAI CSV and all matching product photos. The filename in the CSV must match each photo filename.</p><label>Product CSV<input id="bulkcsv" type="file" accept=".csv,text/csv" required></label><label>Product photos<input id="bulkphotos" type="file" accept="image/jpeg,image/png,image/webp" multiple required></label><p><button class="btn sm" type="button" id="bulkgo">Import products</button></p><div id="bulkstatus" aria-live="polite"></div></div>`;
    $("#bulkgo").onclick = async () => {
      const csvFile = $("#bulkcsv").files[0], photos = [...($("#bulkphotos").files || [])];
      if (!csvFile || !photos.length) return toast("Choose the CSV and product photos first.");
      const rows = parseCsv(await csvFile.text());
      if (!rows.length) return toast("The CSV has no product rows.");
      const byName = new Map(photos.map(file => [file.name.toLowerCase(), file]));
      const status = $("#bulkstatus"), btn = $("#bulkgo"); btn.disabled = true;
      let added = 0, failed = 0;
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i], photo = byName.get(String(r.image_filename || "").trim().toLowerCase());
        status.textContent = `Importing ${i + 1} of ${rows.length}: ${r.name || "product"}…`;
        try {
          const product = await api("saveProduct", { product: {
            name: r.name, sku: r.sku, category_slug: r.category_slug || "bedding",
            price: r.price, compare_at_price: r.compare_at_price || null, description: r.description || "",
            sizes: r.sizes || "", colours: r.colours || "", active: true, track_inventory: false, stock_qty: 0, featured: false
          }});
          if (photo) {
            if (photo.size > 4 * 1024 * 1024) throw new Error(`${photo.name} is over 4 MB`);
            const data = await new Promise((resolve, reject) => { const fr = new FileReader(); fr.onload = () => resolve(fr.result.split(",")[1]); fr.onerror = () => reject(new Error("Could not read " + photo.name)); fr.readAsDataURL(photo); });
            await api("uploadImage", { product_id: product.id, data });
          }
          added++;
        } catch (err) { failed++; status.textContent = `Imported ${added}; failed ${failed}. Latest: ${r.sku}: ${err.message}`; }
      }
      toast(`Import finished: ${added} added, ${failed} failed`);
      status.textContent = `Finished. ${added} products added; ${failed} failed. Refresh the product list to review them.`;
      btn.disabled = false; await products();
    };
  }
  function parseCsv(text) {
    const lines = []; let row = [], cell = "", quoted = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === '"' && quoted && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = !quoted;
      else if (ch === "," && !quoted) { row.push(cell); cell = ""; }
      else if ((ch === "\\n" || ch === "\\r") && !quoted) { if (ch === "\\r" && text[i + 1] === "\\n") i++; row.push(cell); if (row.some(v => v.trim())) lines.push(row); row = []; cell = ""; }
      else cell += ch;
    }
    row.push(cell); if (row.some(v => v.trim())) lines.push(row);
    if (lines.length < 2) return [];
    const headers = lines.shift().map(h => h.trim().toLowerCase());
    return lines.map(values => Object.fromEntries(headers.map((h, i) => [h, (values[i] || "").trim()])));
  }
  function edit(p) {
    const cat = (s) => cats.find(c => c.slug === s) || {};
    $("#pe").innerHTML = `<form id="pf" class="f box" style="margin-top:18px"><h3>${p.id ? "Edit" : "New"} product</h3>
    ${p.needs_review?.length ? `<div class="note">To review: ${p.needs_review.map(esc).join(" · ")}</div>` : ""}
    <div class="row"><label>Name<input name="name" required value="${esc(p.name)}"></label><label>SKU<input name="sku" required value="${esc(p.sku)}" placeholder="e.g. SH-BED-041"></label></div>
    <div class="row"><label>Category<select name="category_slug">${cats.map(c => `<option value="${c.slug}" ${c.slug === p.category_slug ? "selected" : ""}>${esc(c.name)}${c.coming_soon ? " (coming soon)" : ""}</option>`).join("")}</select></label><label>Price (Rs.)<input name="price" type="number" min="0" required value="${esc(p.price)}"></label><label>Compare-at (Rs.)<input name="compare_at_price" type="number" min="0" value="${esc(p.compare_at_price ?? "")}"></label></div>
    <label>Description<textarea name="description" rows="3">${esc(p.description)}</textarea></label>
    <div class="row"><label>Sizes (comma separated)<input name="sizes" value="${esc((p.sizes || []).join(", "))}"></label><label>Colours (comma separated)<input name="colours" value="${esc((p.colours || []).join(", "))}"></label></div>
    <div class="row"><label><input type="checkbox" name="track_inventory" ${p.track_inventory ? "checked" : ""} style="width:auto"> Track inventory</label><label>Stock qty<input name="stock_qty" type="number" min="0" value="${esc(p.stock_qty ?? 0)}"></label><label><input type="checkbox" name="active" ${p.active !== false ? "checked" : ""} style="width:auto"> Active (visible)</label><label><input type="checkbox" name="featured" ${p.featured ? "checked" : ""} style="width:auto"> Featured</label></div>
    <div id="producterror" class="err" role="alert" style="margin:8px 0"></div><div class="row"><button class="btn">Save product</button>${p.id ? `<button type="button" class="btn ghost" id="del">Delete</button>` : ""}</div>
    ${p.id ? `<h4>Images</h4><div class="imgs">${p.product_images.sort((a, b) => a.sort_order - b.sort_order).map(i => `<div><img src="${esc(i.url)}" alt=""><button type="button" class="btn sm" data-di="${i.id}">✕</button></div>`).join("")}</div><label>Add product photo (JPG/PNG/WebP, max 4 MB)<input type="file" id="up" accept="image/jpeg,image/png,image/webp"></label>` : `<h4>Product photo</h4><label>Add photo now (optional — JPG/PNG/WebP, max 4 MB)<input type="file" id="newup" accept="image/jpeg,image/png,image/webp"></label><small>Your photo will upload automatically when you save this new product.</small>`}</form>`;
    $("#pf").onsubmit = async (e) => { e.preventDefault(); const f = new FormData(e.target), o = Object.fromEntries(f); const pr = { ...p, ...o, track_inventory: !!f.get("track_inventory"), active: !!f.get("active"), featured: !!f.get("featured") };
      try { const photo = $("#newup")?.files?.[0]; if (photo && photo.size > 4 * 1024 * 1024) throw new Error("Photo is over 4 MB"); const saved = await api("saveProduct", { product: pr }); if (photo) { const data = await new Promise((resolve, reject) => { const fr = new FileReader(); fr.onload = () => resolve(fr.result.split(",")[1]); fr.onerror = () => reject(new Error("Could not read photo")); fr.readAsDataURL(photo); }); await api("uploadImage", { product_id: saved.id, data }); toast("Product saved and photo uploaded!"); } else { toast("Product saved."); } await products(); const editButton = document.querySelector(`[data-e="${saved.id}"]`); if (editButton) editButton.click(); } catch (x) { toast(x.message); } };
    if (p.id) {
      $("#del").onclick = async () => { if (!confirm("Delete this product?")) return; try { const r = await api("deleteProduct", { id: p.id }); toast(r.note || "Deleted"); products(); } catch (x) { toast(x.message); } };
      document.querySelectorAll("[data-di]").forEach(b => b.onclick = async () => { await api("deleteImage", { id: b.dataset.di }); toast("Image removed"); products(); });
      $("#up").onchange = async (e) => { const file = e.target.files[0]; if (!file) return; if (file.size > 4 * 1024 * 1024) return toast("File over 4 MB");
        const data = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result.split(",")[1]); fr.readAsDataURL(file); });
        try { await api("uploadImage", { product_id: p.id, data }); toast("Image uploaded"); products(); } catch (x) { toast(x.message); } };
    }
    $("#pe").scrollIntoView({ behavior: "smooth" });
  }
}
async function categories() {
  $("#pane").innerHTML = `<table class="tbl"><tr><th>Slug</th><th>Name</th><th>Order</th><th>Coming soon</th><th>Active</th><th></th></tr>${cats.map((c, i) => `<tr data-r="${i}"><td>${esc(c.slug)}</td><td><input value="${esc(c.name)}" data-k="name"></td><td><input type="number" value="${c.sort_order}" data-k="sort_order" style="width:70px"></td><td><input type="checkbox" data-k="coming_soon" ${c.coming_soon ? "checked" : ""}></td><td><input type="checkbox" data-k="active" ${c.active ? "checked" : ""}></td><td><button class="btn sm" data-s="${i}">Save</button></td></tr>`).join("")}</table>
  <div class="row"><input id="ns" placeholder="new-slug"><input id="nn" placeholder="New category name"><button class="btn sm" id="na">Add</button></div>`;
  document.querySelectorAll("[data-s]").forEach(b => b.onclick = async () => { const tr = b.closest("tr"), c = cats[+b.dataset.s], v = (k) => { const e = tr.querySelector(`[data-k=${k}]`); return e.type === "checkbox" ? e.checked : e.value; };
    try { await api("saveCategory", { category: { ...c, name: v("name"), sort_order: v("sort_order"), coming_soon: v("coming_soon"), active: v("active") } }); cats = await api("listCategories"); toast("Saved"); } catch (x) { toast(x.message); } });
  $("#na").onclick = async () => { try { await api("saveCategory", { category: { slug: $("#ns").value, name: $("#nn").value, coming_soon: true } }); cats = await api("listCategories"); categories(); } catch (x) { toast(x.message); } };
}
async function activity() { const a = await api("activity"); $("#pane").innerHTML = `<table class="tbl"><tr><th>When</th><th>Who</th><th>Action</th><th>Entity</th></tr>${a.map(x => `<tr><td>${new Date(x.created_at).toLocaleString()}</td><td>${esc(x.actor)}</td><td>${esc(x.action)}</td><td>${esc(x.entity)} ${esc(x.entity_id)}</td></tr>`).join("")}</table>`; }
async function assistant() {
  $("#pane").innerHTML = '<div class="box" style="max-width:850px"><h2>SHASAI AI Assistant</h2><p>Ask for help with products, descriptions, categories, orders, stock or running your store. It explains what to do; changes are made by you in the relevant admin tab.</p><div id="chatlog" aria-live="polite" style="min-height:180px;max-height:420px;overflow:auto;padding:12px;background:var(--beige);margin:14px 0;border-radius:4px"><p>Hi! I\'m your SHASAI store assistant. What would you like help with?</p></div><form id="askai" class="row"><input id="aiprompt" placeholder="Ask something about your store…" maxlength="2500" required><button class="btn sm">Ask AI</button></form><small id="aistatus"></small></div>';
  const logbox=$("#chatlog"), form=$("#askai"), field=$("#aiprompt"), status=$("#aistatus");
  form.onsubmit=async e=>{e.preventDefault();const prompt=field.value.trim();if(!prompt)return;const user=document.createElement("p");user.textContent="You: "+prompt;logbox.append(user);field.value="";status.textContent="Thinking…";form.querySelector("button").disabled=true;
    try{const r=await api("aiAssistant",{prompt});const reply=document.createElement("p");reply.textContent="SHASAI AI: "+r.answer;logbox.append(reply);status.textContent="";}catch(x){status.textContent=x.message.includes("apiway_ai_requires_hosting_migration")?"Apiway AI is built into Apiway-hosted apps. The SHASAI admin backend must be moved to Apiway before this assistant can use it.":x.message;}finally{form.querySelector("button").disabled=false;logbox.scrollTop=logbox.scrollHeight;}
  };
}
init();
})();
