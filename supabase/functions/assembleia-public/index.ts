import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import { signToken, verifyToken } from "../_shared/votetoken.ts"
import { safeAppOrigin } from "../_shared/appOrigin.ts"

// Assembleia e colegiados ampliados (F3) — acesso do PARTICIPANTE por link pessoal (sem login).
// Ações públicas (validam o token HMAC k:'assembleia'): info, checkin, votar.
// Ações de gestão (validam o JWT do usuário logado + RLS): links — gera os links pessoais;
// edital — envia o edital por e-mail, cada participante com o seu link (Resend batch, pula e-mails de teste).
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

const esc = (s: any) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] as string))
const umaLinha = (s: any) => String(s ?? '').replace(/[\r\n\t]+/g, ' ').trim()
// Domínios que nunca entregam (contas demo usam @exemplo.invalid): pula para não gerar devolução no Resend
const emailEntregavel = (e?: string | null) => {
  const m = String(e || '').trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m)) return false
  return !/\.(invalid|test|example|localhost)$/.test(m) && !/@(example|exemplo)\.(com|org|net)$/.test(m)
}
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const dataExtenso = (iso: string) => { const [y, m, d] = iso.slice(0, 10).split('-').map(Number); return `${d} de ${MESES[m - 1]} de ${y}` }
const tipoExtenso = (a: any) => a.tipo === 'AGO' ? 'Assembleia Geral Ordinária' : a.tipo === 'AGE' ? 'Assembleia Geral Extraordinária' : a.tipo === 'colegiado' ? `Reunião do ${a.grupo}` : a.titulo
const regraTxt = (c: any) => c.tipo === 'min' ? `mínimo de ${c.valor} aptos a votar` : (c.valor > 50 && c.valor < 51) ? 'metade mais um dos aptos' : Math.abs(c.valor - 66.67) < 0.01 ? '2/3 dos aptos' : `${c.valor}% dos aptos`
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const MAX_EDITAL = 5000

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

    // ── Gestão: enviar o edital por e-mail, cada um com o seu link pessoal ──
    if (action === 'edital') {
      const auth = req.headers.get('Authorization') || ''
      if (!auth.startsWith('Bearer ')) return json({ error: 'Não autenticado.' }, 401)
      const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
        global: { headers: { Authorization: auth } }, auth: { persistSession: false },
      })
      const { data: u } = await userClient.auth.getUser()
      const caller = u?.user
      if (!caller) return json({ error: 'Não autenticado.' }, 401)
      const { data: a } = await userClient.from('assembleias')
        .select('id, client_id, titulo, tipo, grupo, data, local, link_online, chamadas, ordem_do_dia, convocante, status')
        .eq('id', String(body.assembleiaId || '')).maybeSingle()
      if (!a) return json({ error: 'Assembleia não encontrada ou sem permissão.' }, 403)
      if (a.status === 'encerrada') return json({ error: 'A assembleia já foi encerrada.' }, 400)
      const RESEND = Deno.env.get('RESEND_API_KEY')
      if (!RESEND) return json({ error: 'Envio de e-mail não configurado.' }, 500)
      const { data: cli } = await admin.from('clients').select('name').eq('client_id', a.client_id).maybeSingle()
      const clientName = cli?.name || a.client_id
      const { data: ps } = await admin.from('participantes_base').select('id, nome, email')
        .eq('client_id', a.client_id).eq('grupo', a.grupo).eq('situacao', 'ativo').order('nome').limit(MAX_EDITAL + 1)
      if ((ps || []).length > MAX_EDITAL) return json({ error: `Base acima de ${MAX_EDITAL} participantes: fale com o suporte para o envio.` }, 400)
      const origin = safeAppOrigin(body.appOrigin)
      const exp = new Date(a.data + 'T23:59:59-03:00').getTime() + 30 * DAY
      const teste = body.teste === true
      const alvo = teste ? (ps || []).slice(0, 1) : (ps || [])
      if (!alvo.length) return json({ error: 'Nenhum participante ativo neste grupo.' }, 400)

      const chamadas = (Array.isArray(a.chamadas) ? a.chamadas : []).slice().sort((x: any, y: any) => x.n - y.n)
      const od = (Array.isArray(a.ordem_do_dia) ? a.ordem_do_dia : []).filter(Boolean)
      const html = (nome: string, link: string) => `
        <div style="font-family: sans-serif; max-width: 600px; margin: auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
          <div style="background: #0f172a; padding: 30px; text-align: center;">
            <img src="https://app.boardplan.com.br/boardplan-logo-email.png" style="height: 40px;" />
          </div>
          <div style="padding: 36px; color: #1e293b;">
            ${teste ? '<p style="background:#fef3c7;color:#92400e;padding:10px;border-radius:8px;font-size:12px;"><b>E-MAIL DE TESTE</b> — é assim que cada participante recebe. O link abaixo é o de ' + esc(nome) + '.</p>' : ''}
            <p style="font-size: 11px; color: #b45309; font-weight: bold; text-transform: uppercase; letter-spacing: 1px; margin: 0;">Edital de convocação</p>
            <h2 style="color: #0f172a; font-style: italic; margin: 6px 0 4px;">${esc(tipoExtenso(a))}</h2>
            <p style="font-size: 14px; margin: 0 0 18px; color: #475569;">${esc(clientName)}</p>
            <p style="font-size: 14px;">Prezado(a) <b>${esc(nome)}</b>, você está convocado(a) para a ${esc(tipoExtenso(a))}${a.convocante ? ', por ' + esc(a.convocante) : ''}.</p>
            <div style="background: #f8fafc; padding: 15px; border-radius: 8px; margin: 18px 0; font-size: 14px;">
              <b>${esc(dataExtenso(a.data))}</b>${a.local ? '<br/>' + esc(a.local) : ''}${a.link_online ? '<br/><span style="color:#64748b">Participação também a distância</span>' : ''}
              <ul style="margin: 10px 0 0; padding-left: 18px; color: #475569;">
                ${chamadas.map((c: any) => `<li>${esc(c.n)}ª convocação às ${esc(c.hora)} — ${esc(regraTxt(c))}</li>`).join('')}
              </ul>
            </div>
            ${od.length ? `<p style="font-size: 12px; font-weight: bold; text-transform: uppercase; color: #64748b;">Ordem do dia</p><ol style="font-size: 14px; padding-left: 20px;">${od.map((t: any) => `<li style="margin-bottom:4px">${esc(t)}</li>`).join('')}</ol>` : ''}
            <div style="text-align: center; margin: 30px 0 10px;">
              <a href="${esc(link)}" style="background: #b45309; color: white; padding: 14px 26px; text-decoration: none; border-radius: 8px; font-weight: bold; font-size: 14px; display: inline-block;">Meu link pessoal: presença e voto</a>
            </div>
            <p style="text-align: center; font-size: 11px; color: #94a3b8;">Este link é pessoal e intransferível. No dia, use-o para registrar presença (no local ou a distância) e votar pelo celular. Não encaminhe este e-mail.</p>
          </div>
        </div>`

      const subject = umaLinha(`CONVOCAÇÃO: ${tipoExtenso(a)} — ${clientName}`).slice(0, 180)
      const msgs: any[] = []
      let semEmail = 0
      for (const p of alvo) {
        const to = teste ? caller.email : p.email
        if (!emailEntregavel(to)) { semEmail++; continue }
        const t = await signToken({ k: 'assembleia', a: a.id, p: p.id, exp })
        msgs.push({ from: 'Governança Boardplan <governanca@boardplan.com.br>', to: [String(to).trim()], reply_to: caller.email, subject, html: html(p.nome, `${origin}/?assembleia=${encodeURIComponent(t)}`) })
      }
      let enviados = 0, falhas = 0
      for (let i = 0; i < msgs.length; i += 100) {
        const lote = msgs.slice(i, i + 100)
        const r = await fetch('https://api.resend.com/emails/batch', {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${RESEND}` }, body: JSON.stringify(lote),
        })
        if (r.ok) enviados += lote.length; else { falhas += lote.length; console.error('resend batch', r.status, await r.text()) }
        if (i + 100 < msgs.length) await sleep(600)
      }
      if (!teste && enviados > 0) {
        await userClient.from('assembleias').update({ edital_enviado_em: new Date().toISOString(), edital_enviados: enviados }).eq('id', a.id)
      }
      return json({ ok: true, teste, enviados, falhas, sem_email: semEmail, total: alvo.length })
    }

    // ── Participante: token pessoal ──
    const tk = await verifyToken(String(body.token || ''))
    if (!tk || tk.k !== 'assembleia' || !tk.a || !tk.p) return json({ error: 'Link inválido ou expirado.' }, 401)

    const { data: a } = await admin.from('assembleias')
      .select('id, client_id, titulo, tipo, grupo, data, local, link_online, status, chamadas, ordem_do_dia').eq('id', tk.a).maybeSingle()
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
      assembleia: { titulo: a.titulo, tipo: a.tipo, data: a.data, local: a.local, link_online: a.link_online, status: a.status, ordem_do_dia: Array.isArray(a.ordem_do_dia) ? a.ordem_do_dia : [] },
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
