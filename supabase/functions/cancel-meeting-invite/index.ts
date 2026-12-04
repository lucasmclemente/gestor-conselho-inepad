import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import { buildICS, icsToBase64, ICSAttendee } from "../_shared/ics.ts"

// Cancelamento de convite de agenda: quando uma reunião é EXCLUÍDA, envia um .ics
// METHOD:CANCEL (mesmo UID + SEQUENCE maior) para que o evento seja REMOVIDO da
// agenda de cada participante, em vez de ficar órfão.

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

const esc = (s: string) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function meetingLocation(m: any): string {
  const parts: string[] = []
  if (m.type) parts.push(String(m.type))
  if (m.address) parts.push(String(m.address))
  if (m.link) parts.push(String(m.link))
  return parts.join(' • ')
}
function formatBR(date: string, time?: string): string {
  if (!date) return 'Data a definir'
  const [y, m, d] = String(date).split('-')
  return `${d}/${m}/${y}${time ? ` às ${time}` : ''}`
}

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req)
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  const json = (b: object, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return json({ error: 'Unauthorized' }, 401)

  const supabaseClient = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_ANON_KEY') ?? '',
    { global: { headers: { Authorization: authHeader } } },
  )
  const { data: { user }, error: authError } = await supabaseClient.auth.getUser()
  if (authError || !user) return json({ error: 'Unauthorized' }, 401)

  // Autorização por PAPEL POR CLIENTE (client_roles), não só o papel global.
  const globalRole = (user.app_metadata as any)?.role ?? ''
  const homeClient = (user.app_metadata as any)?.client_id ?? null
  const secClients: string[] = Array.isArray((user.app_metadata as any)?.secretary_clients) ? (user.app_metadata as any).secretary_clients : []
  const clientRoles: Record<string, string> = ((user.app_metadata as any)?.client_roles && typeof (user.app_metadata as any).client_roles === 'object') ? (user.app_metadata as any).client_roles : {}
  const isSuper = globalRole === 'SuperAdmin'
  const WRITER_ROLES = ['Administrador', 'Secretário', 'SuperAdmin']
  const effRoleFor = (c: string) => (c && clientRoles[c]) || globalRole
  const hasClientAccess = (c: string) => isSuper || c === homeClient || secClients.includes(c) || !!clientRoles[c]

  try {
    const { meetingData, recipients, organizer: organizerInput } = await req.json()
    const cid = meetingData?.client_id
    if (!isSuper && (!cid || !hasClientAccess(cid) || !WRITER_ROLES.includes(effRoleFor(cid)))) {
      return json({ error: 'Sem permissão para esta empresa.' }, 403)
    }
    if (!meetingData?.id) return json({ error: 'Reunião sem identificador.' }, 400)
    if (!Array.isArray(recipients) || recipients.length === 0) return json({ error: 'Nenhum destinatário.' }, 400)
    if (recipients.length > 200) return json({ error: 'Muitos destinatários (máx. 200).' }, 400)

    const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')
    const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { auth: { autoRefreshToken: false, persistSession: false } })

    // SEQUENCE do cancelamento: maior que o do último convite enviado (monotônico).
    let icsSequence = 1
    try {
      const { data: seqRow } = await admin.from('meetings').select('ics_sequence').eq('id', meetingData.id).maybeSingle()
      icsSequence = (Number(seqRow?.ics_sequence) || 0) + 1
    } catch (_) { /* usa 1 se a leitura falhar */ }

    const organizer = organizerInput?.email
      ? { name: organizerInput.name || organizerInput.email, email: organizerInput.email }
      : { name: 'Boardplan (não responder)', email: 'nao-responda@boardplan.com.br' }

    const attendees: ICSAttendee[] = recipients.map((email: string) => ({ email }))
    const title = meetingData.title || 'Reunião do Conselho'
    const ics = buildICS(
      [{
        uid: `${meetingData.id}@conselho.inepadconsulting.com`,
        title,
        date: meetingData.date,
        time: meetingData.time || '09:00',
        durationMin: 120,
        location: meetingLocation(meetingData),
        description: 'Esta reunião foi cancelada.',
        sequence: icsSequence,
      }],
      attendees,
      organizer,
      'CANCEL',
    )
    const icsBase64 = icsToBase64(ics)

    if (RESEND_API_KEY) {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${RESEND_API_KEY}` },
        body: JSON.stringify({
          from: 'Governança Boardplan <governanca@boardplan.com.br>',
          to: [organizer.email],
          bcc: recipients,
          reply_to: organizer.email,
          subject: `Cancelada — ${title} (${formatBR(meetingData.date, meetingData.time)})`,
          attachments: [{ filename: `cancelamento-${meetingData.date || 'reuniao'}.ics`, content: icsBase64, content_type: 'text/calendar; method=CANCEL; charset=UTF-8' }],
          html: `<div style="font-family:sans-serif;max-width:600px;margin:auto;color:#1e293b">
            <div style="background:#0f172a;padding:24px;text-align:center"><img src="https://app.boardplan.com.br/boardplan-logo-email.png" style="height:34px"/></div>
            <div style="padding:32px">
              <h2 style="color:#b45309;font-style:italic;margin-top:0">Reunião cancelada</h2>
              <p style="font-size:15px;color:#475569">A reunião abaixo foi <b>cancelada</b> e será removida da sua agenda automaticamente.</p>
              <div style="margin-top:16px;padding:16px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px">
                <strong>${esc(title)}</strong><br/>
                <span style="color:#475569;font-size:14px">📅 ${esc(formatBR(meetingData.date, meetingData.time))}</span>
              </div>
            </div>
          </div>`,
        }),
      })
      if (!res.ok) {
        const body = await res.text()
        return json({ error: `HTTP ${res.status}: ${body.slice(0, 200)}` }, 502)
      }
    }

    // Persiste o novo SEQUENCE (caso a linha ainda exista); não bloqueia se falhar.
    try { await admin.from('meetings').update({ ics_sequence: icsSequence }).eq('id', meetingData.id) } catch (_) { /* ok */ }

    return json({ ok: true })
  } catch (e: any) {
    return json({ error: String(e?.message || e) }, 400)
  }
})
