import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import { buildICS, icsToBase64, ICSEvent, ICSAttendee } from "../_shared/ics.ts"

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

// Monta o texto de localização a partir do tipo/local/link da reunião
function meetingLocation(m: any): string {
  const parts: string[] = []
  if (m.type) parts.push(String(m.type))
  if (m.address) parts.push(String(m.address))
  if (m.link) parts.push(String(m.link))
  return parts.join(' • ')
}

function formatBR(date: string, time?: string): string {
  if (!date) return 'Data a definir'
  const [y, m, d] = date.split('-')
  return `${d}/${m}/${y}${time ? ` às ${time}` : ''}`
}

// Duração (min) da reunião p/ o convite: fim−início; senão a soma das pautas; senão 120.
function meetingDurationMin(start: string, end: string, pautas: any[]): number {
  const toMin = (t: string) => { const a = String(t || '').split(':'); const h = parseInt(a[0], 10); const m = parseInt(a[1], 10); return Number.isFinite(h) ? h * 60 + (Number.isFinite(m) ? m : 0) : NaN }
  const s = toMin(start), e = toMin(end)
  if (Number.isFinite(s) && Number.isFinite(e) && e > s) return e - s
  const total = (pautas || []).reduce((acc: number, p: any) => acc + (parseInt(String(p?.dur), 10) || 0), 0)
  return total > 0 ? total : 120
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

// A Resend limita ~2 req/s. Como enviamos UM convite por reunião (uma programação
// anual = uma dezena de e-mails em sequência), sem espaçar/retentar a maioria toma
// 429 e NENHUM convite chega (bug relatado na programação da Acquamix). Espaça +
// repete em 429/5xx com backoff.
async function postResend(apiKey: string, body: unknown, maxAttempts = 4): Promise<Response> {
  let attempt = 0
  while (true) {
    attempt++
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
      body: JSON.stringify(body),
    })
    if ((res.status !== 429 && res.status < 500) || attempt >= maxAttempts) return res
    const retryAfter = Number(res.headers.get('retry-after')) || 0
    await sleep(retryAfter > 0 ? retryAfter * 1000 : attempt * 800)
  }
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

  // Autorização: Adm/Sec/Super — considerando o PAPEL POR CLIENTE (client_roles), não só
  // o papel global. Alguém pode ser Conselheiro na casa dela e Secretário/Admin em outro
  // cliente (ex.: Acquamix) via client_roles; o papel específico do cliente sobrepõe o global.
  // (Espelha effectiveRole do frontend; a checagem real por cliente é feita após ler o body.)
  const globalRole = (user.app_metadata as any)?.role ?? ''
  const homeClient = (user.app_metadata as any)?.client_id ?? null
  const secClients: string[] = Array.isArray((user.app_metadata as any)?.secretary_clients) ? (user.app_metadata as any).secretary_clients : []
  const clientRoles: Record<string, string> = ((user.app_metadata as any)?.client_roles && typeof (user.app_metadata as any).client_roles === 'object') ? (user.app_metadata as any).client_roles : {}
  const isSuper = globalRole === 'SuperAdmin'
  const WRITER_ROLES = ['Administrador', 'Secretário', 'SuperAdmin']
  const effRoleFor = (cid: string) => (cid && clientRoles[cid]) || globalRole
  const hasClientAccess = (cid: string) => isSuper || cid === homeClient || secClients.includes(cid) || !!clientRoles[cid]

  try {
    const { meetings, recipients, clientName, organizer: organizerInput } = await req.json()
    const cids = [...new Set((Array.isArray(meetings) ? meetings : []).map((m: any) => m?.client_id))]
    if (!isSuper && (cids.length === 0 || cids.some((c: any) => !c || !hasClientAccess(c) || !WRITER_ROLES.includes(effRoleFor(c))))) {
      return new Response(JSON.stringify({ error: 'Sem permissão para esta empresa.' }), { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }
    const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')

    if (!Array.isArray(meetings) || meetings.length === 0) {
      return new Response(JSON.stringify({ error: 'Nenhuma reunião informada.' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }
    if (!Array.isArray(recipients) || recipients.length === 0) {
      return new Response(JSON.stringify({ error: 'Nenhum destinatário informado.' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }
    if (recipients.length > 200) { // B3: cap anti-spam
      return new Response(JSON.stringify({ error: 'Muitos destinatários (máx. 200).' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Organizador do convite: e-mail real de quem está programando as reuniões (recebe
    // as respostas RSVP). Fallback para a conta de envio caso não seja informado.
    const organizer = organizerInput?.email
      ? { name: organizerInput.name || organizerInput.email, email: organizerInput.email }
      : { name: 'Boardplan (não responder)', email: 'nao-responda@boardplan.com.br' }

    // Destinatários como participantes (RSVP) do calendário
    const attendees: ICSAttendee[] = recipients.map((email: string) => ({ email }))

    const orgLabel = clientName ? ` — ${escapeHtml(String(clientName))}` : ''

    // Reuniões com data, ordenadas
    const scheduled = meetings
      .filter((m: any) => m.date)
      .sort((a: any, b: any) => (a.date || '').localeCompare(b.date || ''))

    if (scheduled.length === 0) {
      return new Response(JSON.stringify({ error: 'Nenhuma reunião com data informada.' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // UM convite por reunião: cada e-mail leva um .ics de EVENTO ÚNICO (METHOD:REQUEST).
    // Assim Outlook/Google/Apple RESERVAM a data sozinhos na agenda (provisório), com
    // botão aceitar/recusar — sem a pessoa abrir anexo. Um único .ics com vários eventos
    // em REQUEST só entra pelo 1º evento (era o bug), por isso enviamos um por reunião.
    const results: { date: string; ok: boolean; error?: string }[] = []

    for (const m of scheduled) {
      const title = m.title || 'Reunião do Conselho'
      const loc = meetingLocation(m) || 'Local a definir'
      const ev: ICSEvent = {
        uid: `${m.id || crypto.randomUUID()}@conselho.inepadconsulting.com`,
        title,
        date: m.date,
        time: m.time || '09:00',
        durationMin: meetingDurationMin(m.time, m.end_time, m.pautas),
        location: meetingLocation(m),
        description: 'Reunião programada do Conselho. Este convite reserva a data na sua agenda; a convocação com a pauta completa será enviada antes da reunião.',
      }
      const icsBase64 = icsToBase64(buildICS([ev], attendees, organizer, 'REQUEST'))

      try {
        // Espaça os envios p/ respeitar o limite da Resend (~2 req/s)
        if (results.length > 0) await sleep(600)
        const res = await postResend(RESEND_API_KEY ?? '', {
            from: 'Governança Boardplan <governanca@boardplan.com.br>',
            to: [organizer.email], // destinatários em BCC (B4: não expor a lista no To:)
            bcc: recipients,
            reply_to: organizer.email,
            subject: `Convite — ${title} (${formatBR(m.date, m.time)})`,
            attachments: [
              {
                filename: `reuniao-${m.date}.ics`,
                content: icsBase64,
                content_type: 'text/calendar; method=REQUEST; charset=UTF-8',
              },
            ],
            html: `
              <div style="font-family: sans-serif; max-width: 600px; margin: auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
                <div style="background: #0f172a; padding: 30px; text-align: center;">
                  <img src="https://app.boardplan.com.br/boardplan-logo-email.png" style="height: 40px;" />
                </div>
                <div style="padding: 40px; color: #1e293b;">
                  <h2 style="color: #b45309; font-style: italic; margin-bottom: 5px;">Reunião Programada do Conselho${orgLabel}</h2>
                  <p style="font-size: 15px; margin-top: 0; color: #475569;">Prezado(a) conselheiro(a), este convite já reserva a data abaixo na sua agenda automaticamente. A convocação com a pauta completa será enviada antes da reunião.</p>

                  <div style="margin-top: 20px; padding: 18px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px;">
                    <strong style="color: #1e293b; font-size: 16px;">${escapeHtml(title)}</strong>
                    <br/><span style="color: #475569; font-size: 14px;">📅 ${escapeHtml(formatBR(m.date, m.time))}</span>
                    <br/><span style="color: #475569; font-size: 14px;">📍 ${escapeHtml(loc)}</span>
                  </div>

                  <div style="margin-top: 25px; padding: 16px; background: #fffbeb; border: 1px solid #fde68a; border-radius: 8px;">
                    <small style="color: #b45309; font-size: 13px;">Use os botões <b>Aceitar / Recusar</b> do seu e-mail para confirmar a reserva na agenda.</small>
                  </div>

                  <div style="text-align: center; margin-top: 35px;">
                    <a href="https://app.boardplan.com.br" style="background: #b45309; color: white; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: bold; font-size: 14px; display: inline-block;">Acessar Portal de Governança</a>
                  </div>
                </div>
              </div>
            `,
        })
        if (res.ok) {
          results.push({ date: m.date, ok: true })
        } else {
          const body = await res.text()
          results.push({ date: m.date, ok: false, error: `HTTP ${res.status}: ${body.slice(0, 200)}` })
        }
      } catch (e) {
        results.push({ date: m.date, ok: false, error: String((e as any)?.message || e) })
      }
    }

    const sent = results.filter((r) => r.ok).length
    const failed = results.length - sent
    return new Response(JSON.stringify({ sent, failed, total: results.length, results }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      // Só sinaliza erro ao frontend se NADA foi enviado; parcial conta como sucesso.
      status: sent === 0 ? 502 : 200,
    })

  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 400,
    })
  }
})
