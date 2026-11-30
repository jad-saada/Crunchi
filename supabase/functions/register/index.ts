// Register once with phone number + password. Creates the login (no email confirmation needed),
// the customer profile with the next member ID, and makes owner numbers admins.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

function normPhone(raw: string): string {
  let d = String(raw || '').replace(/[^\d+]/g, '');
  if (d.startsWith('00')) d = '+' + d.slice(2);
  if (!d.startsWith('+')) { d = d.replace(/^0/, ''); d = d.startsWith('961') ? '+' + d : '+961' + d; }
  if (!/^\+\d{8,15}$/.test(d)) throw new Error('Please enter a valid phone number.');
  return d;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const b = await req.json();
    const phone = normPhone(b.phone);
    const password = String(b.password || '');
    const name = String(b.name || '').trim().slice(0, 60);
    const birthday = /^\d{2}-\d{2}$/.test(String(b.birthday || '')) ? String(b.birthday) : '';
    const referredBy = String(b.referredBy || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12);
    if (!name) return json({ error: 'Please enter your name.' }, 400);
    if (password.length < 6) return json({ error: 'Password must be at least 6 characters.' }, 400);
    if (b.termsAccepted !== true) return json({ error: 'Please accept the terms to register.' }, 400);

    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    const email = phone.replace('+', '') + '@crunchi.app';
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { phone, name } });
    if (error) {
      const msg = /already|registered|exists/i.test(error.message) ? 'This phone number is already registered. Log in instead.' : error.message;
      return json({ error: msg }, 400);
    }
    const { data: res, error: e2 } = await admin.rpc('create_customer', { p_uid: data.user.id, p_phone: phone, p_name: name, p_birthday: birthday, p_ref: referredBy });
    if (e2) { await admin.auth.admin.deleteUser(data.user.id); return json({ error: 'Could not create your profile. Please try again.' }, 500); }
    return json({ ok: true, phone, memberId: res.memberId });
  } catch (e) {
    return json({ error: (e as Error).message || 'Something went wrong.' }, 400);
  }
});
