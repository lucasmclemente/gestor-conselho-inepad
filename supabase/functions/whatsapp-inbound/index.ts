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
const brStamp = () => { try { return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date()).replace(',', '') } catch (_) { return new Date().toISOString().slice(0, 16).replace('T', ' ') } }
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

// ── Transcrição de áudio (Camada 2.1) ──
// WhatsApp manda nota de voz como mídia (geralmente audio/ogg). Baixamos da Twilio
// (Basic auth) e transcrevemos no OpenAI Whisper (pt-BR). O texto vira a "mensagem"
// do conselheiro — toda a lógica (perguntar/concluir/memória) passa a valer por voz.
const AUDIO_MAX_BYTES = 16 * 1024 * 1024
async function transcribeAudio(mediaUrl: string, mime: string): Promise<{ text?: string; seconds?: number; error?: string }> {
  try {
    const OAI = Deno.env.get('OPENAI_API_KEY') || ''
    if (!OAI) return { error: 'sem OPENAI_API_KEY' }
    const SID = Deno.env.get('TWILIO_ACCOUNT_SID') || ''
    const TOK = Deno.env.get('TWILIO_AUTH_TOKEN') || ''
    // A Twilio redireciona (307) p/ um link temporário; fetch segue e remove o Authorization no cross-origin.
    const media = await fetch(mediaUrl, { headers: { Authorization: 'Basic ' + btoa(`${SID}:${TOK}`) } })
    if (!media.ok) return { error: `midia Twilio HTTP ${media.status}` }
    const buf = new Uint8Array(await media.arrayBuffer())
    if (buf.byteLength === 0) return { error: 'midia vazia' }
    if (buf.byteLength > AUDIO_MAX_BYTES) return { error: 'audio grande demais' }
    const m = String(mime || '').toLowerCase()
    const ext = m.includes('ogg') ? 'ogg' : m.includes('mpeg') || m.includes('mp3') ? 'mp3' : (m.includes('mp4') || m.includes('m4a') || m.includes('aac')) ? 'm4a' : m.includes('wav') ? 'wav' : m.includes('webm') ? 'webm' : 'ogg'
    const form = new FormData()
    form.append('file', new Blob([buf], { type: mime || 'audio/ogg' }), `audio.${ext}`)
    form.append('model', 'whisper-1')
    form.append('language', 'pt')
    form.append('response_format', 'verbose_json')
    const resp = await fetch('https://api.openai.com/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${OAI}` }, body: form })
    const j: any = await resp.json().catch(() => ({}))
    if (!resp.ok) return { error: `OpenAI HTTP ${resp.status}: ${String(j?.error?.message || '').slice(0, 120)}` }
    const text = String(j?.text || '').trim()
    if (!text) return { error: 'transcricao vazia' }
    return { text, seconds: Number(j?.duration || 0) }
  } catch (e: any) { return { error: 'excecao: ' + String(e?.message || e).slice(0, 120) } }
}

// ── Perguntar aos materiais (Q&A sobre o CONTEÚDO dos PDFs de uma reunião) ──
// Lê os PDFs/imagens anexados (pautas + aba Materiais) via Files API e responde
// ancorado SÓ no que os documentos trazem. Reusa o pipeline do summarize-materials.
const FILES_BETA = 'files-api-2025-04-14'
const MAT_IMG: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' }
const MAT_MAX_FILES = 6
const MAT_MAX_BYTES = 10 * 1024 * 1024
const matPath = (url: unknown): string | null => { const m = String(url ?? '').match(/\/meeting-files\/(.+?)(?:\?|$)/); return m ? decodeURIComponent(m[1]) : null }

async function askMaterials(db: any, apiKey: string, mt: any, pergunta: string): Promise<{ answer: string | null; reason?: string }> {
  const files: any[] = []
  for (const p of (Array.isArray(mt.pautas) ? mt.pautas : [])) for (const mat of (Array.isArray(p?.materiais) ? p.materiais : [])) if (mat?.url && mat?.name) files.push(mat)
  for (const mat of (Array.isArray(mt.materiais) ? mt.materiais : [])) if (mat?.url && mat?.name && !mat.consolidated) files.push(mat)
  if (files.length === 0) return { answer: null, reason: 'nomat' }

  const blocks: any[] = []
  for (const mat of files.slice(0, MAT_MAX_FILES)) {
    const ext = (String(mat.name).split('.').pop() || '').toLowerCase()
    const isPdf = ext === 'pdf'; const img = MAT_IMG[ext]
    if (!isPdf && !img) continue
    const path = matPath(mat.url); if (!path) continue
    try {
      const { data: blob, error } = await db.storage.from('meeting-files').download(path)
      if (error || !blob) continue
      const bytes = new Uint8Array(await blob.arrayBuffer())
      if (bytes.byteLength > MAT_MAX_BYTES) continue
      const mime = isPdf ? 'application/pdf' : img
      const form = new FormData()
      form.append('file', new Blob([bytes], { type: mime }), mat.name)
      const up = await fetch('https://api.anthropic.com/v1/files', { method: 'POST', headers: { 'x-api-key': apiKey, 'anthropic-version': AV, 'anthropic-beta': FILES_BETA }, body: form })
      const ub: any = await up.json().catch(() => ({}))
      if (!up.ok || !ub?.id) continue
      blocks.push(isPdf ? { type: 'document', source: { type: 'file', file_id: ub.id }, title: String(mat.name).slice(0, 80) } : { type: 'image', source: { type: 'file', file_id: ub.id } })
    } catch (_) { /* arquivo problemático não derruba os demais */ }
  }
  if (blocks.length === 0) return { answer: null, reason: 'noread' }

  const system = `Você é o assistente do Boardplan no WhatsApp. Responda à pergunta do conselheiro SOMENTE com base nos materiais anexados (documentos da reunião). Seja direto e CURTO (é WhatsApp). Quando possível, cite o nome do material de onde tirou a informação. Se a resposta NÃO estiver nos materiais, diga claramente que isso não consta nos materiais — NUNCA invente números ou fatos. Não dê parecer jurídico.`
  const content = [...blocks, { type: 'text', text: `Pergunta do conselheiro: "${pergunta}". Responda com base nos materiais acima.` }]
  try {
    const resp = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'x-api-key': apiKey, 'anthropic-version': AV, 'anthropic-beta': FILES_BETA, 'content-type': 'application/json' }, body: JSON.stringify({ model: MODEL, max_tokens: 900, system, messages: [{ role: 'user', content }] }) })
    const msg: any = await resp.json().catch(() => ({}))
    if (!resp.ok || msg?.stop_reason === 'refusal') return { answer: null, reason: 'err' }
    const tb: any = (msg.content || []).find((b: any) => b.type === 'text')
    const answer = String(tb?.text || '').trim()
    try { await db.from('ai_usage').insert([{ client_id: mt.client_id, feature: 'pergunta_materiais', model: MODEL, input_tokens: msg.usage?.input_tokens ?? 0, output_tokens: msg.usage?.output_tokens ?? 0, cost_usd: Number(((msg.usage?.input_tokens ?? 0) * 0.10 / 1e6 + (msg.usage?.output_tokens ?? 0) * 0.50 / 1e6).toFixed(5)) }]) } catch (_) { /* silencioso */ }
    return { answer: answer || null }
  } catch (_) { return { answer: null, reason: 'err' } }
}

