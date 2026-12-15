import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import { signToken, verifyToken } from "../_shared/votetoken.ts"
import { safeAppOrigin } from "../_shared/appOrigin.ts"

// Assembleia e colegiados ampliados (F3) — acesso do PARTICIPANTE por link pessoal (sem login).
// Ações públicas (validam o token HMAC k:'assembleia'): info, checkin, votar.
// Ação de gestão (valida o JWT do usuário logado + RLS): links — gera os links pessoais.
// Deploy com --no-verify-jwt (as ações públicas não têm JWT).

const ALLOWED_ORIGINS = ['https://conselho.inepadconsulting.com', 'https://app.boardplan.com.br', 'http://localhost:3000']
function cors(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') ?? ''
  const preview = /^https:\/\/gestor-conselho-in[a-z0-9-]*\.vercel\.app$/.test(origin)
  const allowed = ALLOWED_ORIGINS.includes(origin) || preview ? origin : ALLOWED_ORIGINS[0]
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  }
}

const MSG: Record<string, string> = {
  votacao_inexistente: 'Votação não encontrada.',
  votacao_fechada: 'Esta votação não está aberta.',
  assembleia_fechada: 'A assembleia não está aberta.',
  participante_invalido: 'Participante inválido para esta assembleia.',
  nao_apto: 'Seu cadastro não está apto a votar. Procure a secretaria.',
  sem_presenca: 'Registre sua presença antes de votar.',
  opcao_invalida: 'Opção inválida.',
  ja_votou: 'Seu voto nesta votação já foi registrado.',
}

const DAY = 86400000

