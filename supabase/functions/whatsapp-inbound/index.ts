import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import { toE164BR, sendText } from "../_shared/whatsapp.ts"
import { signToken } from "../_shared/votetoken.ts"

// ============================================================
// Assistente de WhatsApp (INBOUND) — Camada 1.
// O conselheiro MANDA uma mensagem no WhatsApp do Boardplan; nós identificamos
// pelo telefone (members.phone + wa_opt_in), montamos um CONTEXTO escopado SÓ aos
// dados dele (reuniões, materiais resumidos, ações, última ata, deliberações) e o
// Claude (Haiku) responde em linguagem natural. Uma ação de escrita: confirmar
// presença. Atos vinculantes (voto/aprovar ata) vão como LINK seguro tokenizado.
//
// Segurança: valida a assinatura da Twilio (fail-closed); escopo estrito ao próprio
// conselheiro; nunca cross-tenant. Deploy com --no-verify-jwt (a Twilio não manda JWT).
// Secrets: TWILIO_AUTH_TOKEN (assinatura), ANTHROPIC_API_KEY, APP_ORIGIN (opcional).
// ============================================================

const MODEL = 'claude-haiku-5-5'
const AV = '2023-06-01'
const APP_ORIGIN = (Deno.env.get('APP_ORIGIN') || 'https://app.boardplan.com.br').replace(/\/$/, '')
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000

const admin = () => createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { auth: { persistSession: false } })

// ── Assinatura da Twilio (X-Twilio-Signature = base64(HMAC-SHA1(url + params ordenados))) ──
async function twilioSignatureOk(url: string, params: Record<string, string>, signature: string, authToken: string): Promise<boolean> {
  try {
    if (!signature || !authToken) return false
    let data = url
    for (const key of Object.keys(params).sort()) data += key + params[key]
    const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(authToken), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign'])
    const sig = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(data))
    let bin = ''; for (const b of new Uint8Array(sig)) bin += String.fromCharCode(b)
    const expected = btoa(bin)
    if (expected.length !== signature.length) return false
    let diff = 0; for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i)
    return diff === 0
  } catch { return false }
}

const today = () => new Date().toISOString().slice(0, 10)
const norm = (s: unknown) => String(s ?? '').trim().toLowerCase()
const brDate = (d: unknown) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d ?? '')); return m ? `${m[3]}/${m[2]}/${m[1]}` : String(d ?? '') }
const isDone = (st: unknown) => /conclu/i.test(String(st ?? ''))

function participa(meeting: any, email: string, name: string): boolean {
  const ps = Array.isArray(meeting?.participants) ? meeting.participants : []
  return ps.some((p: any) => norm(p?.email) === norm(email) || (name && norm(p?.name) === norm(name)))
}

