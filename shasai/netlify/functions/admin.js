// Single protected admin endpoint: POST { action, ... } with Authorization: Bearer <supabase session token>.
const crypto = require("crypto");
const { json, sb, configured, requireAdmin, log } = require("./_lib");
const PAY = ["awaiting_payment", "screenshot_received", "verified", "rejected", "refunded"];
const FUL = ["new", "confirmed", "packed", "shipped", "delivered", "cancelled"];
const int = (v) => { const n = parseInt(v, 10); return Number.isFinite(n) && n >= 0 ? n : null; };
const arr = (v) => (Array.isArray(v) ? v : String(v || "").split(",")).map(s => String(s).trim()).filter(Boolean).slice(0, 30);
function sniff(buf) { // validate real file type from magic bytes, not the client-supplied type
  if (buf[0] === 0xff && buf[1] === 0xd8) return ["jpg", "image/jpeg"];
  if (buf.slice(0, 8).toString("hex") === "89504e470d0a1a0a") return ["png", "image/png"];
  if (buf.slice(0, 4).toString() === "RIFF" && buf.slice(8, 12).toString() === "WEBP") return ["webp", "image/webp"];
  return null;
}
exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { error: "method_not_allowed" });
  if (!configured()) return json(503, { error: "backend_not_configured" });
  const admin = await requireAdmin(event);
  if (!admin) return json(401, { error: "unauthorised" });
  let b; try { b = JSON.parse(event.body || "{}"); } catch { return json(400, { error: "bad_json" }); }
  const who = admin.email;
  try {
    switch (b.action) {
      case "whoami": return json(200, { email: who });
      case "aiAssistant": {
        const prompt = String(b.prompt || "").trim().slice(0, 2500);
        if (!prompt) return json(400, { error: "message_required" });
        if (!process.env.GEMINI_API_KEY) return json(503, { error: "ai_not_configured", message: "Add GEMINI_API_KEY from Google AI Studio to Netlify environment variables." });
        const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(process.env.GEMINI_API_KEY)}`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ systemInstruction: { parts: [{ text: "You are SHASAI Store Assistant. Help the store owner operate their Pakistani online shop. Explain tasks in plain simple language. You can advise on products, descriptions, categories, pricing presentation, orders, stock, and store operations. You cannot directly change the database or publish changes; tell the owner which admin tab to use. Do not invent order or sales data. Keep replies concise and actionable." }] }, contents: [{ role: "user", parts: [{ text: prompt }] }] })
        });
        const payload = await response.json();
        if (!response.ok) return json(502, { error: "ai_provider_error", message: payload.error?.message || "Google AI request failed." });
        const answer = payload.candidates?.[0]?.content?.parts?.map(x => x.text || "").join("\n").trim();
        return json(200, { answer: answer || "I could not generate a response. Please try again." });
      }
      case "stats": {
        const [orders, products] = await Promise.all([sb("/rest/v1/orders?select=total,payment_status,fulfilment_status"), sb("/rest/v1/products?select=id,active")]);
        const verified = orders.filter(o => o.payment_status === "verified");
        return json(200, { orders: orders.length, awaiting_payment: orders.filter(o => o.payment_status === "awaiting_payment").length,
          to_fulfil: orders.filter(o => o.payment_status === "verified" && ["new", "confirmed", "packed"].includes(o.fulfilment_status)).length,
          verified_revenue: verified.reduce((s, o) => s + o.total, 0), products: products.length, active_products: products.filter(p => p.active).length });
      }
      case "listProducts": return json(200, await sb("/rest/v1/products?select=*,product_images(id,url,sort_order)&order=created_at"));
      case "saveProduct": {
        const p = b.product || {}, row = { name: String(p.name || "").slice(0, 150), sku: String(p.sku || "").slice(0, 40), category_slug: p.category_slug, description: String(p.description || "").slice(0, 4000),
          price: int(p.price), compare_at_price: p.compare_at_price === "" || p.compare_at_price == null ? null : int(p.compare_at_price), sizes: arr(p.sizes), colours: arr(p.colours),
          track_inventory: !!p.track_inventory, stock_qty: int(p.stock_qty) ?? 0, active: p.active !== false, featured: !!p.featured, updated_at: new Date().toISOString() };
        if (!row.name || !row.sku || row.price == null || !row.category_slug) return json(400, { error: "name_sku_price_category_required" });
        if (row.compare_at_price != null && row.compare_at_price < row.price) return json(400, { error: "compare_at_below_price" });
        row.slug = String(p.slug || row.sku).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
        if (p.needs_review) row.needs_review = arr(p.needs_review);
        let res;
        if (p.id) res = await sb(`/rest/v1/products?id=eq.${p.id}`, { method: "PATCH", body: row }); else res = await sb("/rest/v1/products", { method: "POST", body: row });
        await log(who, p.id ? "product.update" : "product.create", "product", res[0].id, row);
        return json(200, res[0]);
      }
      case "deleteProduct": {
        const used = await sb(`/rest/v1/order_items?product_id=eq.${b.id}&select=id&limit=1`);
        if (used.length) { await sb(`/rest/v1/products?id=eq.${b.id}`, { method: "PATCH", body: { active: false } }); await log(who, "product.deactivate", "product", b.id); return json(200, { deactivated: true, note: "Product is in past orders, so it was hidden instead of deleted." }); }
        await sb(`/rest/v1/products?id=eq.${b.id}`, { method: "DELETE" }); await log(who, "product.delete", "product", b.id); return json(200, { deleted: true });
      }
      case "uploadImage": {
        const buf = Buffer.from(String(b.data || ""), "base64");
        if (!buf.length || buf.length > 4 * 1024 * 1024) return json(400, { error: "file_too_large_or_empty", max_mb: 4 });
        const t = sniff(buf); if (!t) return json(400, { error: "only_jpg_png_webp_allowed" });
        const path = `${b.product_id}/${crypto.randomBytes(8).toString("hex")}.${t[0]}`;
        const r = await fetch(`${process.env.SUPABASE_URL}/storage/v1/object/product-images/${path}`, { method: "POST", headers: { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`, "Content-Type": t[1] }, body: buf });
        if (!r.ok) return json(500, { error: "upload_failed" });
        const url = `${process.env.SUPABASE_URL}/storage/v1/object/public/product-images/${path}`;
        const count = (await sb(`/rest/v1/product_images?product_id=eq.${b.product_id}&select=id`)).length;
        const [img] = await sb("/rest/v1/product_images", { method: "POST", body: { product_id: b.product_id, url, sort_order: count } });
        await log(who, "image.upload", "product", b.product_id, { url }); return json(200, img);
      }
      case "deleteImage": await sb(`/rest/v1/product_images?id=eq.${b.id}`, { method: "DELETE" }); await log(who, "image.delete", "image", b.id); return json(200, { ok: true });
      case "reorderImages": for (const [i, id] of (b.ids || []).entries()) await sb(`/rest/v1/product_images?id=eq.${id}`, { method: "PATCH", body: { sort_order: i } }); return json(200, { ok: true });
      case "listCategories": return json(200, await sb("/rest/v1/categories?select=*&order=sort_order"));
      case "saveCategory": { const c = b.category || {}; if (!c.slug || !c.name) return json(400, { error: "slug_name_required" });
        const row = { slug: String(c.slug).toLowerCase().replace(/[^a-z0-9-]/g, ""), name: String(c.name).slice(0, 80), sort_order: int(c.sort_order) ?? 0, coming_soon: !!c.coming_soon, active: c.active !== false, default_price: int(c.default_price), default_compare_at: int(c.default_compare_at) };
        const r = await sb("/rest/v1/categories", { method: "POST", body: row, headers: { Prefer: "resolution=merge-duplicates,return=representation" } }); await log(who, "category.save", "category", row.slug, row); return json(200, r[0]); }
      case "listOrders": {
        let q = "/rest/v1/orders?select=*,order_items(*)&order=created_at.desc&limit=200";
        if (PAY.includes(b.payment_status)) q += `&payment_status=eq.${b.payment_status}`;
        if (FUL.includes(b.fulfilment_status)) q += `&fulfilment_status=eq.${b.fulfilment_status}`;
        if (b.search) { const s = String(b.search).replace(/[^\w\s@.+-]/g, "").slice(0, 40); q += `&or=(reference.ilike.*${s}*,customer_name.ilike.*${s}*,phone.ilike.*${s}*,whatsapp.ilike.*${s}*)`; }
        return json(200, await sb(q));
      }
      case "orderEvents": return json(200, await sb(`/rest/v1/order_events?order_id=eq.${b.order_id}&order=created_at.desc`));
      case "updateOrder": {
        const patch = { updated_at: new Date().toISOString() }, notes = [];
        if (b.payment_status) { if (!PAY.includes(b.payment_status)) return json(400, { error: "bad_payment_status" }); patch.payment_status = b.payment_status; notes.push(`Payment -> ${b.payment_status}`); }
        if (b.fulfilment_status) { if (!FUL.includes(b.fulfilment_status)) return json(400, { error: "bad_fulfilment_status" }); patch.fulfilment_status = b.fulfilment_status; notes.push(`Fulfilment -> ${b.fulfilment_status}`); }
        if (notes.length === 0) return json(400, { error: "nothing_to_update" });
        const r = await sb(`/rest/v1/orders?id=eq.${b.order_id}`, { method: "PATCH", body: patch });
        await sb("/rest/v1/order_events", { method: "POST", body: { order_id: b.order_id, event: notes.join("; "), actor: who } });
        await log(who, "order.update", "order", b.order_id, patch); return json(200, r[0]);
      }
      case "activity": return json(200, await sb("/rest/v1/activity_log?select=*&order=created_at.desc&limit=100"));
      default: return json(400, { error: "unknown_action" });
    }
  } catch (e) { console.error("admin error", b.action, e.message); return json(500, { error: "server_error", message: e.message }); }
};
