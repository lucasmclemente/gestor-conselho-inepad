import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import { verifyToken } from "../_shared/votetoken.ts"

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

// Impedidos (conflito de interesses) ficam fora dos votantes elegíveis
const impedidosDe = (d: any): Record<string, any> => (d && typeof d.impedidos === 'object' && d.impedidos) || {}

function deliberationApproved(d: any): boolean {
  const imp = impedidosDe(d)
  const voters: string[] = (d.voters || []).filter((v: string) => !imp[v])
  const votes: Record<string, string> = d.votes || {}
  const favor = voters.filter((v) => votes[v] === 'Favor').length
  const contra = voters.filter((v) => votes[v] === 'Contra').length
  const voted = voters.filter((v) => votes[v]).length
  const allVoted = voters.length > 0 && voted === voters.length
  return allVoted && favor > contra
}

serve(async (req) => {
  const cors = getCorsHeaders(req)
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const json = (b: object, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
  if (req.method !== 'POST') return json({ error: 'Method Not Allowed' }, 405)

  const SECRET = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', SECRET, { auth: { autoRefreshToken: false, persistSession: false } })

  try {
    const { token, action, choice, justification, motivo } = await req.json()
    const payload = await verifyToken(token || '')
    if (!payload) return json({ error: 'Link inválido ou expirado.' }, 401)

    const { data: meeting } = await admin.from('meetings').select('id, client_id, status, deliberacoes, acoes').eq('id', payload.m).maybeSingle()
    if (!meeting) return json({ error: 'Deliberação não encontrada.' }, 404)
    const delibs = [...(meeting.deliberacoes || [])]
    const idx = (payload.d != null) ? delibs.findIndex((x: any) => x.id === payload.d) : payload.di
    const delib = (idx >= 0 && idx < delibs.length) ? delibs[idx] : null
    if (!delib) return json({ error: 'Deliberação não encontrada.' }, 404)

    if (action === 'info') {
      const im = impedidosDe(delib)[payload.v]
      return json({ ok: true, title: delib.title, voter: payload.v, currentVote: (delib.votes || {})[payload.v] || null, currentNote: (delib.voteNotes || {})[payload.v] || '', impedimento: im ? { motivo: im.motivo || '', via: im.via || '' } : null })
    }

    // Conflito de interesses: o votante declara (ou retira) impedimento pelo link do e-mail
    if (action === 'impedimento' || action === 'retirar_impedimento') {
      if (meeting.status === 'Concluída') return json({ error: 'Esta reunião já foi concluída.' }, 403)
      if (!(delib.voters || []).includes(payload.v)) return json({ error: 'Você não está na lista de votantes desta deliberação.' }, 403)
      const imp = { ...impedidosDe(delib) }
      let updatedDelib: any
      if (action === 'impedimento') {
        const m = typeof motivo === 'string' ? motivo.trim().slice(0, 500) : ''
        if (!m) return json({ error: 'Informe o motivo do impedimento.' }, 400)
        imp[payload.v] = { motivo: m, declaradoEm: new Date().toISOString(), via: 'email' }
        const votes = { ...(delib.votes || {}) }; delete votes[payload.v]
        const voteNotes = { ...(delib.voteNotes || {}) }; delete voteNotes[payload.v]
        updatedDelib = { ...delib, impedidos: imp, votes, voteNotes }
      } else {
        if (!imp[payload.v]) return json({ error: 'Não há impedimento declarado.' }, 400)
        if (imp[payload.v]?.via === 'secretaria') return json({ error: 'Este impedimento foi registrado pela secretaria; peça a ela para retirá-lo.' }, 403)
        delete imp[payload.v]
        updatedDelib = { ...delib, impedidos: imp }
      }
      let acoes = meeting.acoes || []
      const wasGenerated = !!updatedDelib.actionGenerated
      if (deliberationApproved(updatedDelib) && !wasGenerated) {
        updatedDelib = { ...updatedDelib, actionGenerated: true }
        acoes = [...acoes, {
          id: Date.now(), title: updatedDelib.title, resps: [], resp: '', date: '',
          obs: `Gerada automaticamente a partir da deliberação aprovada em ${new Date().toLocaleDateString('pt-BR')}.`,
          status: 'Pendente', priority: 'Média', fromDeliberation: true,
        }]
      }
      delibs[idx] = updatedDelib
      const upd: any = updatedDelib.actionGenerated && !wasGenerated ? { deliberacoes: delibs, acoes } : { deliberacoes: delibs }
      const { error } = await admin.from('meetings').update(upd).eq('id', meeting.id)
      if (error) return json({ error: 'Erro ao registrar.' }, 400)
      try { await admin.from('audit_logs').insert([{ username: payload.v, action: 'Conflito de interesses (e-mail)', details: `${action === 'impedimento' ? 'Impedimento declarado' : 'Impedimento retirado'} em: ${delib.title}`, client_id: meeting.client_id }]) } catch (_) { /* silencioso */ }
      return json({ ok: true, title: delib.title, impedimento: action === 'impedimento' })
    }

    if (action === 'cast') {
      // Trava de encerramento: reunião concluída não aceita mais votos
      if (meeting.status === 'Concluída') return json({ error: 'Votação encerrada — esta reunião já foi concluída.' }, 403)
      if (!['Favor', 'Contra', 'Abstenção'].includes(choice)) return json({ error: 'Opção inválida.' }, 400)
      if (!(delib.voters || []).includes(payload.v)) return json({ error: 'Você não está na lista de votantes desta deliberação.' }, 403)
      if (impedidosDe(delib)[payload.v]) return json({ error: 'Você declarou impedimento (conflito de interesses) nesta deliberação e não pode votar.' }, 403)
      const votes = { ...(delib.votes || {}), [payload.v]: choice }
      // Justificativa opcional do voto (por votante)
      const just = typeof justification === 'string' ? justification.trim().slice(0, 1000) : ''
      const voteNotes = { ...(delib.voteNotes || {}) }
      if (just) voteNotes[payload.v] = just; else delete voteNotes[payload.v]
      let updatedDelib: any = { ...delib, votes, voteNotes }
      let acoes = meeting.acoes || []
      const wasGenerated = !!updatedDelib.actionGenerated
      if (deliberationApproved(updatedDelib) && !wasGenerated) {
        updatedDelib = { ...updatedDelib, actionGenerated: true }
        acoes = [...acoes, {
          id: Date.now(), title: updatedDelib.title, resps: [], resp: '', date: '',
          obs: `Gerada automaticamente a partir da deliberação aprovada em ${new Date().toLocaleDateString('pt-BR')}.`,
          status: 'Pendente', priority: 'Média', fromDeliberation: true,
        }]
      }
      delibs[idx] = updatedDelib
      const upd: any = updatedDelib.actionGenerated && !wasGenerated ? { deliberacoes: delibs, acoes } : { deliberacoes: delibs }
      const { error } = await admin.from('meetings').update(upd).eq('id', meeting.id)
      if (error) return json({ error: 'Erro ao registrar o voto.' }, 400)
      try { await admin.from('audit_logs').insert([{ username: payload.v, action: 'Votação (e-mail)', details: `Voto "${choice}" em: ${delib.title}`, client_id: meeting.client_id }]) } catch (_) { /* silencioso */ }
      return json({ ok: true, choice, title: delib.title })
    }

    return json({ error: 'Ação inválida.' }, 400)
  } catch (e: any) {
    return json({ error: e.message }, 400)
  }
})
