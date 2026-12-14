import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import { buildICS, icsToBase64, ICSAttendee } from "../_shared/ics.ts"
import { notifyWhatsappMany, waVar, waDate, type WaRecipient } from "../_shared/notifyWhatsapp.ts"

const ALLOWED_ORIGINS = [
  'https://conselho.inepadconsulting.com', 'https://app.boardplan.com.br',
  'http://localhost:3000',
]

function getCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') ?? ''
  const isVercelPreview = /^https:\/\/gestor-conselho-in[a-z0-9-]*\.vercel\.app$/.test(origin)
  const allowed = ALLOWED_ORIGINS.includes(origin) || isVercelPreview ? origin : ALLOWED_ORIGINS[0]
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Vary': 'Origin',
  }
}

const escapeHtml = (str: string): string =>
  String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')

const safeUrl = (url: string): string =>
  /^https?:\/\//i.test(url ?? '') ? url : '#'

// Calcula o horário estimado (início–término) de cada pauta a partir da hora de início + durações acumuladas
function pautaSchedule(pautas: any[], time: string): any[] {
  const parts = String(time || '09:00').split(':')
  let cur = ((parseInt(parts[0], 10) || 9) * 60) + (parseInt(parts[1], 10) || 0)
  const fmt = (mins: number) => { const t = ((mins % 1440) + 1440) % 1440; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}` }
  return (pautas || []).map((p: any) => { const dur = parseInt(String(p.dur), 10) || 0; const start = cur; const end = cur + dur; cur = end; return { ...p, _start: fmt(start), _end: fmt(end) } })
}

// Duração (min) da reunião p/ o convite: fim−início; senão a soma das pautas; senão 120.
function meetingDurationMin(start: string, end: string, pautas: any[]): number {
  const toMin = (t: string) => { const a = String(t || '').split(':'); const h = parseInt(a[0], 10); const m = parseInt(a[1], 10); return Number.isFinite(h) ? h * 60 + (Number.isFinite(m) ? m : 0) : NaN }
  const s = toMin(start), e = toMin(end)
  if (Number.isFinite(s) && Number.isFinite(e) && e > s) return e - s
  const total = (pautas || []).reduce((acc: number, p: any) => acc + (parseInt(String(p?.dur), 10) || 0), 0)
  return total > 0 ? total : 120
}

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req)

  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  // Verifica autenticação — rejeita requisições sem JWT válido
  const authHeader = req.headers.get('Authorization')
  if (!authHeader) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }

  const supabaseClient = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_ANON_KEY') ?? '',
    { global: { headers: { Authorization: authHeader } } }
  )

  const { data: { user }, error: authError } = await supabaseClient.auth.getUser()
  if (authError || !user) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }

  // Autorização: Adm/Sec/Super — considerando o PAPEL POR CLIENTE (client_roles), não só o
  // papel global. Alguém pode ser Conselheiro na casa dela e Secretário/Admin em outro cliente
  // via client_roles; o papel específico do cliente sobrepõe o global. A checagem real por
  // cliente é feita abaixo, após ler o meeting (espelha effectiveRole do frontend).
  const globalRole = (user.app_metadata as any)?.role ?? ''
  const homeClient = (user.app_metadata as any)?.client_id ?? null
  const secClients: string[] = Array.isArray((user.app_metadata as any)?.secretary_clients) ? (user.app_metadata as any).secretary_clients : []
  const clientRoles: Record<string, string> = ((user.app_metadata as any)?.client_roles && typeof (user.app_metadata as any).client_roles === 'object') ? (user.app_metadata as any).client_roles : {}
  const isSuper = globalRole === 'SuperAdmin'
  const WRITER_ROLES = ['Administrador', 'Secretário', 'SuperAdmin']
  const effRoleFor = (c: string) => (c && clientRoles[c]) || globalRole
  const hasClientAccess = (c: string) => isSuper || c === homeClient || secClients.includes(c) || !!clientRoles[c]

  try {
    const { meetingData, recipients, organizer: organizerInput, reducedEmails } = await req.json()
    const cid = meetingData?.client_id
    if (!isSuper && (!cid || !hasClientAccess(cid) || !WRITER_ROLES.includes(effRoleFor(cid)))) {
      return new Response(JSON.stringify({ error: 'Sem permissão para esta empresa.' }), { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }
    // B3: cap de destinatários (anti-spam/bomba de e-mail branded)
    if (Array.isArray(recipients) && recipients.length > 200) {
      return new Response(JSON.stringify({ error: 'Muitos destinatários (máx. 200).' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }
    const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')

    // Organizador do convite: e-mail real de quem está convocando (recebe as respostas
    // RSVP). Fallback para a conta de envio caso não seja informado.
    const organizer = organizerInput?.email
      ? { name: organizerInput.name || organizerInput.email, email: organizerInput.email }
      : { name: 'Boardplan (não responder)', email: 'nao-responda@boardplan.com.br' }

    // Versão do convite (iCal SEQUENCE): incrementamos a cada envio para que REENVIAR
    // um convite ATUALIZE o evento na agenda (mesmo UID) em vez de duplicar. Usamos
    // service_role (ignora RLS/MFA) só para ler/gravar o contador. Começa em 1 (> 0 do
    // convite original), então a atualização funciona até em reuniões antigas.
    const admin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      { auth: { autoRefreshToken: false, persistSession: false } },
    )
    const willSendIcs = !!meetingData?.date
    let icsSequence = 1
    if (willSendIcs && meetingData?.id) {
      const { data: seqRow } = await admin.from('meetings').select('ics_sequence').eq('id', meetingData.id).maybeSingle()
      icsSequence = (Number(seqRow?.ics_sequence) || 0) + 1
    }

    // Renderiza uma lista de pautas (Ordem do Dia) — usada tanto para a agenda completa
    // (participantes internos) quanto para o recorte por responsável (participantes externos)
    const renderPautas = (pautas: any[], emptyMsg: string) =>
      (pautas && pautas.length > 0)
        ? pautas.map((p: any, i: number) => `
          <div style="padding: 10px 0; border-bottom: 1px solid #f1f5f9; font-size: 14px;">
            <span style="color: #64748b; font-weight: bold;">${i + 1}.</span>
            <strong style="color: #1e293b;">${escapeHtml(p.title)}</strong>
            <br/><small style="color: #94a3b8;">Responsável: ${escapeHtml(p.resp || 'N/D')} | 🕐 ${escapeHtml(p._start || '')}–${escapeHtml(p._end || '')} (${escapeHtml(String(p.dur))}min)</small>
            ${p.ai_summary ? `<div style="margin-top: 8px; padding: 10px 12px; background: #fffbeb; border: 1px solid #fde68a; border-radius: 8px; font-size: 13px; color: #92400e; line-height: 1.5;"><strong style="font-size: 10px; text-transform: uppercase; letter-spacing: 1px; color: #b45309;">✦ Resumo do material (IA)</strong><br/>${escapeHtml(String(p.ai_summary)).replace(/\n/g, '<br/>')}</div>` : ''}
          </div>
        `).join('')
        : `<p style="color: #94a3b8; font-style: italic;">${escapeHtml(emptyMsg)}</p>`
    const scheduledPautas = pautaSchedule(meetingData.pautas, meetingData.time)
    const pautasHtml = renderPautas(scheduledPautas, 'Nenhuma pauta definida para esta sessão.')
    // Resumo executivo por IA (opcional) — só no e-mail interno (agenda completa)
    const briefHtml = meetingData.ai_brief
      ? `<div style="margin: 25px 0 0 0; padding: 16px 18px; background: #0f172a; border-radius: 10px; color: #e2e8f0; font-size: 13px; line-height: 1.6;"><div style="font-size: 10px; text-transform: uppercase; letter-spacing: 1.5px; color: #f59e0b; font-weight: bold; margin-bottom: 8px;">✦ Resumo executivo (IA)</div>${escapeHtml(String(meetingData.ai_brief)).replace(/\n/g, '<br/>')}</div>`
      : ''
    const materialsSummaryHtml = meetingData.ai_materials_summary
      ? `<div style="margin: 14px 0 0 0; padding: 14px 16px; background: #fffbeb; border: 1px solid #fde68a; border-radius: 10px; color: #92400e; font-size: 13px; line-height: 1.6;"><div style="font-size: 10px; text-transform: uppercase; letter-spacing: 1.5px; color: #b45309; font-weight: bold; margin-bottom: 8px;">✦ Resumo dos materiais (IA)</div>${escapeHtml(String(meetingData.ai_materials_summary)).replace(/\n/g, '<br/>')}</div>`
      : ''

    // Geramos o HTML dos Materiais (se houver)
    const materiaisHtml = meetingData.materiais && meetingData.materiais.length > 0
      ? `
        <div style="margin-top: 25px; padding: 20px; background: #f8fafc; border-radius: 8px;">
          <h4 style="margin: 0 0 10px 0; font-size: 12px; color: #64748b; text-transform: uppercase;">Documentação de Apoio</h4>
          ${meetingData.materiais.map((m: any) => `
            <div style="margin-bottom: 5px;">
              <a href="${safeUrl(m.url)}" style="color: #b45309; text-decoration: underline; font-size: 13px;">${escapeHtml(m.name)}</a>
            </div>
          `).join('')}
        </div>
      ` : ''

    // Gera o convite de calendário (.ics com RSVP) para os e-mails informados
    const buildIcsAttachments = (attendeeEmails: string[]): any[] | undefined => {
      if (!meetingData.date) return undefined
      const locationParts = [meetingData.type, meetingData.address, meetingData.link].filter(Boolean)
      const attendees: ICSAttendee[] = attendeeEmails.map((email: string) => ({ email }))
      const ics = buildICS(
        [{
          uid: `${meetingData.id || crypto.randomUUID()}@conselho.inepadconsulting.com`,
          title: meetingData.title || 'Reunião do Conselho',
          date: meetingData.date,
          time: meetingData.time || '09:00',
          durationMin: meetingDurationMin(meetingData.time, meetingData.end_time, meetingData.pautas),
          location: locationParts.join(' • '),
          description: 'Convocação oficial do Conselho. Confirme sua presença respondendo a este convite.',
          sequence: icsSequence,
        }],
        attendees,
        organizer,
        'REQUEST',
      )
      return [{
        filename: 'convocacao.ics',
        content: icsToBase64(ics),
        content_type: 'text/calendar; method=REQUEST; charset=UTF-8',
      }]
    }

    const buildEmailBody = (pautas: string, brief = '') => `
          <div style="font-family: sans-serif; max-width: 600px; margin: auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
            <div style="background: #0f172a; padding: 30px; text-align: center;">
              <img src="https://app.boardplan.com.br/boardplan-logo-email.png" style="height: 40px;" />
            </div>
            <div style="padding: 40px; color: #1e293b;">
              <h2 style="color: #b45309; font-style: italic; margin-bottom: 5px;">Convocação de Conselho</h2>
              <p style="font-size: 16px; font-weight: bold; margin-top: 0;">${escapeHtml(meetingData.title)}</p>

              <div style="display: flex; margin: 25px 0; gap: 20px;">
                <div style="flex: 1; background: #f8fafc; padding: 15px; border-radius: 8px;">
                  <small style="color: #64748b; text-transform: uppercase; font-size: 10px; font-weight: bold;">Data e Hora</small>
                  <p style="margin: 5px 0 0 0; font-weight: bold; font-size: 14px;">${escapeHtml(meetingData.date || 'S/D')} às ${escapeHtml(meetingData.time || 'S/H')}</p>
                </div>
                <div style="flex: 1; background: #f8fafc; padding: 15px; border-radius: 8px;">
                  <small style="color: #64748b; text-transform: uppercase; font-size: 10px; font-weight: bold;">Local/Tipo</small>
                  <p style="margin: 5px 0 0 0; font-weight: bold; font-size: 14px;">${escapeHtml(meetingData.type)}</p>
                </div>
              </div>

              ${brief}

              <h4 style="text-transform: uppercase; font-size: 12px; color: #64748b; border-bottom: 1px solid #f1f5f9; padding-bottom: 5px; margin-top: 30px;">Ordem do Dia</h4>
              ${pautas}

              ${materiaisHtml}

              <div style="text-align: center; margin-top: 35px;">
                <a href="https://app.boardplan.com.br" style="background: #b45309; color: white; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: bold; font-size: 14px; display: inline-block;">Acessar Portal de Governança</a>
              </div>
              <p style="text-align: center; font-size: 11px; color: #94a3b8; margin-top: 20px;">Sua presença é essencial para as deliberações do conselho.</p>
            </div>
          </div>
        `

    const sendEmail = (to: string[], pautas: string, attendeeEmails: string[], brief = '') => {
      const attachments = buildIcsAttachments(attendeeEmails)
      return fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${RESEND_API_KEY}` },
        body: JSON.stringify({
          from: 'Governança Boardplan <governanca@boardplan.com.br>',
          to,
          reply_to: organizer.email,
          subject: `CONVOCAÇÃO OFICIAL: ${String(meetingData.title || 'Reunião do Conselho').replace(/[\r\n\t]+/g, ' ').trim()}`,
          ...(attachments ? { attachments } : {}),
          html: buildEmailBody(pautas, brief),
        }),
      })
    }

    // Internos: agenda completa em um único e-mail. Externos: e-mail individual, só
    // com as pautas em que ele é o responsável (não recebem a pauta toda).
    const participants = Array.isArray(meetingData.participants) ? meetingData.participants : []
    const byEmail = new Map<string, any>()
    participants.forEach((p: any) => { if (p?.email) byEmail.set(String(p.email).toLowerCase(), p) })
    const norm = (s: any) => String(s || '').trim().toLowerCase()
    const isExt = (e: string) => byEmail.get(String(e).toLowerCase())?.isExternal === true
    // Convocação reduzida: além dos externos, estes e-mails (ex.: perfil Controller) recebem
    // só as pautas em que são responsáveis — nunca a ordem do dia completa.
    const reducedSet = new Set<string>((Array.isArray(reducedEmails) ? reducedEmails : []).map((e: string) => String(e).trim().toLowerCase()))
    const isReduced = (e: string) => isExt(e) || reducedSet.has(String(e).trim().toLowerCase())
    const reduced = (recipients || []).filter((e: string) => isReduced(e))
    const internal = (recipients || []).filter((e: string) => !isReduced(e))

    const sends: Promise<any>[] = []
    if (internal.length > 0) sends.push(sendEmail(internal, pautasHtml, internal, briefHtml + materialsSummaryHtml))
    for (const email of reduced) {
      const p = byEmail.get(String(email).toLowerCase())
      const mine = scheduledPautas.filter((pt: any) => norm(pt.resp) === norm(p?.name))
      sends.push(sendEmail([email], renderPautas(mine, 'Você não tem pautas específicas atribuídas nesta reunião.'), [email]))
    }

    const results = await Promise.allSettled(sends)
    const sent = results.filter((r) => r.status === 'fulfilled').length

    // WhatsApp (ADITIVO ao e-mail): mesmo deep-link da convocação, só p/ quem tem opt-in.
    // Nunca quebra o envio do e-mail (canal oficial). Mesma variável p/ todos (não é PII).
    try {
      const allRecips: string[] = Array.isArray(recipients) ? recipients : []
      if (allRecips.length > 0 && meetingData?.id) {
        let conselho = String(cid || '')
        try { const { data: cRow } = await admin.from('clients').select('name').eq('client_id', cid).maybeSingle(); if (cRow?.name) conselho = cRow.name } catch (_) { /* usa o client_id */ }
        const vars: Record<string, string> = {
          '1': waVar(conselho),
          '2': waVar(meetingData.title || 'Reunião do Conselho'),
          '3': waDate(meetingData.date),
          '4': waVar(String(meetingData.time || '').slice(0, 5) || '-'),
          '5': waVar(meetingData.id),
        }
        const waRecipients: WaRecipient[] = allRecips.map((e: string) => ({ email: String(e), variables: vars }))
        await notifyWhatsappMany(admin, { clientId: cid, meetingId: meetingData.id, template: 'convocacao_reuniao', recipients: waRecipients })
      }
    } catch (_) { /* WhatsApp é aditivo: nunca quebra a convocação */ }

    // Persiste o novo SEQUENCE para que o PRÓXIMO reenvio seja ainda maior (monotônico).
    if (willSendIcs && meetingData?.id) {
      try { await admin.from('meetings').update({ ics_sequence: icsSequence }).eq('id', meetingData.id) } catch (_) { /* não bloqueia o envio */ }
    }
    return new Response(JSON.stringify({ success: true, sent, internal: internal.length, reduced: reduced.length }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 200,
    })

  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 400,
    })
  }
})
