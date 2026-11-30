const { json, sb, configured } = require("./_lib");
exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { error: "method_not_allowed" });
  if (!configured()) return json(503, { error: "backend_not_configured" });
  let email; try { email = String(JSON.parse(event.body || "{}").email || "").trim().toLowerCase().slice(0, 120); } catch {}
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || "")) return json(400, { error: "invalid_email" });
  try { await sb("/rest/v1/newsletter", { method: "POST", body: { email }, headers: { Prefer: "resolution=ignore-duplicates" } }); return json(200, { ok: true }); }
  catch { return json(500, { error: "failed" }); }
};
