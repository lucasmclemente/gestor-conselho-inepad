// Envio de WhatsApp ADITIVO ao e-mail (Forma 1: o WhatsApp entrega o MESMO link
// seguro do e-mail). Centraliza o gate + o log para cada fluxo não repetir regra.
//
// Gate (por destinatário) — ver SPEC-whatsapp-fiacao.md §1:
//   1) clients.whatsapp_enabled = true  (add-on do tenant)
//   2) members.phone preenchido E members.wa_opt_in = true (consentimento LGPD)
//   3) template aprovado na Twilio (se não estiver, a Twilio recusa → log 'failed')
//
// NUNCA lança: qualquer erro vira contagem/log. O e-mail (canal oficial) não pode
// quebrar por causa do WhatsApp. Usa o client service_role recebido do chamador.

import { sendTemplate } from './whatsapp.ts';
import { WHATSAPP_TEMPLATES, type WhatsappTemplateName } from './whatsappTemplates.ts';

const MAX_RECIPIENTS = 200; // mesmo teto anti-spam dos e-mails (hardening B3)

export interface WaRecipient {
  email: string;
  variables: Record<string, string>; // {"1": "...", "2": "..."} na ordem do template
}

export interface WaResult {
  enabled: boolean;
  sent: number;
  failed: number;
  skipped: number; // sem telefone / sem opt-in / não encontrado
}

// A Meta recusa variável vazia, com quebra de linha/tab ou com 4+ espaços seguidos.
export function waVar(v: unknown, max = 200): string {
  const s = String(v ?? '').replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, max);
  return s || '-';
}

// 'YYYY-MM-DD' → 'DD/MM/YYYY' (sem fuso: a data da reunião é "de calendário").
export function waDate(d: unknown): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d ?? ''));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : waVar(d);
}

export async function notifyWhatsappMany(
  admin: any,
  opts: { clientId: string; meetingId?: string | null; template: WhatsappTemplateName; recipients: WaRecipient[] },
): Promise<WaResult> {
  const out: WaResult = { enabled: false, sent: 0, failed: 0, skipped: 0 };
  try {
    if (!opts.clientId || !opts.recipients?.length) return out;

    const { data: client } = await admin.from('clients').select('whatsapp_enabled').eq('client_id', opts.clientId).maybeSingle();
    if (!client?.whatsapp_enabled) return out;
    out.enabled = true;

    const contentSid = WHATSAPP_TEMPLATES[opts.template];
    const recips = opts.recipients.slice(0, MAX_RECIPIENTS);

    // Busca os membros pelo e-mail (comparação sem diferenciar maiúsculas).
    const wanted = new Set(recips.map((r) => String(r.email || '').trim().toLowerCase()).filter(Boolean));
    const byEmail = new Map<string, { phone: string | null; wa_opt_in: boolean }>();
    if (wanted.size > 0) {
      const raw = Array.from(new Set(recips.map((r) => String(r.email || '').trim()).filter(Boolean)));
      const { data: members } = await admin
        .from('members')
        .select('email, phone, wa_opt_in')
        .in('email', Array.from(new Set([...raw, ...wanted])));
      for (const m of members || []) {
        const k = String(m.email || '').trim().toLowerCase();
        if (k && !byEmail.has(k)) byEmail.set(k, { phone: m.phone ?? null, wa_opt_in: !!m.wa_opt_in });
      }
    }

    for (const r of recips) {
      const key = String(r.email || '').trim().toLowerCase();
      const m = byEmail.get(key);
      if (!m || !m.wa_opt_in || !m.phone) { out.skipped++; continue; }

      const res = await sendTemplate({ to: m.phone, contentSid, variables: r.variables });
      if (res.ok) out.sent++; else out.failed++;

      try {
        await admin.from('whatsapp_logs').insert({
          client_id: opts.clientId,
          member_email: key,
          phone: m.phone,
          template: opts.template,
          meeting_id: opts.meetingId ?? null,
          wam_id: res.wam_id ?? null,
          status: res.ok ? 'sent' : 'failed',
          error: res.ok ? null : (res.error ?? 'erro desconhecido').slice(0, 500),
        });
      } catch (_) { /* log não bloqueia */ }
    }
  } catch (_) {
    // silencioso por design: WhatsApp é aditivo
  }
  return out;
}
