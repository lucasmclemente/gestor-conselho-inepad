import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { timingSafeEqual } from "../_shared/ctCompare.ts";
import { sendTemplate, toE164BR } from "../_shared/whatsapp.ts";
import { WHATSAPP_TEMPLATES } from "../_shared/whatsappTemplates.ts";
import { waVar } from "../_shared/notifyWhatsapp.ts";

// WhatsApp — DIGEST PROATIVO SEMANAL. pg_cron chama esta função (header x-cron-secret)
// toda segunda de manhã. Para cada cliente com whatsapp_enabled E whatsapp_digest_enabled,
// conta as ações do CONSELHO (comite_id nulo) em aberto por conselheiro e envia 1 TEMPLATE
// ("digest_pendencias") a quem tem telefone + opt-in. O template é um CONVITE a responder:
// ao responder, o conselheiro abre a janela de 24h e o assistente inbound lista/atualiza.
// Ações de comitê têm seu próprio cron (cron-cobrar-comites) — não duplicamos aqui.
//
// ContentSid do template: lê WHATSAPP_DIGEST_CONTENTSID (secret) primeiro, senão o mapa
// WHATSAPP_TEMPLATES.digest_pendencias. Assim dá p/ ativar após a aprovação da Meta sem
// redeploy. Variáveis do corpo: {{1}} nome, {{2}} nº de pendências, {{3}} conselho.
// NUNCA lança: WhatsApp é aditivo.

const MAX_PER_CLIENT = 200; // teto anti-spam (igual aos e-mails)

function digestContentSid(): string {
  return Deno.env.get('WHATSAPP_DIGEST_CONTENTSID') || (WHATSAPP_TEMPLATES as any).digest_pendencias || '';
}

serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
  const cronSecret = Deno.env.get('CRON_SECRET');
  if (!cronSecret || !(await timingSafeEqual(req.headers.get('x-cron-secret') ?? '', cronSecret))) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
  }
  const json = (b: object, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });
  const contentSid = digestContentSid();

  let reqBody: any = {};
  try { reqBody = await req.json(); } catch { /* corpo vazio no cron normal */ }

  // Modo teste: 1 digest de exemplo para test_to (sem broadcast)
  if (reqBody?.test_to) {
    if (!contentSid) return json({ test: true, error: 'WHATSAPP_DIGEST_CONTENTSID não configurado (template ainda não aprovado?)' }, 200);
    const res = await sendTemplate({ to: String(reqBody.test_to), contentSid, variables: { '1': waVar(reqBody.test_name || 'Conselheiro'), '2': waVar(reqBody.test_count || '3'), '3': waVar(reqBody.test_conselho || 'INEPAD') } });
    return json({ test: true, to: reqBody.test_to, ok: res.ok, error: res.error ?? null });
  }

  try {
    if (!contentSid) return json({ success: true, clients: 0, sent: 0, note: 'Template de digest não configurado (WHATSAPP_DIGEST_CONTENTSID).' });
    const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');

    // Clientes com o add-on E o digest ligado
    const { data: clients } = await admin.from('clients').select('client_id, name').eq('whatsapp_enabled', true).eq('whatsapp_digest_enabled', true);
    const clientIds = (clients || []).map((c: any) => c.client_id);
    if (clientIds.length === 0) return json({ success: true, clients: 0, sent: 0, note: 'Nenhum cliente com digest ligado.' });
    const clientName = new Map<string, string>((clients || []).map((c: any) => [c.client_id, c.name || c.client_id]));

    // Membros desses clientes (nome→e-mail + telefone/opt-in)
    const { data: members } = await admin.from('members').select('name, email, client_id, phone, wa_opt_in').in('client_id', clientIds);
    const exact: Record<string, Record<string, string>> = {};
    const firstIdx: Record<string, Record<string, { name: string; email: string }[]>> = {};
    const memByEmail = new Map<string, { name: string; phone: string | null; wa_opt_in: boolean }>();
    for (const m of members || []) {
      if (!m.name || !m.email) continue;
      (exact[m.client_id] ||= {})[m.name] = m.email;
      const fn = m.name.trim().split(/\s+/)[0].toLowerCase();
      ((firstIdx[m.client_id] ||= {})[fn] ||= []).push({ name: m.name, email: m.email });
      const k = String(m.email).trim().toLowerCase();
      if (!memByEmail.has(k)) memByEmail.set(k, { name: m.name, phone: m.phone ?? null, wa_opt_in: !!m.wa_opt_in });
    }
    const resolveEmail = (resp: string, cid: string): string | null => {
      const em = exact[cid] || {};
      if (em[resp]) return em[resp];
      const fw = resp.trim().split(/\s+/)[0].toLowerCase();
      const cands = (firstIdx[cid] || {})[fw] || [];
      if (cands.length === 1) return cands[0].email;
      const hit = Object.entries(em).find(([mn]) => mn.toLowerCase().includes(resp.toLowerCase()) || resp.toLowerCase().includes(mn.toLowerCase().split(' ')[0]));
      return hit ? hit[1] : null;
    };

    // Reuniões do CONSELHO (comite_id nulo) desses clientes
    const { data: meetings } = await admin.from('meetings').select('id, title, acoes, client_id, comite_id').in('client_id', clientIds);

    // Conta pendências por (client_id + e-mail do responsável)
    // chave: `${client_id}\u0000${emailLower}` → { count, email, name }
    const agg = new Map<string, { client_id: string; email: string; count: number }>();
    for (const mt of meetings || []) {
      if (mt.comite_id) continue; // ações de comitê: cron próprio
      const acoes: any[] = Array.isArray(mt.acoes) ? mt.acoes : [];
      for (const a of acoes) {
        if (/conclu/i.test(String(a?.status ?? ''))) continue;
        const resps: string[] = (a?.resps?.length > 0) ? a.resps : (a?.resp ? [a.resp] : []);
        const seen = new Set<string>();
        for (const rn of resps) {
          const email = resolveEmail(String(rn || ''), mt.client_id);
          if (!email) continue;
          const ek = String(email).trim().toLowerCase();
          if (seen.has(ek)) continue; // não conta a mesma ação 2x p/ o mesmo membro
          seen.add(ek);
          const key = `${mt.client_id}\u0000${ek}`;
          const cur = agg.get(key) || { client_id: mt.client_id, email: ek, count: 0 };
          cur.count++;
          agg.set(key, cur);
        }
      }
    }

    // Envia 1 digest por (cliente, conselheiro com opt-in e ≥1 pendência)
    let sent = 0, failed = 0, skipped = 0;
    const perClient = new Map<string, number>();
    for (const { client_id, email, count } of agg.values()) {
      if (count < 1) continue;
      const m = memByEmail.get(email);
      if (!m || !m.wa_opt_in || !m.phone) { skipped++; continue; }
      const n = (perClient.get(client_id) || 0); if (n >= MAX_PER_CLIENT) { skipped++; continue; }
      const firstName = String(m.name || '').trim().split(/\s+/)[0] || m.name || 'Conselheiro';
      const res = await sendTemplate({ to: m.phone, contentSid, variables: { '1': waVar(firstName), '2': waVar(String(count)), '3': waVar(clientName.get(client_id) || client_id) } });
      if (res.ok) { sent++; perClient.set(client_id, n + 1); } else failed++;
      try {
        await admin.from('whatsapp_logs').insert({ client_id, member_email: email, phone: m.phone, template: 'digest_pendencias', meeting_id: null, wam_id: res.wam_id ?? null, status: res.ok ? 'sent' : 'failed', error: res.ok ? null : (res.error ?? 'erro').slice(0, 500) });
      } catch (_) { /* log não bloqueia */ }
    }

    return json({ success: true, clients: clientIds.length, sent, failed, skipped });
  } catch (e) {
    return json({ success: false, error: (e as Error).message }, 200);
  }
});
