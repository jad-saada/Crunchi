// Sends one notification (by id) as Web Push to the right devices.
// Called by the database (trigger on public.notifications) with a shared secret kept in public.push_config.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const { id, secret } = await req.json().catch(() => ({}));
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: cfg, error: cfgErr } = await sb.from("push_config").select("k,v");
  if (cfgErr) return json({ error: cfgErr.message }, 500);
  const c = Object.fromEntries((cfg || []).map((r: { k: string; v: string }) => [r.k, r.v]));
  if (!secret || secret !== c.hook_secret) return json({ error: "unauthorized" }, 401);
  if (!id) return json({ ok: true, ping: true });

  const { data: row } = await sb.from("notifications").select("data").eq("id", id).maybeSingle();
  if (!row) return json({ error: "not found" }, 404);
  const n = row.data;
  let q = sb.from("push_subs").select("id,sub");
  if (n.uid !== "all") q = q.eq("uid", n.uid);
  const { data: subs } = await q.limit(5000);
  const live = (subs || []).filter((s: { sub: { off?: boolean } }) => !s.sub.off);
  if (!live.length) return json({ ok: true, sent: 0 });

  webpush.setVapidDetails(c.subject, c.vapid_public, c.vapid_private);
  const payload = JSON.stringify({ title: n.title, titleAr: n.titleAr, body: n.body, bodyAr: n.bodyAr, link: n.link || "./", tag: n.type });
  let sent = 0; const gone: string[] = [];
  await Promise.allSettled(live.map(async (s: { id: string; sub: webpush.PushSubscription }) => {
    try { await webpush.sendNotification(s.sub, payload, { TTL: 86400, urgency: n.type === "order" ? "high" : "normal" }); sent++; }
    catch (e) { const code = (e as { statusCode?: number }).statusCode; if (code === 404 || code === 410) gone.push(s.id); }
  }));
  if (gone.length) await sb.from("push_subs").delete().in("id", gone);
  return json({ ok: true, sent, removed: gone.length, of: live.length });
});