// ── Memória de decisões (recall nas reuniões PASSADAS) ──
// "O que o conselho decidiu sobre X?" — varre as reuniões passadas das quais o
// conselheiro participou (deliberações + discussões das atas) e responde ancorado
// no histórico, citando reunião e data. Escopo: só conselhos com o add-on ligado.
const DEC_MONTHS = 24
const DEC_MAX_MEETINGS = 40
async function searchDecisions(db: any, apiKey: string, emails: string[], enabledClient: Set<string>, nameByClient: Map<string, string>, assunto: string): Promise<{ answer: string | null; reason?: string }> {
  const cutoff = new Date(Date.now() - DEC_MONTHS * 30 * 24 * 3600 * 1000).toISOString().slice(0, 10)
  const byId = new Map<string, any>()
  for (const em of emails) {
    const { data } = await db.from('meetings')
      .select('id, client_id, title, date, deliberacoes, pautas')
      .filter('participants', 'cs', JSON.stringify([{ email: em }]))
      .gte('date', cutoff).order('date', { ascending: false }).limit(80)
    for (const m of (data || [])) if (!byId.has(m.id) && enabledClient.has(m.client_id)) byId.set(m.id, m)
  }
  const meetings = Array.from(byId.values()).sort((a: any, b: any) => String(b.date).localeCompare(String(a.date))).slice(0, DEC_MAX_MEETINGS)
  if (meetings.length === 0) return { answer: null, reason: 'empty' }

  const resultOf = (d: any): string => {
    const imp = (d?.impedidos && typeof d.impedidos === 'object') ? d.impedidos : {}
    const voters: string[] = (d?.voters || []).filter((v: string) => !imp[v]); const votes: Record<string, string> = d?.votes || {}
    const f = voters.filter(v => votes[v] === 'Favor').length, c = voters.filter(v => votes[v] === 'Contra').length, a = voters.filter(v => votes[v] === 'Abstenção').length
    const pend = voters.length - f - c - a
    if (voters.length === 0) return 'sem votação registrada'
    if (pend > 0) return 'em votação'
    if (f > c) return `APROVADA (${f} a favor, ${c} contra${a ? `, ${a} abst.` : ''})`
    if (c > f) return `REJEITADA (${c} contra, ${f} a favor)`
    return 'empate'
  }

  let corpus = ''
  for (const m of meetings) {
    const conselho = nameByClient.get(m.client_id) || m.client_id || ''
    let blk = `### ${brDate(m.date)} — ${m.title || 'Reunião'}${conselho ? ` [${conselho}]` : ''}\n`
    const delibs = Array.isArray(m.deliberacoes) ? m.deliberacoes : []
    if (delibs.length) { blk += 'Deliberações:\n'; for (const d of delibs) blk += `- ${d?.title || '(sem título)'}: ${resultOf(d)}\n` }
    const notas = (Array.isArray(m.pautas) ? m.pautas : []).filter((p: any) => String(p?.notes || '').trim())
    if (notas.length) { blk += 'Discussões/decisões (ata):\n'; for (const p of notas) blk += `- ${p?.title || ''}: ${String(p.notes).trim().slice(0, 700)}\n` }
    if (blk.length > 1800) blk = blk.slice(0, 1800) + '…\n'
    corpus += blk + '\n'
    if (corpus.length > 48000) break
  }

  const system = `Você é o assistente do Boardplan no WhatsApp. Abaixo está o HISTÓRICO das reuniões passadas do conselho das quais o(a) conselheiro(a) participou (deliberações e resumos de discussão das atas). Responda à pergunta SOMENTE com base nesse histórico. Seja direto e CURTO (é WhatsApp). SEMPRE cite a reunião e a DATA de onde tirou a informação. Se o histórico não trouxer nada sobre o assunto, diga claramente que não encontrou registro — NUNCA invente decisões, números ou datas. Não dê parecer jurídico.`
  try {
    const msg: any = await callClaude(system, [{ role: 'user', content: `HISTÓRICO:\n${corpus}\n\nPergunta do conselheiro: "${assunto}"` }], undefined, apiKey)
    const answer = textOf(msg)
    try { const cid = meetings[0]?.client_id; await db.from('ai_usage').insert([{ client_id: cid, feature: 'memoria_decisoes', model: MODEL, input_tokens: msg.usage?.input_tokens ?? 0, output_tokens: msg.usage?.output_tokens ?? 0, cost_usd: Number(((msg.usage?.input_tokens ?? 0) * 0.10 / 1e6 + (msg.usage?.output_tokens ?? 0) * 0.50 / 1e6).toFixed(5)) }]) } catch (_) { /* silencioso */ }
    return { answer: answer || null }
  } catch (_) { return { answer: null, reason: 'err' } }
}

serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405 })
  const replyTwiml = () => new Response('<Response></Response>', { status: 200, headers: { 'Content-Type': 'text/xml' } })

  try {
    // Form-encoded da Twilio
    const form = await req.formData()
    const params: Record<string, string> = {}
    for (const [k, v] of form.entries()) params[k] = String(v)
    const fromRaw = String(params['From'] || '').replace(/^whatsapp:/i, '')
    let bodyText = String(params['Body'] || '').trim()

    // 1) Assinatura da Twilio (fail-closed) — WA_DEBUG=1 permite diagnosticar sem bloquear
    const DEBUG = Deno.env.get('WA_DEBUG') === '1'
    const AUTH = Deno.env.get('TWILIO_AUTH_TOKEN') || ''
    const url = (Deno.env.get('WHATSAPP_INBOUND_URL') || req.url)
    const sigOk = await twilioSignatureOk(url, params, req.headers.get('X-Twilio-Signature') || '', AUTH)
    if (!sigOk && !DEBUG) return new Response('forbidden', { status: 403 })

    if (!fromRaw) return replyTwiml()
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

    // Áudio (nota de voz): transcreve e usa como a mensagem do conselheiro
    let viaAudio = false
    if (!bodyText) {
      const nMedia = parseInt(params['NumMedia'] || '0', 10)
      const murl = params['MediaUrl0']; const mct = String(params['MediaContentType0'] || '')
      if (nMedia > 0 && murl && /^audio\//i.test(mct)) {
        const tr = await transcribeAudio(murl, mct)
        if (tr?.text) {
          bodyText = tr.text; viaAudio = true
          try { await db.from('ai_usage').insert([{ client_id: clientIds[0] || null, feature: 'transcricao_audio', model: 'whisper-1', input_tokens: 0, output_tokens: 0, cost_usd: Number((Math.max(tr.seconds || 1, 1) / 60 * 0.006).toFixed(5)) }]) } catch (_) { /* silencioso */ }
        } else {
          const diag = Deno.env.get('WA_AUDIO_DEBUG') === '1' && tr?.error ? `\n\n[diag: ${tr.error}]` : ''
          await sendText({ to: fromE164, body: 'Não consegui entender o áudio 😕. Pode mandar de novo, mais perto do microfone, ou escrever?' + diag })
          return replyTwiml()
        }
      }
    }
    if (!bodyText) return replyTwiml()

    // 3) Reuniões ONDE O CONSELHEIRO É PARTICIPANTE (por e-mail), em QUALQUER cliente.
    // Uma pessoa pode ter o cadastro num tenant e participar de reuniões de outro (ex.: SuperAdmin,
    // multi-empresa). Buscamos por containment no jsonb participants — não pelo client do cadastro.
    const cutoff = new Date(Date.now() - 60 * 24 * 3600 * 1000).toISOString().slice(0, 10)
    const emails = Array.from(new Set(matched.map((m: any) => String(m.email || '')).filter(Boolean).flatMap((e: string) => [e, e.toLowerCase()])))
    const byId = new Map<string, any>()
    for (const em of emails) {
      const { data } = await db.from('meetings')
        .select('id, client_id, title, date, time, type, link, address, participants, pautas, materiais, acoes, atas, deliberacoes, ai_materials_summary')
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
          acoes.push({ id: a.id, reuniao_id: m.id, titulo: a.title || '(sem título)', prazo: a.date ? brDate(a.date) : null, status: a.status || 'Pendente', reuniao: m.title, conselho: conselhoDe(m) })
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
        // impedido (conflito de interesses) não tem voto pendente neste item
        const impMap = (d?.impedidos && typeof d.impedidos === 'object') ? d.impedidos : {}
        if (voters.some((v: any) => names.has(norm(v)) && impMap[v])) continue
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

    // Materiais disponíveis das próximas reuniões (para "me manda o material X")
    const materiaisDisp = upcoming.slice(0, 8).map((m: any) => ({
      reuniao: m.title, reuniao_id: m.id, conselho: conselhoDe(m),
      materiais: [
        ...(Array.isArray(m.materiais) ? m.materiais.map((x: any) => x?.name) : []),
        ...(Array.isArray(m.pautas) ? m.pautas.flatMap((p: any) => Array.isArray(p?.materiais) ? p.materiais.map((x: any) => x?.name) : []) : []),
      ].filter(Boolean),
    })).filter((x: any) => x.materiais.length)

    const contexto = {
      conselheiro: name,
      hoje: brDate(td),
      multi_conselhos: multiConselhos,
      total_proximas_reunioes: upcoming.length,
      proximas_reunioes: proximas,
      resumo_materiais_proxima_reuniao: resumoMateriais,
      materiais_disponiveis: materiaisDisp,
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
- Você ajuda com: próximas reuniões, resumo dos materiais, ações em aberto, última ata, deliberações, E TAMBÉM pode: concluir uma ação dele, adicionar uma observação numa ação dele, e enviar um material de reunião. Nada fora disso.
- ESCRITA (concluir ação, adicionar observação): SEMPRE confirme ANTES e só chame a ferramenta DEPOIS que o conselheiro confirmar explicitamente (ex.: "sim", "pode", "confirmo"). NUNCA chame a ferramenta de escrita na primeira menção — primeiro repita o que vai fazer (ex.: a ação pelo título) e peça "responda SIM para confirmar". Enviar material NÃO precisa de confirmação (é só um documento que ele já pode ver).
- Para identificar a ação, use "id" e "reuniao_id" de "acoes_em_aberto". Se houver ambiguidade (mais de uma ação parecida), PERGUNTE qual antes. Só dá para concluir/observar ações do próprio conselheiro (as que estão em acoes_em_aberto).
- Para enviar material, use "materiais_disponiveis" (reuniao_id + nome do material). Se o material pedido não estiver lá, diga que não encontrou.
- Para perguntas sobre o CONTEÚDO dos materiais (um número, uma meta, um dado, um detalhe que NÃO está em "resumo_materiais_proxima_reuniao"), use a ferramenta "perguntar_materiais" com o reuniao_id (se o conselheiro não disser qual reunião, use a próxima) e a pergunta dele. Ela lê os PDFs reais. Repasse a resposta dela como está (ela já vem ancorada nos documentos). Se a pessoa só quer o panorama, use o resumo que já está no contexto; só leia os PDFs quando a pergunta for específica.
- Para perguntas sobre DECISÕES PASSADAS do conselho (o que já foi decidido/discutido/aprovado sobre um assunto em reuniões anteriores), use a ferramenta "buscar_decisoes" com o assunto. Ela varre o histórico (deliberações + atas) e já responde citando reunião e data — repasse a resposta como está. Use-a quando a pergunta for sobre o passado ("o que decidimos sobre...", "o conselho já tratou de...", "quando aprovamos..."), não para as próximas reuniões.
- Se "multi_conselhos" for true, o conselheiro atua em MAIS DE UM conselho: SEMPRE identifique o conselho (campo "conselho") de cada reunião/ação/ata/deliberação e, quando listar, agrupe ou rotule por conselho. Se ele pedir de um conselho específico, filtre por esse conselho.
- "proximas_reunioes" já vem ordenada da mais próxima para a mais distante; "total_proximas_reunioes" diz quantas existem no total. Se houver muitas (ano todo agendado), mostre as mais próximas e diga que há outras — ofereça filtrar por mês/conselho. Não invente reuniões que não estejam na lista.
- "atas_pendentes_aprovacao" = atas que aguardam A APROVAÇÃO DESTE conselheiro (vazio = nenhuma pendente). Se ele perguntar "tenho ata pendente/para aprovar?", responda com base NESSA lista (não no "ultima_ata") e mande o link de cada uma.
- "ultima_ata" é só a ata mais recente, para consulta. Se "ultima_ata.aprovacao_solicitada" for false, NÃO diga "para aprovar" — ofereça o link apenas para consultar/baixar a ata. Só fale em aprovar quando a ata estiver em "atas_pendentes_aprovacao".
- Para VOTAR numa deliberação ou APROVAR a ata, NUNCA peça login nem registre o voto por aqui: envie o LINK seguro que está no contexto (link de voto / link da ata / link da ata pendente). Diga que é só tocar no link.
- Para CONFIRMAR PRESENÇA numa reunião, use a ferramenta "confirmar_presenca" com o id da reunião correspondente (os ids estão em proximas_reunioes). Só use a ferramenta se o conselheiro pedir para confirmar/avisar presença.
- Não invente datas, números ou decisões. Não dê parecer jurídico. Seja conciso (é WhatsApp), mas quando o conselheiro pedir uma LISTA (reuniões, ações, deliberações) liste TODOS os itens pedidos, em bullets curtos, sem cortar no meio.

CONTEXTO (JSON):
${JSON.stringify(contexto)}`

    const tools = [
      {
        name: 'confirmar_presenca',
        description: 'Registra a confirmação de presença (ou ausência) do conselheiro numa reunião futura. Use o id de uma reunião listada em proximas_reunioes.',
        input_schema: { type: 'object', properties: { meeting_id: { type: 'string', description: 'id da reunião' }, status: { type: 'string', enum: ['confirmado', 'ausente'], description: 'presença' } }, required: ['meeting_id'] },
      },
      {
        name: 'concluir_acao',
        description: 'Marca uma ação do plano de ação do conselheiro como CONCLUÍDA. Só use APÓS o conselheiro confirmar. Use id e reuniao_id de acoes_em_aberto.',
        input_schema: { type: 'object', properties: { reuniao_id: { type: 'string' }, acao_id: { type: 'string' } }, required: ['reuniao_id', 'acao_id'] },
      },
      {
        name: 'adicionar_observacao_acao',
        description: 'Adiciona uma observação/andamento a uma ação do conselheiro. Só use APÓS o conselheiro confirmar. Use id e reuniao_id de acoes_em_aberto.',
        input_schema: { type: 'object', properties: { reuniao_id: { type: 'string' }, acao_id: { type: 'string' }, texto: { type: 'string', description: 'a observação a registrar' } }, required: ['reuniao_id', 'acao_id', 'texto'] },
      },
      {
        name: 'enviar_material',
        description: 'Gera o link para um material de uma reunião que o conselheiro pediu. Use reuniao_id e o nome do material de materiais_disponiveis. Não precisa de confirmação.',
        input_schema: { type: 'object', properties: { reuniao_id: { type: 'string' }, material_nome: { type: 'string' } }, required: ['reuniao_id', 'material_nome'] },
      },
      {
        name: 'perguntar_materiais',
        description: 'Responde uma pergunta sobre o CONTEÚDO dos materiais (PDFs) de uma reunião — para perguntas específicas (números, metas, fatos, detalhes) que NÃO estão no resumo. Lê os documentos reais. Use reuniao_id (de proximas_reunioes/materiais_disponiveis) e a pergunta do conselheiro.',
        input_schema: { type: 'object', properties: { reuniao_id: { type: 'string' }, pergunta: { type: 'string', description: 'a pergunta do conselheiro, em texto' } }, required: ['reuniao_id', 'pergunta'] },
      },
      {
        name: 'buscar_decisoes',
        description: 'Memória do conselho: busca no HISTÓRICO de reuniões PASSADAS o que o conselho já decidiu/discutiu sobre um assunto (deliberações e discussões das atas). Use quando o conselheiro perguntar sobre decisões anteriores, ex.: "o que decidimos sobre X?", "o conselho já tratou de Y?", "qual foi a deliberação sobre Z?", "quando aprovamos W?".',
        input_schema: { type: 'object', properties: { assunto: { type: 'string', description: 'o assunto/tema que o conselheiro quer recuperar do histórico' } }, required: ['assunto'] },
      },
    ]

    // Memória curta de conversa (últimos 30 min) p/ confirmações e contexto ("sim", "a segunda")
    let prior: any[] = []
    try {
      const since = new Date(Date.now() - 30 * 60 * 1000).toISOString()
      const { data: hist } = await db.from('whatsapp_inbound_logs').select('direction, body, created_at').eq('phone', fromE164).gte('created_at', since).order('created_at', { ascending: false }).limit(8)
      const raw = (hist || []).slice().reverse().map((h: any) => ({ role: h.direction === 'in' ? 'user' : 'assistant', content: String(h.body || '') })).filter((m: any) => m.content)
      for (const m of raw) { if (!prior.length && m.role === 'assistant') continue; const last = prior[prior.length - 1]; if (last && last.role === m.role) last.content += '\n' + m.content; else prior.push({ ...m }) }
    } catch (_) {}

    const messages: any[] = []
    for (const m of [...prior, { role: 'user', content: bodyText }]) { const last = messages[messages.length - 1]; if (last && last.role === m.role) last.content += '\n' + m.content; else messages.push({ ...m }) }

    let intent = 'consulta'
    const audit = async (clientId: string, details: string) => { try { await db.from('audit_logs').insert({ username: name, action: 'WhatsApp', details, client_id: clientId }) } catch (_) {} }
    const freshMeetingUrl = async (url: string): Promise<string> => {
      try { const mm = /\/(?:sign|public)\/meeting-files\/(.+?)(?:\?|$)/.exec(String(url || '')); if (mm && mm[1]) { const { data } = await db.storage.from('meeting-files').createSignedUrl(decodeURIComponent(mm[1]), 60 * 60 * 24 * 7); if (data?.signedUrl) return data.signedUrl } } catch (_) {}
      return String(url || '')
    }

    const execTool = async (tu: any): Promise<string> => {
      const inp = tu?.input || {}
      const mt = mine.find((x: any) => String(x.id) === String(inp.reuniao_id || inp.meeting_id || ''))
      if (tu?.name === 'confirmar_presenca') {
        intent = 'presenca'
        const status = (String(inp.status || 'confirmado') === 'ausente') ? 'ausente' : 'confirmado'
        const mp = upcoming.find((x: any) => String(x.id) === String(inp.meeting_id || ''))
        if (!mp) return 'Reunião não encontrada entre as suas próximas reuniões.'
        try { await db.from('meeting_rsvps').upsert({ client_id: mp.client_id, meeting_id: mp.id, member_email: email, member_name: name, status, source: 'whatsapp', updated_at: new Date().toISOString() }, { onConflict: 'meeting_id,member_email' }); await audit(mp.client_id, `Presença ${status} (WhatsApp) — ${mp.title}`); return `Presença registrada: ${status} em "${mp.title}" (${brDate(mp.date)}).` } catch (e: any) { return 'Erro ao registrar presença: ' + (e?.message || e) }
      }
      if (tu?.name === 'concluir_acao' || tu?.name === 'adicionar_observacao_acao') {
        if (!mt) return 'Reunião da ação não encontrada.'
        const names = nomesNa(mt)
        const { data: fresh } = await db.from('meetings').select('acoes, client_id').eq('id', mt.id).maybeSingle()
        const arr: any[] = Array.isArray(fresh?.acoes) ? fresh.acoes : (Array.isArray(mt.acoes) ? mt.acoes : [])
        const j = arr.findIndex((a: any) => String(a?.id) === String(inp.acao_id || ''))
        if (j < 0) return 'Ação não encontrada.'
        const resps = Array.isArray(arr[j]?.resps) ? arr[j].resps : (arr[j]?.resp ? [arr[j].resp] : [])
        if (!resps.some((r: any) => names.has(norm(r)))) return 'Essa ação não é sua — só posso alterar ações em que você é responsável.'
        if (tu.name === 'concluir_acao') {
          intent = 'concluir_acao'
          arr[j].status = 'Concluída'
          try { await db.from('meetings').update({ acoes: arr }).eq('id', mt.id); await audit(mt.client_id, `Ação concluída (WhatsApp): ${arr[j].title}`); return `Ação "${arr[j].title}" marcada como CONCLUÍDA.` } catch (e: any) { return 'Erro ao concluir: ' + (e?.message || e) }
        } else {
          intent = 'observacao_acao'
          const txt = String(inp.texto || '').trim()
          if (!txt) return 'Observação vazia.'
          arr[j].obs = `${arr[j].obs ? arr[j].obs + '\n' : ''}[${brStamp()} via WhatsApp] ${txt}`
          try { await db.from('meetings').update({ acoes: arr }).eq('id', mt.id); await audit(mt.client_id, `Observação na ação (WhatsApp): ${arr[j].title}`); return `Observação adicionada à ação "${arr[j].title}".` } catch (e: any) { return 'Erro ao salvar observação: ' + (e?.message || e) }
        }
      }
      if (tu?.name === 'perguntar_materiais') {
        intent = 'pergunta_materiais'
        if (!mt) return 'Não encontrei essa reunião entre as suas.'
        const q = String(inp.pergunta || '').trim()
        if (!q) return 'Qual a pergunta sobre os materiais?'
        const r = await askMaterials(db, APIKEY, mt, q)
        if (r.reason === 'nomat' || r.reason === 'noread') return `A reunião "${mt.title}" não tem materiais em PDF/imagem para eu consultar.`
        if (!r.answer) return 'Não consegui ler os materiais agora. Pode tentar de novo em instantes.'
        return r.answer
      }
      if (tu?.name === 'buscar_decisoes') {
        intent = 'memoria_decisoes'
        const assunto = String(inp.assunto || '').trim()
        if (!assunto) return 'Sobre qual assunto você quer saber o que o conselho decidiu?'
        const r = await searchDecisions(db, APIKEY, emails, enabledClient, nameByClient, assunto)
        if (r.reason === 'empty') return 'Não encontrei reuniões passadas suas (com o assistente ligado) para consultar o histórico.'
        if (!r.answer) return 'Não consegui consultar o histórico agora. Pode tentar de novo em instantes.'
        return r.answer
      }
      if (tu?.name === 'enviar_material') {
        intent = 'material'
        if (!mt) return 'Reunião não encontrada.'
        const alvo = norm(inp.material_nome)
        const todos: any[] = [...(Array.isArray(mt.materiais) ? mt.materiais : []), ...((Array.isArray(mt.pautas) ? mt.pautas : []).flatMap((p: any) => Array.isArray(p?.materiais) ? p.materiais : []))]
        const found = todos.find((x: any) => x?.name && (norm(x.name) === alvo || norm(x.name).includes(alvo) || alvo.includes(norm(x.name))))
        if (!found?.url) return 'Material não encontrado nessa reunião.'
        const url = await freshMeetingUrl(found.url)
        await audit(mt.client_id, `Material enviado (WhatsApp): ${found.name} — ${mt.title}`)
        return `Material "${found.name}" (reunião "${mt.title}"): ${url}`
      }
      return 'Ação não reconhecida.'
    }

    let resp = await callClaude(system, messages, tools, APIKEY)
    let rounds = 0
    while (resp?.stop_reason === 'tool_use' && rounds < 2) {
      rounds++
      const toolUses = (resp.content || []).filter((b: any) => b.type === 'tool_use')
      const results: any[] = []
      for (const tu of toolUses) { const out = await execTool(tu); results.push({ type: 'tool_result', tool_use_id: tu.id, content: out }) }
      messages.push({ role: 'assistant', content: resp.content })
      messages.push({ role: 'user', content: results })
      resp = await callClaude(system, messages, tools, APIKEY)
    }

    let reply = textOf(resp) || 'Posso te ajudar com suas reuniões, materiais, ações, atas e deliberações. É só perguntar!'
    reply = reply.slice(0, 3800)

    await sendText({ to: fromE164, body: reply })
    try {
      await db.from('whatsapp_inbound_logs').insert([
        { client_id: clientIds[0] || null, member_email: email, phone: fromE164, direction: 'in', body: (viaAudio ? '🎤 ' : '') + bodyText.slice(0, 1000) },
        { client_id: clientIds[0] || null, member_email: email, phone: fromE164, direction: 'out', body: reply.slice(0, 1000), intent },
      ])
    } catch (_) {}

    return replyTwiml()
  } catch (e) {
    // Nunca estoura para a Twilio (evita reentrega). Loga e responde vazio.
    try { console.error('whatsapp-inbound erro:', (e as Error).message) } catch (_) {}
    return new Response('<Response></Response>', { status: 200, headers: { 'Content-Type': 'text/xml' } })
  }
})