serve(async (req) => {
  const c = cors(req)
  if (req.method === 'OPTIONS') return new Response('ok', { headers: c })
  const json = (b: object, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...c, 'Content-Type': 'application/json' } })
  if (req.method !== 'POST') return json({ error: 'Method Not Allowed' }, 405)

  const url = Deno.env.get('SUPABASE_URL') ?? ''
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { auth: { persistSession: false } })

  try {
    const body = await req.json().catch(() => ({} as any))
    const action = String(body.action || 'info')

    // ── Gestão: gerar links pessoais (secretaria logada) ──
    if (action === 'links') {
      const auth = req.headers.get('Authorization') || ''
      if (!auth.startsWith('Bearer ')) return json({ error: 'Não autenticado.' }, 401)
      // RLS decide: só a gestão do cliente (Adm/Sec/Super) enxerga a assembleia.
      const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
        global: { headers: { Authorization: auth } }, auth: { persistSession: false },
      })
      const assembleiaId = String(body.assembleiaId || '')
      const { data: a } = await userClient.from('assembleias').select('id, client_id, grupo, data').eq('id', assembleiaId).maybeSingle()
      if (!a) return json({ error: 'Assembleia não encontrada ou sem permissão.' }, 403)
      const { data: ps } = await admin.from('participantes_base').select('id, nome, email')
        .eq('client_id', a.client_id).eq('grupo', a.grupo).eq('situacao', 'ativo').order('nome')
      const origin = safeAppOrigin(body.appOrigin)
      // válido até 30 dias depois da data da assembleia
      const exp = new Date(a.data + 'T23:59:59-03:00').getTime() + 30 * DAY
      const links = []
      for (const p of ps || []) {
        const t = await signToken({ k: 'assembleia', a: a.id, p: p.id, exp })
        links.push({ participante_id: p.id, nome: p.nome, email: p.email, url: `${origin}/?assembleia=${encodeURIComponent(t)}` })
      }
      return json({ ok: true, links })
    }

    // ── Participante: token pessoal ──
    const tk = await verifyToken(String(body.token || ''))
    if (!tk || tk.k !== 'assembleia' || !tk.a || !tk.p) return json({ error: 'Link inválido ou expirado.' }, 401)

    const { data: a } = await admin.from('assembleias')
      .select('id, client_id, titulo, tipo, grupo, data, local, link_online, status, chamadas').eq('id', tk.a).maybeSingle()
    if (!a) return json({ error: 'Assembleia não encontrada.' }, 404)
    const { data: p } = await admin.from('participantes_base')
      .select('id, client_id, grupo, nome, situacao, apto_votar').eq('id', tk.p).maybeSingle()
    if (!p || p.client_id !== a.client_id || p.grupo !== a.grupo) return json({ error: 'Link inválido.' }, 401)

    if (action === 'checkin') {
      if (a.status !== 'aberta') return json({ error: 'O credenciamento abre quando a mesa abrir a assembleia.' }, 403)
      if (p.situacao !== 'ativo') return json({ error: 'Seu cadastro não está ativo. Procure a secretaria.' }, 403)
      const via = body.via === 'online' ? 'online' : 'local'
      const { error } = await admin.from('assembleia_presencas')
        .upsert({ assembleia_id: a.id, participante_id: p.id, client_id: a.client_id, via }, { onConflict: 'assembleia_id,participante_id', ignoreDuplicates: true })
      if (error) return json({ error: 'Não foi possível registrar a presença.' }, 400)
      return json({ ok: true })
    }

    if (action === 'votar') {
      const { data: r, error } = await admin.rpc('assembleia_registrar_voto', {
        p_votacao: String(body.votacaoId || ''), p_participante: p.id, p_opcao: String(body.opcao || ''),
      })
      if (error) return json({ error: 'Não foi possível registrar o voto.' }, 400)
      if (r !== 'ok') return json({ error: MSG[r as string] || 'Voto não registrado.' }, 409)
      return json({ ok: true })
    }

    // info (padrão)
    const { data: pres } = await admin.from('assembleia_presencas').select('via, checkin_em')
      .eq('assembleia_id', a.id).eq('participante_id', p.id).maybeSingle()
    const { data: vots } = await admin.from('assembleia_votacoes')
      .select('id, titulo, tipo, opcoes, status, ordem').eq('assembleia_id', a.id).neq('status', 'rascunho').order('ordem')
    const ids = (vots || []).map((v: any) => v.id)
    const meusAbertos = new Map<string, string>()
    const meusSecretos = new Set<string>()
    const contagem = new Map<string, Record<string, number>>()
    if (ids.length) {
      const [{ data: ab }, { data: sv }] = await Promise.all([
        admin.from('assembleia_votos_abertos').select('votacao_id, participante_id, opcao').in('votacao_id', ids),
        admin.from('assembleia_votou').select('votacao_id').in('votacao_id', ids).eq('participante_id', p.id),
      ])
      for (const v of ab || []) {
        if (v.participante_id === p.id) meusAbertos.set(v.votacao_id, v.opcao)
        const m = contagem.get(v.votacao_id) || {}; m[v.opcao] = (m[v.opcao] || 0) + 1; contagem.set(v.votacao_id, m)
      }
      for (const v of sv || []) meusSecretos.add(v.votacao_id)
      const encerradasSecretas = (vots || []).filter((v: any) => v.tipo === 'secreta' && v.status === 'encerrada').map((v: any) => v.id)
      if (encerradasSecretas.length) {
        const { data: ss } = await admin.from('assembleia_votos_secretos').select('votacao_id, opcao').in('votacao_id', encerradasSecretas)
        for (const v of ss || []) { const m = contagem.get(v.votacao_id) || {}; m[v.opcao] = (m[v.opcao] || 0) + 1; contagem.set(v.votacao_id, m) }
      }
    }
    return json({
      ok: true,
      assembleia: { titulo: a.titulo, tipo: a.tipo, data: a.data, local: a.local, link_online: a.link_online, status: a.status },
      participante: { nome: p.nome, apto: p.situacao === 'ativo' && p.apto_votar },
      presenca: pres || null,
      votacoes: (vots || []).map((v: any) => ({
        id: v.id, titulo: v.titulo, tipo: v.tipo, opcoes: v.opcoes, status: v.status,
        meu_voto: v.tipo === 'aberta' ? (meusAbertos.get(v.id) || null) : null,
        votei: v.tipo === 'aberta' ? meusAbertos.has(v.id) : meusSecretos.has(v.id),
        resultado: v.status === 'encerrada' ? (contagem.get(v.id) || {}) : null,
      })),
    })
  } catch (e) {
    return json({ error: 'Erro inesperado.' }, 500)
  }
})
