// Optional email verification for members. Sends a 6-digit code by email (Resend), confirms it,
// saves the email on the profile and gives the bonus points once.
// Secrets: RESEND_API_KEY, EMAIL_FROM (e.g. "Crunchi <hello@your-domain.com>")
import { createClient } from 'jsr:@supabase/supabase-js@2';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } });
const sha = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))).map(b => b.toString(16).padStart(2, '0')).join('');

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    const { data: who } = await db.auth.getUser(token);
    if (!who?.user) return json({ error: 'Please log in again.' }, 401);
    const uid = who.user.id;
    const { data: site } = await db.from('settings').select('data').eq('id', 'site').maybeSingle();
    const s = site?.data || {};
    if (!s.emailVerifyEnabled || !Deno.env.get('RESEND_API_KEY')) return json({ error: "Email verification isn't switched on yet." }, 400);
    const { data: cust } = await db.from('customers').select('data').eq('id', uid).maybeSingle();
    if (!cust) return json({ error: 'Profile not found.' }, 404);
    const body = await req.json();

    if (body.action === 'send') {
      const email = String(body.email || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 120) return json({ error: 'Please enter a valid email address.' }, 400);
      const { data: prev } = await db.from('email_codes').select('sent_at').eq('uid', uid).maybeSingle();
      if (prev && Date.now() - new Date(prev.sent_at).getTime() < 60_000) return json({ error: 'Please wait a minute before asking for a new code.' }, 429);
      const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 900000 + 100000);
      await db.from('email_codes').upsert({ uid, email, code_hash: await sha(code + ':' + uid), sent_at: new Date().toISOString(), tries: 0 });
      const shop = s.shopName || 'Crunchi';
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: Deno.env.get('EMAIL_FROM') || `${shop} <onboarding@resend.dev>`, to: [email],
          subject: `${shop} code: ${code}`,
          text: `Your ${shop} verification code is ${code}. It expires in 15 minutes.\n\nرمز التحقق الخاص بك من ${shop} هو ${code}. صالح لمدة 15 دقيقة.`,
          html: `<div style="font-family:Arial,sans-serif;font-size:16px;color:#0E3B2C"><p>Your ${shop} verification code:</p><p style="font-size:32px;font-weight:bold;letter-spacing:6px">${code}</p><p>It expires in 15 minutes.</p><p dir="rtl">رمز التحقق الخاص بك من ${shop}: <b>${code}</b> — صالح لمدة 15 دقيقة.</p></div>`
        })
      });
      if (!r.ok) { console.error('Resend error', r.status, await r.text()); return json({ error: 'Could not send the email. Try again later.' }, 502); }
      return json({ ok: true });
    }

    if (body.action === 'confirm') {
      const { data: row } = await db.from('email_codes').select('*').eq('uid', uid).maybeSingle();
      if (!row || Date.now() - new Date(row.sent_at).getTime() > 15 * 60_000) return json({ error: 'Code expired. Ask for a new one.' }, 400);
      if (row.tries >= 5) return json({ error: 'Too many tries. Ask for a new code.' }, 429);
      if (row.code_hash !== await sha(String(body.code || '').trim() + ':' + uid)) {
        await db.from('email_codes').update({ tries: row.tries + 1 }).eq('uid', uid);
        return json({ error: 'Wrong code.' }, 400);
      }
      const d = cust.data || {};
      const bonus = d.emailBonusGiven ? 0 : Number(s.emailBonusPoints) || 0;
      const next = { ...d, email: row.email, emailVerified: true, emailBonusGiven: true, points: (Number(d.points) || 0) + bonus };
      await db.from('customers').update({ data: next, updated_at: new Date().toISOString() }).eq('id', uid);
      await db.from('email_codes').delete().eq('uid', uid);
      return json({ ok: true, bonus });
    }
    return json({ error: 'Unknown action' }, 400);
  } catch (e) {
    return json({ error: (e as Error).message || 'Something went wrong.' }, 400);
  }
});
