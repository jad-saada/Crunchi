// Admins only: set a new password for a customer who forgot theirs.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    const { data: who, error: e1 } = await admin.auth.getUser(token);
    if (e1 || !who?.user) return json({ error: 'Please log in again.' }, 401);
    const { data: isAdmin } = await admin.from('admins').select('id').eq('id', who.user.id).maybeSingle();
    if (!isAdmin) return json({ error: 'Admins only.' }, 403);
    const { uid, password } = await req.json();
    if (!uid || String(password || '').length < 6) return json({ error: 'Password must be at least 6 characters.' }, 400);
    const { error } = await admin.auth.admin.updateUserById(String(uid), { password: String(password) });
    if (error) return json({ error: error.message }, 400);
    return json({ ok: true });
  } catch (e) {
    return json({ error: (e as Error).message || 'Something went wrong.' }, 400);
  }
});
