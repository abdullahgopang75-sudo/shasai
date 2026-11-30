// Public catalogue. Reads from Supabase; returns 503 if backend not configured so the site can fall back to /products.json.
const { json, sb, configured } = require("./_lib");
exports.handler = async () => {
  if (!configured()) return json(503, { error: "backend_not_configured" });
  try {
    const [categories, products] = await Promise.all([
      sb("/rest/v1/categories?select=*&active=eq.true&order=sort_order"),
      sb("/rest/v1/products?select=*,product_images(url,sort_order)&active=eq.true&order=created_at")]);
    const out = products.map(p => ({ id: p.id, sku: p.sku, slug: p.slug, name: p.name, category: p.category_slug, description: p.description,
      price: p.price, compare_at_price: p.compare_at_price, sizes: p.sizes, colours: p.colours, featured: p.featured,
      in_stock: !p.track_inventory || p.stock_qty > 0, images: (p.product_images || []).sort((a, b) => a.sort_order - b.sort_order).map(i => i.url) }));
    return { ...json(200, { categories, products: out }), headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=60" } };
  } catch (e) { console.error("products error", { status: e.status, message: e.message, code: e.data?.code, details: e.data?.details, hint: e.data?.hint }); return json(500, { error: "failed_to_load", diagnostic: { status: e.status || null, code: e.data?.code || null, message: e.data?.message || e.message || "Unknown database error", details: e.data?.details || null, hint: e.data?.hint || null } }); }
};
