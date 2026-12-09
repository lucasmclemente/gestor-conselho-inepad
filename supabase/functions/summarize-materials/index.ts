import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

// Resumo de materiais por IA (MVP). Para cada pauta COM material, lê os PDFs/imagens e
// gera um resumo objetivo (Claude Haiku). Devolve os resumos + um brief executivo para a
// secretária REVISAR e salvar (nada é gravado aqui). Reusa o padrão do assess-evidence
// (Files API, bytes crus) e do draft-minutes (contexto estruturado).

const ALLOWED_ORIGINS = ['https://conselho.inepadconsulting.com', 'https://app.boardplan.com.br', 'http://localhost:3000']
function cors(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') ?? ''
  const preview = /^https:\/\/gestor-conselho-in[a-z0-9-]*\.vercel\.app$/.test(origin)
  const allowed = ALLOWED_ORIGINS.includes(origin) || preview ? origin : ALLOWED_ORIGINS[0]
  return { 'Access-Control-Allow-Origin': allowed, 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Vary': 'Origin' }
}

const MODEL = 'claude-haiku-5-5'
const AV = '2023-06-01'
const FILES_BETA = 'files-api-2025-04-14'
const MAX_FILE_BYTES = 10 * 1024 * 1024   // 10 MB por arquivo (acima disso o worker estoura)
const MAX_FILES_PER_PAUTA = 6
const MAX_FILES_TOTAL = 20                 // teto geral por reunião (custo/tempo)

const IMG: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' }

const SYS_PAUTA = `Você é assistente de secretaria de um conselho deliberativo. Resuma, de forma OBJETIVA, IMPESSOAL e FACTUAL, o material anexado a uma pauta, para que o conselheiro chegue preparado à reunião.
REGRAS:
- Baseie-se SOMENTE no material anexado. Se algo não constar, NÃO invente — diga que não consta.
- 5 a 8 linhas (pode usar bullets curtos). Não repita o título da pauta.
- Destaque, quando houver: contexto, pontos de decisão, números/indicadores relevantes, riscos e recomendações.
- Não emita parecer jurídico nem opinião; apenas resuma o que o documento traz.`

const SYS_BRIEF = `Você é assistente de secretaria de um conselho. A partir dos resumos a seguir, escreva um RESUMO EXECUTIVO curto (3 a 5 bullets) com o que o conselheiro precisa saber antes da reunião. Impessoal e factual; não invente nada além do que os resumos trazem.`

const SYS_GERAL = `Você é assistente de secretaria de um conselho deliberativo. Resuma, de forma OBJETIVA, IMPESSOAL e FACTUAL, os materiais GERAIS da reunião (não vinculados a uma pauta específica), para que o conselheiro chegue preparado.
REGRAS:
- Baseie-se SOMENTE nos materiais anexados. Se algo não constar, NÃO invente.
- 5 a 10 linhas (pode usar bullets curtos). Destaque contexto, números/indicadores relevantes, pontos de atenção e recomendações quando houver.
- Não emita parecer jurídico nem opinião; apenas resuma o que os documentos trazem.`

serve(async (req) => {
  const c = cors(req)
  if (req.method === 'OPTIONS') return new Response('ok', { headers: c })
  const json = (b: object, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...c, 'Content-Type': 'application/json' } })

  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return json({ error: 'Unauthorized' }, 401)
  const URLV = Deno.env.get('SUPABASE_URL') ?? ''
  const uc = createClient(URLV, Deno.env.get('SUPABASE_ANON_KEY') ?? '', { global: { headers: { Authorization: authHeader } } })
  const { data: { user }, error: aerr } = await uc.auth.getUser()
  if (aerr || !user) return json({ error: 'Unauthorized' }, 401)

  // Autorização por PAPEL POR CLIENTE (client_roles)
  const globalRole = (user.app_metadata as any)?.role ?? ''
  const homeClient = (user.app_metadata as any)?.client_id ?? null
  const secClients: string[] = Array.isArray((user.app_metadata as any)?.secretary_clients) ? (user.app_metadata as any).secretary_clients : []
  const clientRoles: Record<string, string> = ((user.app_metadata as any)?.client_roles && typeof (user.app_metadata as any).client_roles === 'object') ? (user.app_metadata as any).client_roles : {}
  const isSuper = globalRole === 'SuperAdmin'
  const WRITER_ROLES = ['Administrador', 'Secretário', 'SuperAdmin']
  const effRoleFor = (c2: string) => (c2 && clientRoles[c2]) || globalRole
  const hasClientAccess = (c2: string) => isSuper || c2 === homeClient || secClients.includes(c2) || !!clientRoles[c2]

  const ANTHROPIC_API_KEY = Deno.env.get('ANTHROPIC_API_KEY')
  if (!ANTHROPIC_API_KEY) return json({ error: 'IA não configurada (ANTHROPIC_API_KEY ausente).' }, 500)

  try {
    const { meetingId } = await req.json()
    if (!meetingId) return json({ error: 'Reunião não informada.' }, 400)
    const admin = createClient(URLV, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { auth: { persistSession: false } })
    const { data: meeting } = await admin.from('meetings').select('id, client_id, title, date, pautas, materiais, participants').eq('id', meetingId).maybeSingle()
    if (!meeting) return json({ error: 'Reunião não encontrada.' }, 404)
    const cid = meeting.client_id
    if (!isSuper && (!hasClientAccess(cid) || !WRITER_ROLES.includes(effRoleFor(cid)))) return json({ error: 'Sem permissão para esta reunião.' }, 403)

    const pautas: any[] = Array.isArray(meeting.pautas) ? meeting.pautas : []
    if (pautas.length === 0) return json({ error: 'Esta reunião não tem itens na ordem do dia.' }, 400)

    const pathOf = (url: string): string | null => {
      const m = String(url || '').match(/\/meeting-files\/(.+?)(?:\?|$)/)
      return m ? decodeURIComponent(m[1]) : null
    }

    // Sobe um arquivo (bytes crus) à Files API e devolve o bloco de conteúdo p/ a mensagem.
    const uploadBlock = async (name: string, path: string): Promise<any | null> => {
      const ext = (name.split('.').pop() || '').toLowerCase()
      const isPdf = ext === 'pdf'
      const imgType = IMG[ext]
      if (!isPdf && !imgType) return null // formatos não resumíveis (Word/Excel/PPT) são ignorados
      const { data: blob, error } = await admin.storage.from('meeting-files').download(path)
      if (error || !blob) return null
      const bytes = new Uint8Array(await blob.arrayBuffer())
      if (bytes.byteLength > MAX_FILE_BYTES) return null
      const mime = isPdf ? 'application/pdf' : imgType
      const form = new FormData()
      form.append('file', new Blob([bytes], { type: mime }), name)
      const up = await fetch('https://api.anthropic.com/v1/files', { method: 'POST', headers: { 'x-api-key': ANTHROPIC_API_KEY, 'anthropic-version': AV, 'anthropic-beta': FILES_BETA }, body: form })
      const ub: any = await up.json().catch(() => ({}))
      if (!up.ok || !ub?.id) return null
      return isPdf
        ? { type: 'document', source: { type: 'file', file_id: ub.id } }
        : { type: 'image', source: { type: 'file', file_id: ub.id } }
    }

    const callClaude = async (system: string, content: any, maxTokens: number): Promise<{ text: string; inTok: number; outTok: number }> => {
      const resp = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'x-api-key': ANTHROPIC_API_KEY, 'anthropic-version': AV, 'anthropic-beta': FILES_BETA, 'content-type': 'application/json' },
        body: JSON.stringify({ model: MODEL, max_tokens: maxTokens, system, messages: [{ role: 'user', content }] }),
      })
      const msg: any = await resp.json().catch(() => ({}))
      if (!resp.ok) throw new Error(msg?.error?.message || ('HTTP ' + resp.status))
      if (msg.stop_reason === 'refusal') throw new Error('refusal')
      const tb: any = (msg.content || []).find((b: any) => b.type === 'text')
      return { text: String(tb?.text || '').trim(), inTok: msg.usage?.input_tokens ?? 0, outTok: msg.usage?.output_tokens ?? 0 }
    }

    let inTok = 0, outTok = 0, filesUsed = 0
    const summaries: Array<{ index: number; uid: string | null; title: string; summary: string }> = []

    for (let i = 0; i < pautas.length; i++) {
      const pt = pautas[i]
      if (pt?.type === 'intervalo') continue
      const mats = Array.isArray(pt?.materiais) ? pt.materiais : []
      if (mats.length === 0) continue
      const blocks: any[] = []
      for (const mat of mats.slice(0, MAX_FILES_PER_PAUTA)) {
        if (filesUsed >= MAX_FILES_TOTAL) break
        const p = pathOf(mat?.url)
        if (!p || !mat?.name) continue
        const blk = await uploadBlock(mat.name, p)
        if (blk) { blocks.push(blk); filesUsed++ }
      }
      if (blocks.length === 0) continue
      const userContent = [
        ...blocks,
        { type: 'text', text: `PAUTA: ${pt.title || '(sem título)'}${pt.resp ? ` (apresentada por ${pt.resp})` : ''}.\nResuma o(s) material(is) anexado(s) a esta pauta.` },
      ]
      try {
        const r = await callClaude(SYS_PAUTA, userContent, 900)
        inTok += r.inTok; outTok += r.outTok
        if (r.text) summaries.push({ index: i, uid: pt.uid || null, title: pt.title || '', summary: r.text })
      } catch (e: any) {
        if (String(e?.message) === 'refusal') continue // pula a pauta que o modelo recusou
        // falha pontual numa pauta não derruba as demais
      }
    }

    // Resumo dos materiais da ABA GERAL (meeting.materiais, exceto cadernos consolidados)
    let generalSummary = ''
    const gmats = (Array.isArray(meeting.materiais) ? meeting.materiais : []).filter((m: any) => !m?.consolidated)
    if (gmats.length > 0) {
      const blocks: any[] = []
      for (const mat of gmats.slice(0, MAX_FILES_PER_PAUTA)) {
        if (filesUsed >= MAX_FILES_TOTAL) break
        const p = pathOf(mat?.url)
        if (!p || !mat?.name) continue
        const blk = await uploadBlock(mat.name, p)
        if (blk) { blocks.push(blk); filesUsed++ }
      }
      if (blocks.length > 0) {
        try {
          const r = await callClaude(SYS_GERAL, [...blocks, { type: 'text', text: 'Resuma o(s) material(is) geral(is) desta reunião anexado(s).' }], 1000)
          inTok += r.inTok; outTok += r.outTok
          generalSummary = r.text
        } catch (_) { /* materiais gerais são opcionais */ }
      }
    }

    // Resumo executivo (brief) a partir dos resumos de pauta + materiais gerais
    let brief = ''
    if (summaries.length > 0 || generalSummary) {
      try {
        const partes = summaries.map(s => `PAUTA: ${s.title}\n${s.summary}`)
        if (generalSummary) partes.unshift(`MATERIAIS GERAIS:\n${generalSummary}`)
        const r = await callClaude(SYS_BRIEF, [{ type: 'text', text: partes.join('\n\n') }], 600)
        inTok += r.inTok; outTok += r.outTok
        brief = r.text
      } catch (_) { /* brief é opcional */ }
    }

    const costUsd = Number((inTok * 0.10 / 1_000_000 + outTok * 0.50 / 1_000_000).toFixed(5)) // haiku-5.5: $0.10/$0.50 por 1M
    try { await admin.from('ai_usage').insert([{ client_id: cid, feature: 'resumo_materiais', model: MODEL, input_tokens: inTok, output_tokens: outTok, cost_usd: costUsd }]) } catch (_) { /* silencioso */ }
    try { await admin.from('audit_logs').insert([{ username: (user.user_metadata as any)?.name || user.email || 'Sistema', action: 'Resumo de Materiais (IA)', details: `Gerados ${summaries.length} resumo(s) para "${meeting.title}".`, client_id: cid }]) } catch (_) { /* silencioso */ }

    if (summaries.length === 0 && !generalSummary) return json({ error: 'Nenhum material resumível (PDF ou imagem) foi encontrado nas pautas ou na aba Materiais.' }, 400)
    return json({ summaries, generalSummary, brief, usage: { input_tokens: inTok, output_tokens: outTok, cost_usd: costUsd } })
  } catch (e: any) {
    return json({ error: String(e?.message || e) }, 500)
  }
})
