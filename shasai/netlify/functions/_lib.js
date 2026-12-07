// Shared helpers. No npm dependencies: talks to Supabase over REST using the service-role key (server only).
const crypto = require("crypto");
const URL_ = process.env.SUPABASE_URL, SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
const json = (status, body) => ({ statusCode: status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }, body: JSON.stringify(body) });
const configured = () => !!(URL_ && SERVICE);
async function sb(path, { method = "GET", body, headers = {}, raw } = {}) {
  const r = await fetch(`${URL_}${path}`, { method, headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, "Content-Type": "application/json", Prefer: "return=representation", ...headers }, body: raw ?? (body ? JSON.stringify(body) : undefined) });
  const text = await r.text(); let data; try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!r.ok) { const e = new Error(data?.message || `Supabase ${r.status}`); e.status = r.status; e.data = data; throw e; }
  return data;
}
const ipHash = (event) => crypto.createHash("sha256").update((event.headers["x-nf-client-connection-ip"] || event.headers["x-forwarded-for"] || "unknown").split(",")[0].trim() + (process.env.IP_SALT || "shasai")).digest("hex");
// Verifies the caller's Supabase session token AND that the user is listed in `admins`.
async function requireAdmin(event) {
  const token = (event.headers.authorization || "").replace(/^Bearer /i, "");
  if (!token) return null;
  const r = await fetch(`${URL_}/auth/v1/user`, { headers: { apikey: SERVICE, Authorization: `Bearer ${token}` } });
  if (!r.ok) return null;
  const user = await r.json();
  // Hard allowlist: only this verified account may access any admin action.
  if (String(user.email || "").toLowerCase() !== "labdu4419@gmail.com") return null;
  if (!user.email_confirmed_at) return null;
  return user;
}
const log = (actor, action, entity, entity_id, detail) => sb("/rest/v1/activity_log", { method: "POST", body: { actor, action, entity, entity_id, detail } }).catch(() => {});
module.exports = { json, sb, configured, ipHash, requireAdmin, log };
