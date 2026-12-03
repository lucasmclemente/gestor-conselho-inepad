import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// Canal self-service do titular (LGPD Art. 18). Página PÚBLICA, sem login.
// Grava o pedido em public.titular_requests (rastreabilidade) e avisa o Encarregado por e-mail.

const ALLOWED_ORIGINS = ['https://conselho.inepadconsulting.com', 'https://app.boardplan.com.br', 'http://localhost:3000'];
function cors(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') ?? '';
  const preview = /^https:\/\/gestor-conselho-in[a-z0-9-]*\.vercel\.app$/.test(origin);
  const allowed = ALLOWED_ORIGINS.includes(origin) || preview ? origin : ALLOWED_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

const esc = (s: string) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');

const TYPES: Record<string, string> = {
  confirmacao_acesso: 'Confirmação / Acesso',
  correcao: 'Correção',
  eliminacao: 'Eliminação',
  portabilidade: 'Portabilidade',
  revogacao: 'Revogação de consentimento',
  outro: 'Outro',
};

serve(async (req) => {
  const c = cors(req);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: c });
  const json = (b: object, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...c, 'Content-Type': 'application/json' } });

  try {
    const body = await req.json().catch(() => ({}));
    const name = String(body.name || '').trim().slice(0, 200);
    const email = String(body.email || '').trim().slice(0, 200);
    const requestType = String(body.requestType || '').trim().slice(0, 40);
    const message = String(body.message || '').trim().slice(0, 4000);
    const clientHint = String(body.clientHint || '').trim().slice(0, 200);

    if (!name || !email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !TYPES[requestType]) {
      return json({ error: 'Preencha nome, e-mail válido e o tipo de pedido.' }, 400);
    }

    const admin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      { auth: { autoRefreshToken: false, persistSession: false } },
    );
    const { error: insErr } = await admin.from('titular_requests').insert({
      name, email, request_type: requestType, message: message || null, client_hint: clientHint || null,
    });
    if (insErr) return json({ error: insErr.message }, 500);

    // E-mail ao Encarregado (best-effort — o registro já foi gravado)
    const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
    const DPO = Deno.env.get('DPO_EMAIL') || 'lucas@inepad.com.br';
    if (RESEND_API_KEY) {
      try {
        await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${RESEND_API_KEY}` },
          body: JSON.stringify({
            from: 'Boardplan — Encarregado <governanca@boardplan.com.br>',
            to: [DPO],
            reply_to: email,
            subject: `Pedido de titular (LGPD) — ${TYPES[requestType]}`,
            html: `<div style="font-family:sans-serif;max-width:600px;margin:auto;color:#1e293b">
              <h2 style="color:#b45309;font-style:italic">Novo pedido de titular de dados (Art. 18 LGPD)</h2>
              <p><b>Tipo:</b> ${esc(TYPES[requestType])}</p>
              <p><b>Nome:</b> ${esc(name)}</p>
              <p><b>E-mail:</b> ${esc(email)}</p>
              ${clientHint ? `<p><b>Empresa/Conselho:</b> ${esc(clientHint)}</p>` : ''}
              <p><b>Mensagem:</b><br/>${esc(message || '(sem mensagem)')}</p>
              <hr style="border:none;border-top:1px solid #e2e8f0"/>
              <small style="color:#64748b">Registrado em titular_requests. Atenda conforme o procedimento do Canal do Titular (prazo do Art. 19 da LGPD).</small>
            </div>`,
          }),
        });
      } catch (_) { /* ignora falha de e-mail; o pedido está registrado */ }
    }

    return json({ ok: true });
  } catch (e: any) {
    return json({ error: String(e?.message || e) }, 500);
  }
});