async function callClaude(system: string, messages: any[], tools: any[] | undefined, apiKey: string): Promise<any> {
  const body: any = { model: MODEL, max_tokens: 1200, system, messages }
  if (tools && tools.length) body.tools = tools
  const resp = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': apiKey, 'anthropic-version': AV, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!resp.ok) throw new Error(`Claude HTTP ${resp.status}: ${(await resp.text()).slice(0, 300)}`)
  return await resp.json()
}
const textOf = (msg: any) => (Array.isArray(msg?.content) ? msg.content : []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join('\n').trim()

serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405 })
  const replyTwiml = () => new Response('<Response></Response>', { status: 200, headers: { 'Content-Type': 'text/xml' } })

  try {
    // Form-encoded da Twilio
    const form = await req.formData()
    const params: Record<string, string> = {}
    for (const [k, v] of form.entries()) params[k] = String(v)
    const fromRaw = String(params['From'] || '').replace(/^whatsapp:/i, '')
    const bodyText = String(params['Body'] || '').trim()

    // 1) Assinatura da Twilio (fail-closed) — WA_DEBUG=1 permite diagnosticar sem bloquear
    const DEBUG = Deno.env.get('WA_DEBUG') === '1'
    const AUTH = Deno.env.get('TWILIO_AUTH_TOKEN') || ''
    const url = (Deno.env.get('WHATSAPP_INBOUND_URL') || req.url)
    const sigOk = await twilioSignatureOk(url, params, req.headers.get('X-Twilio-Signature') || '', AUTH)
    if (!sigOk && !DEBUG) return new Response('forbidden', { status: 403 })

    if (!fromRaw || !bodyText) return replyTwiml()
    const fromE164 = toE164BR(fromRaw)
    if (!fromE164) return replyTwiml()

    const db = admin()
    const APIKEY = Deno.env.get('ANTHROPIC_API_KEY') || ''

    // 2) Identidade: membros com opt-in cujo telefone casa (normalizado)
    const { data: optedMembers } = await db.from('members').select('name, email, client_id, phone, wa_opt_in').eq('wa_opt_in', true).not('phone', 'is', null).limit(5000)
    const matched = (optedMembers || []).filter((m: any) => toE164BR(m.phone) === fromE164)

    if (!matched.length) {
      await sendText({ to: fromE164, body: 'Olá! Não reconheço este número no Boardplan. Se você é conselheiro(a), peça à secretaria para cadastrar seu WhatsApp (com autorização de avisos). Assim poderei te ajudar com reuniões, materiais, ações, atas e deliberações.' })
      return replyTwiml()
    }
    const name = matched[0].name
    const email = matched[0].email
    const clientIds = Array.from(new Set(matched.map((m: any) => m.client_id).filter(Boolean)))

    try { await db.from('whatsapp_inbound_logs').insert({ client_id: clientIds[0] || null, member_email: email, phone: fromE164, direction: 'in', body: bodyText.slice(0, 1000) }) } catch (_) {}

    // 3) Reuniões ONDE O CONSELHEIRO É PARTICIPANTE (por e-mail), em QUALQUER cliente.
    // Uma pessoa pode ter o cadastro num tenant e participar de reuniões de outro (ex.: SuperAdmin,
    // multi-empresa). Buscamos por containment no jsonb participants — não pelo client do cadastro.
    const cutoff = new Date(Date.now() - 60 * 24 * 3600 * 1000).toISOString().slice(0, 10)
    const emails = Array.from(new Set(matched.map((m: any) => String(m.email || '')).filter(Boolean).flatMap((e: string) => [e, e.toLowerCase()])))
    const byId = new Map<string, any>()
    for (const em of emails) {
      const { data } = await db.from('meetings')
        .select('id, client_id, title, date, time, type, link, address, participants, pautas, acoes, atas, deliberacoes, ai_materials_summary')
        .filter('participants', 'cs', JSON.stringify([{ email: em }]))
        .gte('date', cutoff).order('date', { ascending: true }).limit(300)
      for (const m of (data || [])) if (!byId.has(m.id)) byId.set(m.id, m)
    }
    let mine = Array.from(byId.values()).sort((a: any, b: any) => String(a.date).localeCompare(String(b.date)))

    // Nome(s) do conselheiro válidos PARA CADA reunião (o nome no participante pode diferir do cadastro)
    const myNames = new Set<string>(matched.map((m: any) => norm(m.name)).filter(Boolean))
    const nomesNa = (m: any): Set<string> => {
      const s = new Set<string>(myNames)
      for (const p of (Array.isArray(m?.participants) ? m.participants : [])) {
        if (emails.includes(String(p?.email || '').toLowerCase()) && p?.name) s.add(norm(p.name))
      }
      return s
    }
    const voterNameNa = (m: any, voters: any[]): string => {
      const names = nomesNa(m)
      return voters.find((v: any) => names.has(norm(v))) || name
    }

    // Nome + add-on de cada conselho das reuniões do conselheiro
    const allCids = Array.from(new Set(mine.map((m: any) => m.client_id).filter(Boolean)))
    const nameByClient = new Map<string, string>()
    const enabledClient = new Set<string>()
    if (allCids.length) {
      const { data: cl } = await db.from('clients').select('client_id, name, whatsapp_enabled').in('client_id', allCids)
      for (const c of (cl || [])) { nameByClient.set(c.client_id, c.name || c.client_id); if (c.whatsapp_enabled) enabledClient.add(c.client_id) }
    }

    // GATE por conselho: o assistente só enxerga dados dos conselhos COM o add-on ligado
    // (respeita clients.whatsapp_enabled). Fora do DEBUG.
    if (!DEBUG) mine = mine.filter((m: any) => enabledClient.has(m.client_id))
    const cids = Array.from(new Set(mine.map((m: any) => m.client_id).filter(Boolean)))
    const conselhoDe = (m: any) => nameByClient.get(m.client_id) || m.client_id || ''
    const multiConselhos = cids.length > 1

    const td = today()
    const upcoming = mine.filter((m: any) => String(m.date) >= td)

    if (DEBUG) {
      await sendText({ to: fromE164, body: `DEBUG3 email=${email} mine=${mine.length} upcoming=${upcoming.length} habilitados=${JSON.stringify(Array.from(enabledClient))} todos=${JSON.stringify(allCids)}` })
      return replyTwiml()
    }
    if (!mine.length) {
      await sendText({ to: fromE164, body: 'Olá! O assistente por WhatsApp ainda não está habilitado para o seu conselho. Fale com a secretaria para ativar. Assim que ligado, posso te ajudar com reuniões, materiais, ações, atas e deliberações.' })
      return replyTwiml()
    }

    // Próximas reuniões (horizonte amplo p/ o assistente responder por período/conselho)
    const proximas = upcoming.slice(0, 15).map((m: any) => ({
      id: m.id, conselho: conselhoDe(m), titulo: m.title, data: brDate(m.date), hora: String(m.time || '').slice(0, 5), tipo: m.type || '', local: m.type === 'Online' ? (m.link || '') : (m.address || m.link || ''),
    }))

    // Resumo dos materiais da PRÓXIMA reunião (reusa o resumo por IA já gravado)
    const next = upcoming[0]
    const resumoMateriais = next ? {
      reuniao: next.title,
      conselho: conselhoDe(next),
      geral: String(next.ai_materials_summary || '').slice(0, 1500) || null,
      pautas: (Array.isArray(next.pautas) ? next.pautas : []).filter((p: any) => p?.ai_summary).map((p: any) => ({ pauta: p.title || p.tema || '', resumo: String(p.ai_summary).slice(0, 700) })).slice(0, 8),
    } : null

    // Ações em aberto (responsável por nome — resolvido por reunião)
    const acoes: any[] = []
    for (const m of mine) {
      const names = nomesNa(m)
      for (const a of (Array.isArray(m.acoes) ? m.acoes : [])) {
        const resps = Array.isArray(a?.resps) ? a.resps : (a?.resp ? [a.resp] : [])
        if (resps.some((r: any) => names.has(norm(r))) && !isDone(a?.status)) {
          acoes.push({ titulo: a.title || '(sem título)', prazo: a.date ? brDate(a.date) : null, status: a.status || 'Pendente', reuniao: m.title, conselho: conselhoDe(m) })
        }
      }
    }

    // Última ata (link seguro de aprovação)
    let ultimaAta: any = null
    const comAta = [...mine].filter((m: any) => Array.isArray(m.atas) && m.atas.length).sort((a: any, b: any) => String(b.date).localeCompare(String(a.date)))
    if (comAta.length) {
      const m = comAta[0]; const ata = m.atas[m.atas.length - 1]
      const pName = voterNameNa(m, (Array.isArray(m.participants) ? m.participants.map((p: any) => p?.name) : []))
      const token = await signToken({ m: m.id, a: ata.id, v: pName, e: email, exp: Date.now() + TOKEN_TTL_MS, k: 'ata' })
      const aprovSolicitada = !!(ata.approvalSentAt || (Array.isArray(ata.approvers) && ata.approvers.length))
      ultimaAta = { reuniao: m.title, conselho: conselhoDe(m), data: brDate(m.date), ata: ata.name || 'Ata', aprovacao_solicitada: aprovSolicitada, link: `${APP_ORIGIN}/?atatoken=${encodeURIComponent(token)}` }
    }

    // Atas AGUARDANDO A APROVAÇÃO DESTE conselheiro (é aprovador, ainda não se manifestou, não fechada)
    const atasPendentes: any[] = []
    for (const m of mine) {
      const names = nomesNa(m)
      const mineKey = (k: unknown) => names.has(norm(k)) || emails.includes(String(k ?? '').toLowerCase())
      for (const ata of (Array.isArray(m.atas) ? m.atas : [])) {
        if (ata?.approvalClosed) continue
        const approvers = Array.isArray(ata?.approvers) ? ata.approvers : []
        if (!approvers.some((a: any) => mineKey(a))) continue
        const approvals = (ata?.approvals && typeof ata.approvals === 'object') ? ata.approvals : {}
        if (Object.keys(approvals).some((k) => mineKey(k))) continue  // já se manifestou
        const aprovName = approvers.find((a: any) => names.has(norm(a))) || name
        const token = await signToken({ m: m.id, a: ata.id, v: aprovName, e: email, exp: Date.now() + TOKEN_TTL_MS, k: 'ata' })
        atasPendentes.push({ reuniao: m.title, conselho: conselhoDe(m), data: brDate(m.date), ata: ata.name || 'Ata', link: `${APP_ORIGIN}/?atatoken=${encodeURIComponent(token)}` })
      }
    }

    // Deliberações abertas para votar (link seguro) + últimas decididas
    const delibAbertas: any[] = []
    const delibDecididas: any[] = []
    for (const m of mine) {
      const names = nomesNa(m)
      const delibs = Array.isArray(m.deliberacoes) ? m.deliberacoes : []
      for (let i = 0; i < delibs.length; i++) {
        const d = delibs[i]
        const voters = Array.isArray(d?.voters) ? d.voters : []
        const votes = (d?.votes && typeof d.votes === 'object') ? d.votes : {}
        if (!voters.some((v: any) => names.has(norm(v)))) continue
        const votedKey = Object.keys(votes).find((k) => names.has(norm(k)))
        if (!votedKey && String(m.date) >= cutoff) {
          const vName = voters.find((v: any) => names.has(norm(v))) || name
          const payload: Record<string, unknown> = { m: m.id, v: vName, e: email, exp: Date.now() + TOKEN_TTL_MS }
          if (d?.id != null) payload.d = d.id; else payload.di = i
          const token = await signToken(payload)
          delibAbertas.push({ titulo: d.title || 'Deliberação', reuniao: m.title, conselho: conselhoDe(m), link: `${APP_ORIGIN}/?votetoken=${encodeURIComponent(token)}` })
        } else if (votedKey) {
          const tally: Record<string, number> = {}
          for (const val of Object.values(votes)) { const kk = String(val); tally[kk] = (tally[kk] || 0) + 1 }
          delibDecididas.push({ titulo: d.title || 'Deliberação', reuniao: m.title, conselho: conselhoDe(m), meu_voto: votes[votedKey], apuracao: tally })
        }
      }
    }

    const contexto = {
      conselheiro: name,
      hoje: brDate(td),
      multi_conselhos: multiConselhos,
      total_proximas_reunioes: upcoming.length,
      proximas_reunioes: proximas,
      resumo_materiais_proxima_reuniao: resumoMateriais,
      acoes_em_aberto: acoes.slice(0, 20),
      atas_pendentes_aprovacao: atasPendentes.slice(0, 10),
      ultima_ata: ultimaAta,
      deliberacoes_abertas_para_votar: delibAbertas.slice(0, 10),
      deliberacoes_recentes_decididas: delibDecididas.slice(0, 6),
    }

    // 4) Claude responde (só a partir do contexto) + ferramenta de confirmar presença
    const system = `Você é o assistente do Boardplan no WhatsApp, falando com o(a) conselheiro(a) ${name}. Responda em português do Brasil, de forma CURTA e direta (é WhatsApp), cordial e profissional.
REGRAS:
- Use SOMENTE os dados do CONTEXTO abaixo (são os dados do próprio conselheiro). Se algo não estiver no contexto, diga que não encontrou e ofereça o que você sabe ajudar.
- Você ajuda com: próximas reuniões, resumo dos materiais, ações em aberto, última ata e deliberações. Nada fora disso.
- Se "multi_conselhos" for true, o conselheiro atua em MAIS DE UM conselho: SEMPRE identifique o conselho (campo "conselho") de cada reunião/ação/ata/deliberação e, quando listar, agrupe ou rotule por conselho. Se ele pedir de um conselho específico, filtre por esse conselho.
- "proximas_reunioes" já vem ordenada da mais próxima para a mais distante; "total_proximas_reunioes" diz quantas existem no total. Se houver muitas (ano todo agendado), mostre as mais próximas e diga que há outras — ofereça filtrar por mês/conselho. Não invente reuniões que não estejam na lista.
- "atas_pendentes_aprovacao" = atas que aguardam A APROVAÇÃO DESTE conselheiro (vazio = nenhuma pendente). Se ele perguntar "tenho ata pendente/para aprovar?", responda com base NESSA lista (não no "ultima_ata") e mande o link de cada uma.
- "ultima_ata" é só a ata mais recente, para consulta. Se "ultima_ata.aprovacao_solicitada" for false, NÃO diga "para aprovar" — ofereça o link apenas para consultar/baixar a ata. Só fale em aprovar quando a ata estiver em "atas_pendentes_aprovacao".
- Para VOTAR numa deliberação ou APROVAR a ata, NUNCA peça login nem registre o voto por aqui: envie o LINK seguro que está no contexto (link de voto / link da ata / link da ata pendente). Diga que é só tocar no link.
- Para CONFIRMAR PRESENÇA numa reunião, use a ferramenta "confirmar_presenca" com o id da reunião correspondente (os ids estão em proximas_reunioes). Só use a ferramenta se o conselheiro pedir para confirmar/avisar presença.
- Não invente datas, números ou decisões. Não dê parecer jurídico. Seja conciso (é WhatsApp), mas quando o conselheiro pedir uma LISTA (reuniões, ações, deliberações) liste TODOS os itens pedidos, em bullets curtos, sem cortar no meio.

CONTEXTO (JSON):
${JSON.stringify(contexto)}`

    const tools = [{
      name: 'confirmar_presenca',
      description: 'Registra a confirmação de presença (ou ausência) do conselheiro numa reunião futura. Use o id de uma reunião listada em proximas_reunioes.',
      input_schema: { type: 'object', properties: { meeting_id: { type: 'string', description: 'id da reunião' }, status: { type: 'string', enum: ['confirmado', 'ausente'], description: 'presença' } }, required: ['meeting_id'] },
    }]

    const messages: any[] = [{ role: 'user', content: bodyText }]
    let resp = await callClaude(system, messages, tools, APIKEY)
    let intent = 'consulta'

    // Loop de tool use (no máx. 1 ação)
    if (resp?.stop_reason === 'tool_use') {
      const toolUse = (resp.content || []).find((b: any) => b.type === 'tool_use')
      let toolResultText = 'Não foi possível concluir.'
      if (toolUse?.name === 'confirmar_presenca') {
        intent = 'presenca'
        const mid = String(toolUse.input?.meeting_id || '')
        const status = (String(toolUse.input?.status || 'confirmado') === 'ausente') ? 'ausente' : 'confirmado'
        const mt = upcoming.find((x: any) => String(x.id) === mid)
        if (mt) {
          try {
            await db.from('meeting_rsvps').upsert({ client_id: mt.client_id, meeting_id: mt.id, member_email: email, member_name: name, status, source: 'whatsapp', updated_at: new Date().toISOString() }, { onConflict: 'meeting_id,member_email' })
            toolResultText = `Presença registrada: ${status} na reunião "${mt.title}" (${brDate(mt.date)}).`
          } catch (e: any) { toolResultText = 'Erro ao registrar presença: ' + (e?.message || e) }
        } else {
          toolResultText = 'Reunião não encontrada entre as suas próximas reuniões.'
        }
      }
      messages.push({ role: 'assistant', content: resp.content })
      messages.push({ role: 'user', content: [{ type: 'tool_result', tool_use_id: toolUse?.id, content: toolResultText }] })
      resp = await callClaude(system, messages, tools, APIKEY)
    }

    let reply = textOf(resp) || 'Posso te ajudar com suas reuniões, materiais, ações, atas e deliberações. É só perguntar!'
    reply = reply.slice(0, 3800)

    await sendText({ to: fromE164, body: reply })
    try { await db.from('whatsapp_inbound_logs').insert({ client_id: clientIds[0] || null, member_email: email, phone: fromE164, direction: 'out', body: reply.slice(0, 1000), intent }) } catch (_) {}

    return replyTwiml()
  } catch (e) {
    // Nunca estoura para a Twilio (evita reentrega). Loga e responde vazio.
    try { console.error('whatsapp-inbound erro:', (e as Error).message) } catch (_) {}
    return new Response('<Response></Response>', { status: 200, headers: { 'Content-Type': 'text/xml' } })
  }
})
