// Public (non-secret) config for the browser: Supabase URL + anon key (anon key is designed to be public; RLS protects data).
exports.handler = async () => ({ statusCode: 200, headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ supabaseUrl: process.env.SUPABASE_URL || null, anonKey: process.env.SUPABASE_ANON_KEY || null, whatsapp: "923089776345" }) });
