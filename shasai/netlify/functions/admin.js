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
      case "aiAssistant":
        return json(503, { error: "apiway_ai_requires_hosting_migration", message: "Apiway AI is available inside Apiway-hosted apps. Move the SHASAI admin backend to Apiway to connect this assistant." });

      case "stats": {
        const [orders, products] = await Promise.all([sb("/rest/v1/orders?select=total,payment_status,fulfilment_status"), sb("/rest/v1/products?select=id,active")]);
        const verified = orders.filter(o => o.payment_status === "verified");
        return json(200, { orders: orders.length, awaiting_payment: orders.filter(o => o.payment_status === "awaiting_payment").length,
          to_fulfil: orders.filter(o => o.payment_status === "verified" && ["new", "confirmed", "packed"].includes(o.fulfilment_status)).length,
          verified_revenue: verified.reduce((s, o) => s + o.total, 0), products: products.length, active_products: products.filter(p => p.active).length });
      }
      case "listProducts": return json(200, await sb("/rest/v1/products?select=*,product_images(id,url,sort_order)&order=created_at"));
      case "saveProduct": {
        const p = b.product || {};
        const row = { name: String(p.name || "").trim().slice(0, 150), sku: String(p.sku || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 40), category_slug: String(p.category_slug || "").trim(), description: String(p.description || "").slice(0, 4000),
          price: int(p.price), compare_at_price: p.compare_at_price === "" || p.compare_at_price == null ? null : int(p.compare_at_price), sizes: arr(p.sizes), colours: arr(p.colours),
          track_inventory: !!p.track_inventory, stock_qty: int(p.stock_qty) ?? 0, active: p.active !== false, featured: !!p.featured, updated_at: new Date().toISOString() };
        if (!row.name) return json(400, { error: "product_name_required", message: "Enter a product name." });
        if (!row.sku) return json(400, { error: "product_sku_required", message: "Enter a unique SKU." });
        if (row.price == null) return json(400, { error: "valid_price_required", message: "Enter a valid whole-number price in rupees." });
        if (!row.category_slug) return json(400, { error: "product_category_required", message: "Choose a product category." });
        if (row.compare_at_price != null && row.compare_at_price < row.price) return json(400, { error: "compare_at_below_price", message: "Compare-at price cannot be lower than the selling price." });
        const category = await sb(`/rest/v1/categories?slug=eq.${encodeURIComponent(row.category_slug)}&select=slug&limit=1`);
        if (!category.length) return json(400, { error: "invalid_product_category", message: "That category no longer exists. Refresh the Products tab and choose a valid category." });
        if (!p.id) {
          const duplicate = await sb(`/rest/v1/products?sku=eq.${encodeURIComponent(row.sku)}&select=id&limit=1`);
          if (duplicate.length) return json(409, { error: "duplicate_sku", message: `SKU ${row.sku} is already in use. Choose a different SKU or edit the existing product.` });
        }
        row.slug = p.slug || `${row.name}-${row.sku}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
        if (p.needs_review) row.needs_review = arr(p.needs_review);
        try {
          const res = p.id
            ? await sb(`/rest/v1/products?id=eq.${p.id}`, { method: "PATCH", body: row })
            : await sb("/rest/v1/products", { method: "POST", body: row });
          if (!res || !res[0]) return json(500, { error: "product_save_empty_response", message: "The database did not return the saved product. Refresh and try again." });
          await log(who, p.id ? "product.update" : "product.create", "product", res[0].id, row);
          return json(200, res[0]);
        } catch (e) {
          if (e.data?.code === "23505") return json(409, { error: "duplicate_product_value", message: "That SKU or product URL is already in use. Change the SKU and try again." });
          if (e.data?.code === "23503") return json(400, { error: "invalid_product_category", message: "The selected category is invalid. Refresh the Products tab and choose a valid category." });
          throw e;
        }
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
