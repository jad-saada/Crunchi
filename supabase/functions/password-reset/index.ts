// Self-service password reset: a 6-digit code goes to the member's VERIFIED email.
// action "send"    {phone}                  -> emails a code, returns the masked email
// action "confirm" {phone, code, password}  -> sets the new password
// Secrets: RESEND_API_KEY, EMAIL_FROM
import { createClient } from 'jsr:@supabase/supabase-js@2';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } });
const sha = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))).map(b => b.toString(16).padStart(2, '0')).join('');
function normPhone(raw: string): string {
  let d = String(raw || '').replace(/[^\d+]/g, '');
  if (d.startsWith('00')) d = '+' + d.slice(2);
  if (!d.startsWith('+')) { d = d.replace(/^0/, ''); d = d.startsWith('961') ? '+' + d : '+961' + d; }
  if (!/^\+\d{8,15}$/.test(d)) throw new Error('Please enter a valid phone number.');
  return d;
}
const mask = (e: string) => { const [u, d] = e.split('@'); return (u.length <= 2 ? u[0] + '*' : u[0] + '*'.repeat(Math.min(u.length - 2, 6)) + u[u.length - 1]) + '@' + d; };
const NO_EMAIL = 'No verified email on this account. Please message us on WhatsApp to reset your password.';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    if (!Deno.env.get('RESEND_API_KEY')) return json({ error: "Email reset isn't available yet. Please message us on WhatsApp to reset your password." }, 400);
    const body = await req.json();
    const phone = normPhone(body.phone);
    const { data: cust } = await db.from('customers').select('id, data').eq('data->>phone', phone).maybeSingle();
    if (!cust || !cust.data?.emailVerified || !cust.data?.email) return json({ error: NO_EMAIL }, 400);
    const uid = cust.id as string; const email = String(cust.data.email);

    if (body.action === 'send') {
      const { data: prev } = await db.from('reset_codes').select('sent_at').eq('uid', uid).maybeSingle();
      if (prev && Date.now() - new Date(prev.sent_at).getTime() < 60_000) return json({ error: 'Please wait a minute before asking for a new code.' }, 429);
      const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 900000 + 100000);
      await db.from('reset_codes').upsert({ uid, code_hash: await sha(code + ':' + uid), sent_at: new Date().toISOString(), tries: 0 });
      const { data: site } = await db.from('settings').select('data').eq('id', 'site').maybeSingle();
      const shop = site?.data?.shopName || 'Crunchi';
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: Deno.env.get('EMAIL_FROM') || `${shop} <onboarding@resend.dev>`, to: [email],
          subject: `${shop} password reset code: ${code}`,
          text: `Your ${shop} password reset code is ${code}. It expires in 15 minutes. If you didn't ask for this, ignore this email.\n\nرمز إعادة تعيين كلمة المرور في ${shop} هو ${code}. صالح لمدة 15 دقيقة. إذا لم تطلب ذلك، تجاهل هذه الرسالة.`,
          html: `<div style="font-family:Arial,sans-serif;font-size:16px;color:#0E3B2C"><p>Your ${shop} password reset code:</p><p style="font-size:32px;font-weight:bold;letter-spacing:6px">${code}</p><p>It expires in 15 minutes. If you didn't ask for this, ignore this email.</p><p dir="rtl">رمز إعادة تعيين كلمة المرور في ${shop}: <b>${code}</b> — صالح لمدة 15 دقيقة. إذا لم تطلب ذلك، تجاهل هذه الرسالة.</p></div>`
        })
      });
      if (!r.ok) { console.error('Resend error', r.status, await r.text()); return json({ error: 'Could not send the email. Try again later.' }, 502); }
      return json({ ok: true, email: mask(email) });
    }

    if (body.action === 'confirm') {
      const password = String(body.password || '');
      if (password.length < 6) return json({ error: 'Password must be at least 6 characters.' }, 400);
      const { data: row } = await db.from('reset_codes').select('*').eq('uid', uid).maybeSingle();
      if (!row || Date.now() - new Date(row.sent_at).getTime() > 15 * 60_000) return json({ error: 'Code expired. Ask for a new one.' }, 400);
      if (row.tries >= 5) return json({ error: 'Too many tries. Ask for a new code.' }, 429);
      if (row.code_hash !== await sha(String(body.code || '').trim() + ':' + uid)) {
        await db.from('reset_codes').update({ tries: row.tries + 1 }).eq('uid', uid);
        return json({ error: 'Wrong code.' }, 400);
      }
      const { error } = await db.auth.admin.updateUserById(uid, { password });
      if (error) return json({ error: error.message }, 400);
      await db.from('reset_codes').delete().eq('uid', uid);
      return json({ ok: true });
    }
    return json({ error: 'Unknown action' }, 400);
  } catch (e) {
    return json({ error: (e as Error).message || 'Something went wrong.' }, 400);
  }
});
