// Redeploy marker: apply current transactional email environment configuration.
// Server-side checkout. The browser sends ONLY product ids/skus, quantities, size/colour and customer details.
// Prices, names and stock come from the database. Duplicate submits are blocked by idempotency_key; basic rate limit by IP hash.
const crypto = require("crypto");
const { json, sb, configured, ipHash } = require("./_lib");
const WHATSAPP = "923089776345";
const clean = (s, n) => String(s ?? "").replace(/[\u0000-\u001f<>]/g, " ").trim().slice(0, n);
exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { error: "method_not_allowed" });
  if (!configured()) return json(503, { error: "backend_not_configured" });
  let b; try { b = JSON.parse(event.body || "{}"); } catch { return json(400, { error: "bad_json" }); }
  const c = { name: clean(b.name, 100), phone: clean(b.phone, 20), whatsapp: clean(b.whatsapp, 20), address: clean(b.address, 300), city: clean(b.city, 80), instructions: clean(b.instructions, 300) };
  const idem = clean(b.idempotency_key, 80);
  if (!c.name || !c.address || !c.city || idem.length < 8) return json(400, { error: "missing_fields" });
  const phoneOk = (p) => /^(\+?92|0)3\d{9}$/.test(p.replace(/[\s-]/g, ""));
  if (!phoneOk(c.phone) || !phoneOk(c.whatsapp)) return json(400, { error: "invalid_phone", message: "Enter a valid Pakistani mobile number, e.g. 03XXXXXXXXX." });
  if (!Array.isArray(b.items) || !b.items.length || b.items.length > 30) return json(400, { error: "invalid_items" });
  try {
    // idempotency: same key returns the original order instead of creating a second one
    const existing = await sb(`/rest/v1/orders?idempotency_key=eq.${encodeURIComponent(idem)}&select=reference,total`);
    if (existing.length) return json(200, { reference: existing[0].reference, total: existing[0].total, duplicate: true, whatsapp: WHATSAPP });
    // rate limit: max 5 orders per 10 minutes per IP
    const ih = ipHash(event), since = new Date(Date.now() - 10 * 60000).toISOString();
    const recent = await sb(`/rest/v1/orders?ip_hash=eq.${ih}&created_at=gte.${since}&select=id`);
    if (recent.length >= 5) return json(429, { error: "rate_limited" });
    // load authoritative product data
    const skus = [...new Set(b.items.map(i => clean(i.sku, 40)))];
    const prods = await sb(`/rest/v1/products?sku=in.(${skus.map(s => `"${s.replace(/"/g, "")}"`).join(",")})&active=eq.true&select=*`);
    const bySku = Object.fromEntries(prods.map(p => [p.sku, p]));
    const lines = [], need = {};
    for (const i of b.items) {
      const p = bySku[clean(i.sku, 40)], q = parseInt(i.quantity, 10);
      if (!p) return json(400, { error: "unknown_product", sku: i.sku });
      if (!(q >= 1 && q <= 20)) return json(400, { error: "invalid_quantity" });
      const size = clean(i.size, 20) || null, colour = clean(i.colour, 30) || null;
      if (p.sizes?.length && !p.sizes.includes(size)) return json(400, { error: "size_required", sku: p.sku });
      if (p.colours?.length && !p.colours.includes(colour)) return json(400, { error: "colour_required", sku: p.sku });
      need[p.sku] = (need[p.sku] || 0) + q;
      lines.push({ product_id: p.id, sku: p.sku, name: p.name, unit_price: p.price, quantity: q, size, colour });
    }
    for (const [sku, q] of Object.entries(need)) { const p = bySku[sku]; if (p.track_inventory && p.stock_qty < q) return json(409, { error: "out_of_stock", sku, name: p.name }); }
    const subtotal = lines.reduce((s, l) => s + l.unit_price * l.quantity, 0);
    const reference = `SH-${new Date().toISOString().slice(2, 10).replace(/-/g, "")}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const [order] = await sb("/rest/v1/orders", { method: "POST", body: { reference, idempotency_key: idem, customer_name: c.name, phone: c.phone, whatsapp: c.whatsapp, address: c.address, city: c.city, instructions: c.instructions || null, subtotal, total: subtotal, ip_hash: ih } });
    await sb("/rest/v1/order_items", { method: "POST", body: lines.map(l => ({ ...l, order_id: order.id })) });
    await sb("/rest/v1/order_events", { method: "POST", body: { order_id: order.id, event: "Order placed - awaiting payment", actor: "customer" } });
    for (const [sku, q] of Object.entries(need)) { const p = bySku[sku]; if (p.track_inventory) await sb(`/rest/v1/products?id=eq.${p.id}`, { method: "PATCH", body: { stock_qty: Math.max(0, p.stock_qty - q) } }); }
    // Send an owner email alert after the order is safely saved. Notification failure
    // must never turn a successful order into a failed checkout.
    let emailNotification = "not_configured";
    const resendKey = process.env.RESEND_API_KEY;
    const alertEmail = process.env.ORDER_ALERT_EMAIL || "abdullahgopang75@gmail.com";
    const fromEmail = process.env.RESEND_FROM;
    if (resendKey && fromEmail) {
      try {
        const itemText = lines.map(l => `- ${l.name} (${l.sku}) x${l.quantity} — PKR ${(l.unit_price * l.quantity).toLocaleString("en-PK")}${l.size ? `, size ${l.size}` : ""}${l.colour ? `, colour ${l.colour}` : ""}`).join("\\n");
        const message = [
          `New SHASAI order: ${reference}`,
          `Total: PKR ${subtotal.toLocaleString("en-PK")}`,
          `Customer: ${c.name}`,
          `Phone: ${c.phone}`,
          `WhatsApp: ${c.whatsapp}`,
          `Address: ${c.address}, ${c.city}`,
          `Instructions: ${c.instructions || "None"}`,
          "",
          "Items:",
          itemText
        ].join("\\n");
        const mail = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            from: fromEmail,
            to: [alertEmail],
            subject: `New SHASAI order — ${reference}`,
            text: message
          })
        });
        if (!mail.ok) {
          const detail = await mail.text();
          console.error("order email notification failed", { status: mail.status, detail: detail.slice(0, 500) });
          emailNotification = "failed";
        } else {
          emailNotification = "sent";
        }
      } catch (mailError) {
        console.error("order email notification error", mailError.message);
        emailNotification = "failed";
      }
    }
    return json(200, { reference, total: subtotal, lines: lines.map(l => ({ name: l.name, sku: l.sku, quantity: l.quantity, unit_price: l.unit_price, size: l.size, colour: l.colour })), whatsapp: WHATSAPP, emailNotification });
  } catch (e) { console.error("checkout error", { status: e.status, message: e.message, code: e.data?.code, details: e.data?.details, hint: e.data?.hint }); return json(500, { error: "checkout_failed" }); }
};
