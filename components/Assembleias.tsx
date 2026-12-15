import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { supabase } from '../services/supabaseClient';
import { segmentTerms } from '../services/segmentTerms';

// F3 — Assembleia e colegiados ampliados (NÚCLEO AO VIVO).
// Base de participantes sem login · assembleias · credenciamento (secretaria, no local, online) ·
// quórum ao vivo por chamada (com modo telão) · votações abertas/secretas · links pessoais.

type Chamada = { n: number; hora: string; tipo: 'pct' | 'min'; valor: number };

const maskDoc = (d?: string | null) => {
  if (!d) return '—';
  const s = String(d).replace(/\D/g, '');
  if (s.length < 5) return '•••';
  return `•••.${s.slice(3, 6)}.${s.slice(6, 9) || '•••'}-••`;
};
const fmtData = (s?: string) => (s ? new Date(s + 'T00:00:00').toLocaleDateString('pt-BR') : '');
const somaHora = (h: string, horas: number) => {
  const [hh, mm] = (h || '08:00').split(':').map(Number);
  return `${String((hh + horas) % 24).padStart(2, '0')}:${String(mm || 0).padStart(2, '0')}`;
};
// "metade + 1" (valor entre 50 e 51, ex.: 50,01) é calculado exato: floor(aptos/2)+1, em qualquer tamanho de base
export const necessarios = (c: Chamada, aptos: number) => c.tipo === 'min' ? c.valor
  : (c.valor > 50 && c.valor < 51) ? Math.floor(aptos / 2) + 1
  : Math.ceil((c.valor / 100) * aptos - 1e-9);
const textoRegra = (c: Chamada) => c.tipo === 'min' ? `mínimo de ${c.valor} presentes` : c.valor > 50 && c.valor < 51 ? 'metade + 1' : Math.abs(c.valor - 66.67) < 0.01 ? '2/3' : `${c.valor}%`;
const OPCOES_PADRAO = ['Aprovar', 'Reprovar', 'Abster-se'];

function parseCsv(txt: string) {
  const lines = txt.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (!lines.length) return [];
  const sep = lines[0].includes(';') ? ';' : lines[0].includes('\t') ? '\t' : ',';
  const rows = lines.map(l => l.split(sep).map(c => c.trim().replace(/^"|"$/g, '')));
  if (/nome/i.test(rows[0][0] || '')) rows.shift();
  return rows.filter(r => r[0]).map(r => ({ nome: r[0], documento: r[1] || null, email: r[2] || null, telefone: r[3] || null }));
}

export const Assembleias: React.FC<{
  clientId: string; clientName: string; segment: any; comites: any[]; canEdit: boolean;
  addLog: (a: string, d: string) => void;
}> = ({ clientId, clientName, segment, comites, canEdit, addLog }) => {
  const terms = segmentTerms(segment);
  const grupoPadrao = terms.baseParticipantes || (comites.find((c: any) => c.tipo === 'colegiado')?.nome) || 'Membros';
  const [tab, setTab] = useState<'assembleias' | 'base'>('assembleias');
  const [lista, setLista] = useState<any[]>([]);
  const [sel, setSel] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);

  const loadLista = async () => {
    const { data } = await supabase.from('assembleias').select('*').eq('client_id', clientId).order('data', { ascending: false });
    setLista(data || []); setLoading(false);
    if (sel) setSel((data || []).find((a: any) => a.id === sel.id) || null);
  };
  useEffect(() => { setSel(null); setLoading(true); loadLista(); }, [clientId]);

  if (sel) return <AssembleiaDetalhe a={sel} clientId={clientId} canEdit={canEdit} addLog={addLog} onBack={() => { setSel(null); loadLista(); }} onChange={loadLista} />;

  return (
    <div className="space-y-6 animate-in fade-in">
      <div>
        <h1 className="text-2xl font-bold text-slate-800 tracking-tight italic uppercase">Assembleias</h1>
        <p className="text-xs text-slate-500 mt-1">{clientName} · {terms.orgaoMaximo} e colegiados ampliados — credenciamento, quórum e votação pelo celular.</p>
      </div>
      <div className="flex gap-2">
        {(['assembleias', 'base'] as const).map(t => (
          <button key={t} onClick={() => setTab(t)} className={`px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-widest ${tab === t ? 'bg-slate-900 text-amber-500' : 'bg-white border border-slate-200 text-slate-600'}`}>
            {t === 'assembleias' ? 'Assembleias' : 'Base de participantes'}
          </button>
        ))}
      </div>
      {tab === 'base'
        ? <BaseParticipantes clientId={clientId} grupoPadrao={grupoPadrao} comites={comites} canEdit={canEdit} addLog={addLog} />
        : (
          <>
            {canEdit && <NovaAssembleia clientId={clientId} terms={terms} grupoPadrao={grupoPadrao} comites={comites} addLog={addLog} onCreated={loadLista} />}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
              {loading ? <p className="p-6 text-sm text-slate-400">Carregando…</p> : lista.length === 0 ? (
                <p className="p-6 text-sm text-slate-500">Nenhuma assembleia ainda. Cadastre a base de participantes e crie a primeira acima.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {lista.map(a => (
                    <li key={a.id}>
                      <button onClick={() => setSel(a)} className="w-full text-left p-4 hover:bg-slate-50 flex items-center gap-4">
                        <div className="w-14 text-center"><p className="text-lg font-bold text-slate-800">{fmtData(a.data).slice(0, 5)}</p><p className="text-[10px] text-slate-400">{a.data?.slice(0, 4)}</p></div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-bold text-slate-800 truncate">{a.titulo}</p>
                          <p className="text-xs text-slate-500">{a.tipo === 'colegiado' ? 'Colegiado' : a.tipo} · {a.grupo}{a.local ? ` · ${a.local}` : ''}</p>
                        </div>
                        <StatusChip s={a.status} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
    </div>
  );
};

const StatusChip: React.FC<{ s: string }> = ({ s }) => (
  <span className={`text-[10px] font-bold uppercase tracking-widest px-2 py-1 rounded ${s === 'aberta' ? 'bg-emerald-100 text-emerald-700' : s === 'encerrada' ? 'bg-slate-100 text-slate-500' : 'bg-amber-100 text-amber-700'}`}>
    {s === 'aberta' ? 'Em andamento' : s === 'encerrada' ? 'Encerrada' : 'Convocada'}
  </span>
);

// ───────────────────────────── Nova assembleia ─────────────────────────────
const NovaAssembleia: React.FC<any> = ({ clientId, terms, grupoPadrao, comites, addLog, onCreated }) => {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<any>({ titulo: '', tipo: terms.segment === 'fundacao' ? 'colegiado' : 'AGO', grupo: grupoPadrao, data: '', hora: '08:00', local: '', link_online: '' });
  const [grupos, setGrupos] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!open) return;
    supabase.from('participantes_base').select('grupo').eq('client_id', clientId).limit(5000)
      .then(({ data }) => setGrupos([...new Set([grupoPadrao, ...(data || []).map((r: any) => r.grupo)])]));
  }, [open, clientId]);

  const criar = async () => {
    if (!f.titulo.trim() || !f.data) { alert('Informe o título e a data.'); return; }
    setSaving(true);
    // Chamadas: das regras do órgão (colegiado) ou do órgão principal (assembleia geral)
    const orgaoKey = comites.find((c: any) => c.nome === f.grupo)?.id;
    const keys = orgaoKey ? [String(orgaoKey), 'principal'] : ['principal'];
    const { data: rs } = await supabase.from('orgao_regras').select('*').eq('client_id', clientId).in('orgao_key', keys);
    const r = (rs || []).find((x: any) => x.orgao_key === keys[0] && (x.quorum_1a_pct || x.quorum_2a_pct || x.quorum_3a_min))
      || (rs || []).find((x: any) => x.quorum_1a_pct || x.quorum_2a_pct || x.quorum_3a_min) || {};
    const chamadas: Chamada[] = [];
    if (r.quorum_1a_pct) chamadas.push({ n: 1, hora: f.hora, tipo: 'pct', valor: Number(r.quorum_1a_pct) });
    if (r.quorum_2a_pct) chamadas.push({ n: chamadas.length + 1, hora: somaHora(f.hora, chamadas.length), tipo: 'pct', valor: Number(r.quorum_2a_pct) });
    if (r.quorum_3a_min) chamadas.push({ n: chamadas.length + 1, hora: somaHora(f.hora, chamadas.length), tipo: 'min', valor: Number(r.quorum_3a_min) });
    if (!chamadas.length) chamadas.push({ n: 1, hora: f.hora, tipo: 'pct', valor: 50.01 });
    const { error } = await supabase.from('assembleias').insert({
      client_id: clientId, titulo: f.titulo.trim(), tipo: f.tipo, grupo: f.grupo, data: f.data,
      local: f.local || null, link_online: f.link_online || null, chamadas,
    });
    setSaving(false);
    if (error) { alert('Erro ao criar: ' + error.message); return; }
    addLog('Assembleia', `Criou a assembleia "${f.titulo}" (${fmtData(f.data)})`);
    setOpen(false); setF({ ...f, titulo: '', data: '' }); onCreated();
  };

  if (!open) return <button onClick={() => setOpen(true)} className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold uppercase tracking-widest px-4 py-2 rounded-lg">+ Nova assembleia</button>;
  const inp = 'w-full border border-slate-200 rounded-lg px-3 py-2 text-sm';
  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-3">
      <p className="text-xs font-bold uppercase tracking-widest text-slate-500">Nova assembleia</p>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <input className={inp + ' md:col-span-2'} placeholder="Título (ex.: Assembleia Geral Ordinária 2027)" value={f.titulo} onChange={e => setF({ ...f, titulo: e.target.value })} />
        <select className={inp} value={f.tipo} onChange={e => setF({ ...f, tipo: e.target.value })}>
          <option value="AGO">AGO — Ordinária</option><option value="AGE">AGE — Extraordinária</option>
          <option value="colegiado">Reunião de colegiado</option><option value="outra">Outra</option>
        </select>
        <select className={inp} value={f.grupo} onChange={e => setF({ ...f, grupo: e.target.value })}>
          {grupos.map(g => <option key={g} value={g}>{g}</option>)}
        </select>
        <input type="date" className={inp} value={f.data} onChange={e => setF({ ...f, data: e.target.value })} />
        <input type="time" className={inp} value={f.hora} onChange={e => setF({ ...f, hora: e.target.value })} title="Horário da 1ª chamada" />
        <input className={inp + ' md:col-span-2'} placeholder="Local" value={f.local} onChange={e => setF({ ...f, local: e.target.value })} />
        <input className={inp} placeholder="Link da transmissão (opcional)" value={f.link_online} onChange={e => setF({ ...f, link_online: e.target.value })} />
      </div>
      <p className="text-[11px] text-slate-500">O quórum de cada chamada vem das regras do órgão (menu Órgãos → Regras). Os participantes são os do grupo escolhido, na Base de participantes.</p>
      <div className="flex gap-2">
        <button disabled={saving} onClick={criar} className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold uppercase tracking-widest px-4 py-2 rounded-lg disabled:opacity-50">Criar</button>
        <button onClick={() => setOpen(false)} className="text-xs font-bold uppercase tracking-widest px-4 py-2 rounded-lg border border-slate-200 text-slate-600">Cancelar</button>
      </div>
    </div>
  );
};

// ───────────────────────────── Base de participantes ─────────────────────────────
const BaseParticipantes: React.FC<any> = ({ clientId, grupoPadrao, comites, canEdit, addLog }) => {
  const [grupo, setGrupo] = useState(grupoPadrao);
  const [grupos, setGrupos] = useState<string[]>([grupoPadrao]);
  const [rows, setRows] = useState<any[]>([]);
  const [busca, setBusca] = useState('');
  const [csv, setCsv] = useState('');
  const [novo, setNovo] = useState({ nome: '', documento: '', email: '' });
  const [msg, setMsg] = useState('');

  const load = async () => {
    const [{ data }, { data: gs }] = await Promise.all([
      supabase.from('participantes_base').select('*').eq('client_id', clientId).eq('grupo', grupo).order('nome').limit(10000),
      supabase.from('participantes_base').select('grupo').eq('client_id', clientId).limit(10000),
    ]);
    setRows(data || []);
    setGrupos([...new Set([grupoPadrao, ...comites.filter((c: any) => c.tipo === 'colegiado').map((c: any) => c.nome), ...(gs || []).map((r: any) => r.grupo)])]);
  };
  useEffect(() => { load(); }, [clientId, grupo]);

  const inserir = async (lista: { nome: string; documento?: string | null; email?: string | null; telefone?: string | null }[]) => {
    const docs = new Set(rows.map(r => (r.documento || '').replace(/\D/g, '')).filter(Boolean));
    const nomes = new Set(rows.map(r => r.nome.trim().toLowerCase()));
    const novos = lista.filter(p => {
      const d = (p.documento || '').replace(/\D/g, '');
      return d ? !docs.has(d) : !nomes.has(p.nome.trim().toLowerCase());
    }).map(p => ({ client_id: clientId, grupo, nome: p.nome.trim(), documento: p.documento || null, email: p.email || null, telefone: p.telefone || null }));
    for (let i = 0; i < novos.length; i += 500) {
      const { error } = await supabase.from('participantes_base').insert(novos.slice(i, i + 500));
      if (error) { alert('Erro ao importar: ' + error.message); break; }
    }
    setMsg(`${novos.length} incluído(s); ${lista.length - novos.length} já estavam na base.`);
    if (novos.length) addLog('Assembleia', `Incluiu ${novos.length} participante(s) no grupo "${grupo}"`);
    load();
  };

  const importarOrgao = async (orgaoKey: string) => {
    const { data } = await supabase.from('orgao_mandatos').select('nome, member_id, inicio').eq('client_id', clientId).eq('orgao_key', orgaoKey).eq('status', 'vigente');
    const hoje = new Date().toLocaleDateString('sv-SE');
    await inserir((data || []).filter((m: any) => m.inicio <= hoje).map((m: any) => ({ nome: m.nome })));
  };

  const toggle = async (r: any, campo: 'apto_votar' | 'situacao') => {
    const patch = campo === 'apto_votar' ? { apto_votar: !r.apto_votar } : { situacao: r.situacao === 'ativo' ? 'desligado' : 'ativo' };
    await supabase.from('participantes_base').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', r.id);
    load();
  };

  const filtrados = rows.filter(r => !busca || r.nome.toLowerCase().includes(busca.toLowerCase()) || (r.documento || '').includes(busca));
  const aptos = rows.filter(r => r.situacao === 'ativo' && r.apto_votar).length;
  const inp = 'border border-slate-200 rounded-lg px-3 py-2 text-sm';
  const colegiadoKey = comites.find((c: any) => c.nome === grupo)?.id;

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 flex flex-wrap items-center gap-3">
        <span className="text-xs font-bold uppercase tracking-widest text-slate-500">Grupo</span>
        <select className={inp} value={grupo} onChange={e => setGrupo(e.target.value)}>{grupos.map(g => <option key={g}>{g}</option>)}</select>
        {canEdit && <button onClick={() => { const g = prompt('Nome do novo grupo (ex.: Delegados, Associados):'); if (g?.trim()) { setGrupos(x => [...new Set([...x, g.trim()])]); setGrupo(g.trim()); } }} className="text-xs font-bold text-amber-700">+ novo grupo</button>}
        <span className="ml-auto text-xs text-slate-500"><b className="text-slate-800">{rows.length}</b> cadastrados · <b className="text-slate-800">{aptos}</b> aptos a votar</span>
      </div>

      {canEdit && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-2">
            <p className="text-xs font-bold uppercase tracking-widest text-slate-500">Importar lista (CSV ou colar da planilha)</p>
            <p className="text-[11px] text-slate-500">Uma pessoa por linha: <b>nome; CPF ou matrícula; e-mail; telefone</b>. Quem já está na base (mesmo documento, ou mesmo nome sem documento) é ignorado.</p>
            <textarea className="w-full border border-slate-200 rounded-lg p-2 text-xs font-mono h-28" value={csv} onChange={e => setCsv(e.target.value)} placeholder={'Ana Souza; 123.456.789-00; ana@email.com; (35) 99999-0000'} />
            <div className="flex gap-2 items-center">
              <input type="file" accept=".csv,.txt" className="text-xs" onChange={async e => { const f = e.target.files?.[0]; if (f) setCsv(await f.text()); }} />
              <button disabled={!csv.trim()} onClick={() => { inserir(parseCsv(csv)); setCsv(''); }} className="ml-auto bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold uppercase tracking-widest px-4 py-2 rounded-lg disabled:opacity-40">Importar</button>
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-2">
            <p className="text-xs font-bold uppercase tracking-widest text-slate-500">Incluir uma pessoa</p>
            <input className={inp + ' w-full'} placeholder="Nome" value={novo.nome} onChange={e => setNovo({ ...novo, nome: e.target.value })} />
            <div className="flex gap-2">
              <input className={inp + ' flex-1'} placeholder="CPF ou matrícula" value={novo.documento} onChange={e => setNovo({ ...novo, documento: e.target.value })} />
              <input className={inp + ' flex-1'} placeholder="E-mail" value={novo.email} onChange={e => setNovo({ ...novo, email: e.target.value })} />
            </div>
            <div className="flex gap-2 items-center">
              <button disabled={!novo.nome.trim()} onClick={() => { inserir([novo]); setNovo({ nome: '', documento: '', email: '' }); }} className="bg-slate-900 text-amber-500 text-xs font-bold uppercase tracking-widest px-4 py-2 rounded-lg disabled:opacity-40">Incluir</button>
              {colegiadoKey && <button onClick={() => importarOrgao(String(colegiadoKey))} className="ml-auto text-xs font-bold text-amber-700">Trazer a composição atual de "{grupo}"</button>}
            </div>
          </div>
        </div>
      )}
      {msg && <p className="text-xs text-emerald-700 font-bold">{msg}</p>}

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
        <div className="p-4 border-b border-slate-100"><input className={inp + ' w-full'} placeholder="Buscar por nome ou documento" value={busca} onChange={e => setBusca(e.target.value)} /></div>
        <table className="w-full text-sm">
          <thead><tr className="text-[10px] uppercase tracking-widest text-slate-400 text-left"><th className="p-3">Nome</th><th className="p-3">Documento</th><th className="p-3">E-mail</th><th className="p-3">Situação</th><th className="p-3">Vota</th></tr></thead>
          <tbody>
            {filtrados.slice(0, 300).map(r => (
              <tr key={r.id} className="border-t border-slate-100">
                <td className="p-3 font-bold text-slate-800">{r.nome}</td>
                <td className="p-3 text-slate-500 font-mono text-xs">{maskDoc(r.documento)}</td>
                <td className="p-3 text-slate-500 text-xs">{r.email || <span className="text-amber-600">sem e-mail</span>}</td>
                <td className="p-3"><button disabled={!canEdit} onClick={() => toggle(r, 'situacao')} className={`text-[10px] font-bold uppercase px-2 py-1 rounded ${r.situacao === 'ativo' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'}`}>{r.situacao}</button></td>
                <td className="p-3"><button disabled={!canEdit} onClick={() => toggle(r, 'apto_votar')} className={`text-[10px] font-bold uppercase px-2 py-1 rounded ${r.apto_votar ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>{r.apto_votar ? 'apto' : 'não apto'}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtrados.length > 300 && <p className="p-3 text-xs text-slate-400">Mostrando 300 de {filtrados.length}. Use a busca.</p>}
        {rows.length === 0 && <p className="p-6 text-sm text-slate-500">Nenhum participante neste grupo ainda.</p>}
      </div>
    </div>
  );
};

// ───────────────────────────── Detalhe da assembleia ─────────────────────────────
const AssembleiaDetalhe: React.FC<any> = ({ a, clientId, canEdit, addLog, onBack, onChange }) => {
  const [parts, setParts] = useState<any[]>([]);
  const [pres, setPres] = useState<any[]>([]);
  const [vots, setVots] = useState<any[]>([]);
  const [abertos, setAbertos] = useState<any[]>([]);
  const [votou, setVotou] = useState<any[]>([]);
  const [secretos, setSecretos] = useState<any[]>([]);
  const [aba, setAba] = useState<'painel' | 'credenciamento' | 'votacoes' | 'links'>('painel');
  const [telao, setTelao] = useState(false);

  const load = async () => {
    const [{ data: p }, { data: pr }, { data: v }] = await Promise.all([
      supabase.from('participantes_base').select('id, nome, documento, email, situacao, apto_votar').eq('client_id', clientId).eq('grupo', a.grupo).order('nome').limit(10000),
      supabase.from('assembleia_presencas').select('participante_id, via, checkin_em').eq('assembleia_id', a.id).limit(10000),
      supabase.from('assembleia_votacoes').select('*').eq('assembleia_id', a.id).order('ordem').order('created_at'),
    ]);
    setParts(p || []); setPres(pr || []); setVots(v || []);
    const ids = (v || []).map((x: any) => x.id);
    if (ids.length) {
      const [{ data: ab }, { data: vt }, { data: sc }] = await Promise.all([
        supabase.from('assembleia_votos_abertos').select('votacao_id, participante_id, opcao').in('votacao_id', ids).limit(20000),
        supabase.from('assembleia_votou').select('votacao_id').in('votacao_id', ids).limit(20000),
        supabase.from('assembleia_votos_secretos').select('votacao_id, opcao').in('votacao_id', (v || []).filter((x: any) => x.status === 'encerrada').map((x: any) => x.id)).limit(20000),
      ]);
      setAbertos(ab || []); setVotou(vt || []); setSecretos(sc || []);
    } else { setAbertos([]); setVotou([]); setSecretos([]); }
  };
  useEffect(() => { load(); }, [a.id]);
  useEffect(() => {
    if (a.status !== 'aberta') return;
    const t = setInterval(load, 4000); return () => clearInterval(t);
  }, [a.id, a.status]);

  const aptosSet = useMemo(() => new Set(parts.filter(p => p.situacao === 'ativo' && p.apto_votar).map(p => p.id)), [parts]);
  const presentesAptos = pres.filter(p => aptosSet.has(p.participante_id));
  const porVia = (via: string) => presentesAptos.filter(p => p.via === via).length;
  const chamadas: Chamada[] = Array.isArray(a.chamadas) ? a.chamadas : [];
  const agora = new Date();
  const horaAgora = `${String(agora.getHours()).padStart(2, '0')}:${String(agora.getMinutes()).padStart(2, '0')}`;
  const ehHoje = a.data === new Date().toLocaleDateString('sv-SE');
  const chamadaAtual = [...chamadas].reverse().find(c => !ehHoje || c.hora <= horaAgora) || chamadas[0];
  const atingida = chamadas.find(c => presentesAptos.length >= necessarios(c, aptosSet.size) && (!ehHoje || c.hora <= horaAgora));

  const setStatus = async (status: string) => {
    if (status === 'encerrada' && !confirm('Encerrar a assembleia? O credenciamento e as votações serão fechados.')) return;
    const patch: any = { status };
    if (status === 'aberta') patch.aberta_em = new Date().toISOString();
    if (status === 'encerrada') {
      patch.encerrada_em = new Date().toISOString();
      await supabase.from('assembleia_votacoes').update({ status: 'encerrada', encerrada_em: new Date().toISOString() }).eq('assembleia_id', a.id).eq('status', 'aberta');
    }
    const { error } = await supabase.from('assembleias').update(patch).eq('id', a.id);
    if (error) { alert(error.message); return; }
    addLog('Assembleia', `${status === 'aberta' ? 'Abriu' : status === 'encerrada' ? 'Encerrou' : 'Alterou'} a assembleia "${a.titulo}"`);
    onChange();
  };

  const resultado = (v: any) => {
    const m: Record<string, number> = {};
    const fonte = v.tipo === 'aberta' ? abertos.filter(x => x.votacao_id === v.id) : (v.status === 'encerrada' ? secretos.filter(x => x.votacao_id === v.id) : []);
    for (const x of fonte) m[x.opcao] = (m[x.opcao] || 0) + 1;
    const votantes = v.tipo === 'aberta' ? abertos.filter(x => x.votacao_id === v.id).length : votou.filter(x => x.votacao_id === v.id).length;
    return { m, votantes };
  };

  const quorumBox = (grande = false) => (
    <div className={grande ? 'space-y-10' : 'space-y-4'}>
      <div className={`grid ${grande ? 'grid-cols-3 gap-8' : 'grid-cols-2 md:grid-cols-4 gap-3'}`}>
        <Num label="Presentes aptos" v={presentesAptos.length} grande={grande} destaque />
        <Num label="Aptos a votar" v={aptosSet.size} grande={grande} />
        {!grande && <Num label="No local / secretaria" v={porVia('local') + porVia('secretaria')} grande={grande} />}
        <Num label="A distância" v={porVia('online')} grande={grande} />
      </div>
      <div className={`grid ${grande ? 'grid-cols-3 gap-6' : 'grid-cols-1 md:grid-cols-3 gap-3'}`}>
        {chamadas.map(c => {
          const nec = necessarios(c, aptosSet.size);
          const ok = presentesAptos.length >= nec;
          const vigente = chamadaAtual?.n === c.n && a.status === 'aberta';
          return (
            <div key={c.n} className={`rounded-xl border p-4 ${ok ? 'border-emerald-300 bg-emerald-50' : vigente ? 'border-amber-300 bg-amber-50' : 'border-slate-200 bg-white'} ${grande ? 'p-8' : ''}`}>
              <p className={`font-bold uppercase tracking-widest text-slate-500 ${grande ? 'text-lg' : 'text-[10px]'}`}>{c.n}ª chamada · {c.hora}</p>
              <p className={`font-bold text-slate-800 ${grande ? 'text-4xl mt-2' : 'text-lg'}`}>{presentesAptos.length} / {nec}</p>
              <p className={`text-slate-500 ${grande ? 'text-lg' : 'text-xs'}`}>{textoRegra(c)}</p>
              <p className={`font-bold mt-1 ${ok ? 'text-emerald-700' : 'text-slate-400'} ${grande ? 'text-xl' : 'text-xs'}`}>{ok ? '✓ quórum atingido' : `faltam ${nec - presentesAptos.length}`}</p>
            </div>
          );
        })}
      </div>
      {a.status === 'aberta' && (
        <p className={`font-bold ${atingida ? 'text-emerald-700' : 'text-amber-700'} ${grande ? 'text-3xl text-center' : 'text-sm'}`}>
          {atingida ? `Quórum de instalação atingido na ${atingida.n}ª chamada.` : chamadaAtual ? `Aguardando quórum da ${chamadaAtual.n}ª chamada.` : 'Configure as chamadas nas regras do órgão.'}
        </p>
      )}
    </div>
  );

  const votAberta = vots.find(v => v.status === 'aberta');

  return (
    <div className="space-y-6 animate-in fade-in">
      <button onClick={onBack} className="text-xs font-bold uppercase tracking-widest text-slate-500">← Assembleias</button>
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 flex flex-wrap items-start gap-4">
        <div className="flex-1 min-w-[240px]">
          <p className="text-[10px] font-bold uppercase tracking-widest text-amber-600">{a.tipo === 'colegiado' ? 'Colegiado' : `Assembleia ${a.tipo}`} · {a.grupo}</p>
          <h1 className="text-xl font-bold italic text-slate-800">{a.titulo}</h1>
          <p className="text-xs text-slate-500">{fmtData(a.data)}{a.local ? ` · ${a.local}` : ''}{a.link_online ? ' · híbrida' : ''}</p>
        </div>
        <StatusChip s={a.status} />
        {canEdit && a.status === 'convocada' && <button onClick={() => setStatus('aberta')} className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold uppercase tracking-widest px-4 py-2 rounded-lg">Abrir assembleia</button>}
        {canEdit && a.status === 'aberta' && <button onClick={() => setStatus('encerrada')} className="bg-slate-900 text-amber-500 text-xs font-bold uppercase tracking-widest px-4 py-2 rounded-lg">Encerrar</button>}
        {canEdit && a.status === 'encerrada' && <button onClick={() => { if (confirm('Reabrir a assembleia?')) setStatus('aberta'); }} className="text-xs font-bold uppercase tracking-widest px-4 py-2 rounded-lg border border-slate-200 text-slate-600">Reabrir</button>}
        <button onClick={() => setTelao(true)} className="text-xs font-bold uppercase tracking-widest px-4 py-2 rounded-lg border border-slate-200 text-slate-600">Modo telão</button>
      </div>

      <div className="flex gap-2 flex-wrap">
        {([['painel', 'Quórum'], ['credenciamento', 'Credenciamento'], ['votacoes', 'Votações'], ['links', 'Links pessoais']] as const).map(([k, l]) => (
          <button key={k} onClick={() => setAba(k)} className={`px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-widest ${aba === k ? 'bg-slate-900 text-amber-500' : 'bg-white border border-slate-200 text-slate-600'}`}>{l}</button>
        ))}
      </div>

      {aba === 'painel' && <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">{quorumBox()}</div>}
      {aba === 'credenciamento' && <Credenciamento a={a} parts={parts} pres={pres} canEdit={canEdit} reload={load} />}
      {aba === 'votacoes' && <Votacoes a={a} vots={vots} parts={parts} abertos={abertos} resultado={resultado} presentes={presentesAptos.length} canEdit={canEdit} addLog={addLog} reload={load} />}
      {aba === 'links' && <Links a={a} />}

      {telao && (
        <div className="fixed inset-0 z-[100] bg-slate-50 overflow-auto p-12">
          <button onClick={() => setTelao(false)} className="absolute top-6 right-8 text-sm font-bold uppercase tracking-widest text-slate-500">Fechar ✕</button>
          <p className="text-lg font-bold uppercase tracking-widest text-amber-600">{a.tipo === 'colegiado' ? 'Colegiado' : `Assembleia ${a.tipo}`}</p>
          <h1 className="text-5xl font-bold italic text-slate-900 mb-10">{a.titulo}</h1>
          {votAberta ? (
            <div className="space-y-6">
              <p className="text-2xl font-bold uppercase tracking-widest text-amber-600">Votação em andamento {votAberta.tipo === 'secreta' ? '· voto secreto' : ''}</p>
              <p className="text-5xl font-bold text-slate-900">{votAberta.titulo}</p>
              <p className="text-4xl text-slate-700"><b>{resultado(votAberta).votantes}</b> de {presentesAptos.length} presentes já votaram</p>
              {votAberta.tipo === 'aberta' && (
                <div className="space-y-3">
                  {(votAberta.opcoes || []).map((o: string) => {
                    const n = resultado(votAberta).m[o] || 0; const tot = resultado(votAberta).votantes || 1;
                    return (<div key={o}><p className="text-2xl font-bold text-slate-800">{o} · {n}</p><div className="h-6 bg-slate-200 rounded"><div className="h-6 bg-amber-500 rounded" style={{ width: `${(n / tot) * 100}%` }} /></div></div>);
                  })}
                </div>
              )}
            </div>
          ) : quorumBox(true)}
        </div>
      )}
    </div>
  );
};

const Num: React.FC<{ label: string; v: number; grande?: boolean; destaque?: boolean }> = ({ label, v, grande, destaque }) => (
  <div className={`rounded-xl border ${destaque ? 'border-amber-300 bg-amber-50' : 'border-slate-200 bg-white'} ${grande ? 'p-8' : 'p-4'}`}>
    <p className={`font-bold uppercase tracking-widest text-slate-500 ${grande ? 'text-lg' : 'text-[10px]'}`}>{label}</p>
    <p className={`font-bold text-slate-800 ${grande ? 'text-7xl mt-2' : 'text-2xl'}`}>{v}</p>
  </div>
);

// ───────────────────────────── Credenciamento ─────────────────────────────
const Credenciamento: React.FC<any> = ({ a, parts, pres, canEdit, reload }) => {
  const [busca, setBusca] = useState('');
  const presMap = new Map(pres.map((p: any) => [p.participante_id, p]));
  const lista = parts.filter((p: any) => !busca || p.nome.toLowerCase().includes(busca.toLowerCase()) || (p.documento || '').replace(/\D/g, '').includes(busca.replace(/\D/g, '') || '~'));
  const registrar = async (p: any) => {
    const { error } = await supabase.from('assembleia_presencas').insert({ assembleia_id: a.id, participante_id: p.id, client_id: a.client_id, via: 'secretaria' });
    if (error) alert(error.message); reload();
  };
  const remover = async (p: any) => {
    if (!confirm(`Remover a presença de ${p.nome}?`)) return;
    await supabase.from('assembleia_presencas').delete().eq('assembleia_id', a.id).eq('participante_id', p.id); reload();
  };
  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
      <div className="p-4 border-b border-slate-100 flex gap-3 items-center">
        <input autoFocus className="flex-1 border border-slate-200 rounded-lg px-3 py-3 text-base" placeholder="Buscar por nome ou CPF/matrícula" value={busca} onChange={e => setBusca(e.target.value)} />
        <span className="text-xs text-slate-500"><b>{pres.length}</b> presentes de {parts.length}</span>
      </div>
      {a.status !== 'aberta' && <p className="px-4 pt-3 text-xs text-amber-700">Os participantes só conseguem registrar presença pelo link quando a assembleia estiver aberta. A secretaria pode credenciar a qualquer momento.</p>}
      <ul className="divide-y divide-slate-100">
        {lista.slice(0, 60).map((p: any) => {
          const pr: any = presMap.get(p.id);
          return (
            <li key={p.id} className="p-3 flex items-center gap-3">
              <div className="flex-1"><p className="text-sm font-bold text-slate-800">{p.nome}</p><p className="text-[11px] text-slate-400 font-mono">{maskDoc(p.documento)}{!(p.situacao === 'ativo' && p.apto_votar) && <span className="ml-2 text-red-500 font-sans font-bold">não apto a votar</span>}</p></div>
              {pr ? (
                <>
                  <span className="text-xs font-bold text-emerald-700">✓ {pr.via === 'online' ? 'a distância' : pr.via === 'local' ? 'no local (link)' : 'secretaria'} · {new Date(pr.checkin_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
                  {canEdit && <button onClick={() => remover(p)} className="text-[10px] text-slate-400 hover:text-red-600">remover</button>}
                </>
              ) : canEdit && a.status !== 'encerrada' ? (
                <button onClick={() => registrar(p)} className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold uppercase tracking-widest px-4 py-2 rounded-lg">Registrar presença</button>
              ) : <span className="text-xs text-slate-400">ausente</span>}
            </li>
          );
        })}
      </ul>
      {lista.length > 60 && <p className="p-3 text-xs text-slate-400">Mostrando 60 de {lista.length}. Refine a busca.</p>}
    </div>
  );
};

// ───────────────────────────── Votações ─────────────────────────────
const Votacoes: React.FC<any> = ({ a, vots, parts, abertos, resultado, presentes, canEdit, addLog, reload }) => {
  const [f, setF] = useState({ titulo: '', tipo: 'aberta', opcoes: OPCOES_PADRAO.join('\n') });
  const [verNomes, setVerNomes] = useState<string | null>(null);
  const nome = (id: string) => parts.find((p: any) => p.id === id)?.nome || '—';

  const criar = async () => {
    const opcoes = f.opcoes.split('\n').map(s => s.trim()).filter(Boolean);
    if (!f.titulo.trim() || opcoes.length < 2) { alert('Informe o título e pelo menos 2 opções.'); return; }
    const { error } = await supabase.from('assembleia_votacoes').insert({ assembleia_id: a.id, client_id: a.client_id, titulo: f.titulo.trim(), tipo: f.tipo, opcoes, ordem: vots.length + 1 });
    if (error) { alert(error.message); return; }
    setF({ titulo: '', tipo: 'aberta', opcoes: OPCOES_PADRAO.join('\n') }); reload();
  };
  const mudar = async (v: any, status: string) => {
    if (status === 'aberta' && a.status !== 'aberta') { alert('Abra a assembleia antes de abrir uma votação.'); return; }
    if (status === 'encerrada' && !confirm(`Encerrar a votação "${v.titulo}"?`)) return;
    const patch: any = { status };
    if (status === 'aberta') patch.aberta_em = new Date().toISOString();
    if (status === 'encerrada') patch.encerrada_em = new Date().toISOString();
    await supabase.from('assembleia_votacoes').update(patch).eq('id', v.id);
    addLog('Assembleia', `${status === 'aberta' ? 'Abriu' : 'Encerrou'} a votação "${v.titulo}" (${a.titulo})`);
    reload();
  };
  const excluir = async (v: any) => { if (confirm(`Excluir a votação "${v.titulo}"?`)) { await supabase.from('assembleia_votacoes').delete().eq('id', v.id); reload(); } };

  return (
    <div className="space-y-4">
      {vots.map((v: any) => {
        const r = resultado(v);
        const tot = Object.values(r.m).reduce((s: number, n: any) => s + n, 0) as number;
        const vencedora = v.status === 'encerrada' && tot ? Object.entries(r.m).sort((x: any, y: any) => y[1] - x[1])[0]?.[0] : null;
        return (
          <div key={v.id} className={`bg-white rounded-xl border shadow-sm p-5 ${v.status === 'aberta' ? 'border-amber-400 border-2' : 'border-slate-200'}`}>
            <div className="flex flex-wrap items-start gap-3">
              <div className="flex-1 min-w-[220px]">
                <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">{v.tipo === 'secreta' ? 'Voto secreto' : 'Voto nominal'} · {v.status === 'rascunho' ? 'preparada' : v.status === 'aberta' ? 'em votação' : 'encerrada'}</p>
                <p className="text-base font-bold text-slate-800">{v.titulo}</p>
                <p className="text-xs text-slate-500 mt-1"><b>{r.votantes}</b> votaram{v.status === 'aberta' ? ` · ${presentes} presentes aptos` : ''}</p>
              </div>
              {canEdit && v.status === 'rascunho' && <><button onClick={() => mudar(v, 'aberta')} className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold uppercase tracking-widest px-4 py-2 rounded-lg">Abrir votação</button><button onClick={() => excluir(v)} className="text-[10px] text-slate-400 hover:text-red-600">excluir</button></>}
              {canEdit && v.status === 'aberta' && <button onClick={() => mudar(v, 'encerrada')} className="bg-slate-900 text-amber-500 text-xs font-bold uppercase tracking-widest px-4 py-2 rounded-lg">Encerrar votação</button>}
            </div>
            {(v.tipo === 'aberta' || v.status === 'encerrada') && v.status !== 'rascunho' && (
              <div className="mt-4 space-y-2">
                {(v.opcoes || []).map((o: string) => {
                  const n = r.m[o] || 0;
                  return (
                    <div key={o}>
                      <div className="flex justify-between text-xs"><span className={`font-bold ${vencedora === o ? 'text-emerald-700' : 'text-slate-700'}`}>{o}{vencedora === o ? ' ✓' : ''}</span><span className="text-slate-500">{n}{tot ? ` (${Math.round((n / tot) * 100)}%)` : ''}</span></div>
                      <div className="h-2 bg-slate-100 rounded"><div className="h-2 bg-amber-500 rounded" style={{ width: tot ? `${(n / tot) * 100}%` : '0%' }} /></div>
                    </div>
                  );
                })}
              </div>
            )}
            {v.tipo === 'secreta' && v.status === 'aberta' && <p className="mt-3 text-xs text-slate-500">O resultado do voto secreto só aparece quando a votação for encerrada.</p>}
            {v.tipo === 'aberta' && r.votantes > 0 && (
              <button onClick={() => setVerNomes(verNomes === v.id ? null : v.id)} className="mt-3 text-[11px] font-bold text-amber-700">{verNomes === v.id ? 'Ocultar votos nominais' : 'Ver votos nominais'}</button>
            )}
            {verNomes === v.id && (
              <ul className="mt-2 text-xs text-slate-600 grid grid-cols-1 md:grid-cols-2 gap-1">
                {abertos.filter((x: any) => x.votacao_id === v.id).map((x: any) => <li key={x.participante_id}>{nome(x.participante_id)}: <b>{x.opcao}</b></li>)}
              </ul>
            )}
          </div>
        );
      })}
      {vots.length === 0 && <p className="text-sm text-slate-500">Nenhuma votação preparada.</p>}
      {canEdit && a.status !== 'encerrada' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-2">
          <p className="text-xs font-bold uppercase tracking-widest text-slate-500">Preparar votação</p>
          <input className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm" placeholder="Ex.: Aprovação das contas do exercício / Eleição do Conselho Fiscal" value={f.titulo} onChange={e => setF({ ...f, titulo: e.target.value })} />
          <div className="flex gap-3 flex-wrap">
            <select className="border border-slate-200 rounded-lg px-3 py-2 text-sm" value={f.tipo} onChange={e => setF({ ...f, tipo: e.target.value })}>
              <option value="aberta">Voto nominal (aberto)</option><option value="secreta">Voto secreto (eleições)</option>
            </select>
            <button onClick={() => setF({ ...f, opcoes: OPCOES_PADRAO.join('\n') })} className="text-xs font-bold text-amber-700">Aprovar / Reprovar / Abster-se</button>
            <button onClick={() => setF({ ...f, tipo: 'secreta', opcoes: 'Chapa 1\nChapa 2\nVoto em branco' })} className="text-xs font-bold text-amber-700">Eleição por chapas</button>
          </div>
          <textarea className="w-full border border-slate-200 rounded-lg p-2 text-sm h-24" value={f.opcoes} onChange={e => setF({ ...f, opcoes: e.target.value })} placeholder="Uma opção por linha" />
          <button onClick={criar} className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold uppercase tracking-widest px-4 py-2 rounded-lg">Adicionar</button>
        </div>
      )}
    </div>
  );
};

// ───────────────────────────── Links pessoais ─────────────────────────────
const Links: React.FC<{ a: any }> = ({ a }) => {
  const [links, setLinks] = useState<any[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [qr, setQr] = useState<{ nome: string; img: string } | null>(null);
  const [busca, setBusca] = useState('');
  const gerar = async () => {
    setBusy(true);
    const { data, error } = await supabase.functions.invoke('assembleia-public', { body: { action: 'links', assembleiaId: a.id, appOrigin: window.location.origin } });
    setBusy(false);
    if (error || data?.error) { alert(data?.error || error?.message || 'Erro ao gerar os links.'); return; }
    setLinks(data.links || []);
  };
  const copiar = (t: string) => { navigator.clipboard?.writeText(t); };
  const verQr = async (l: any) => setQr({ nome: l.nome, img: await QRCode.toDataURL(l.url, { margin: 1, width: 320 }) });
  const csv = () => (links || []).map(l => `${l.nome};${l.email || ''};${l.url}`).join('\n');
  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-3">
      <p className="text-sm text-slate-600">Cada participante tem um <b>link pessoal e intransferível</b> para registrar presença (no local ou a distância) e votar pelo celular. O envio automático por e-mail com o edital vem na próxima etapa; por enquanto, gere e copie os links.</p>
      <div className="flex gap-2 flex-wrap">
        <button disabled={busy} onClick={gerar} className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold uppercase tracking-widest px-4 py-2 rounded-lg disabled:opacity-50">{busy ? 'Gerando…' : links ? 'Gerar de novo' : 'Gerar links pessoais'}</button>
        {links && links.length > 0 && <button onClick={() => copiar(csv())} className="text-xs font-bold uppercase tracking-widest px-4 py-2 rounded-lg border border-slate-200 text-slate-600">Copiar todos (nome; e-mail; link)</button>}
      </div>
      {links && (
        <>
          <input className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm" placeholder="Buscar participante" value={busca} onChange={e => setBusca(e.target.value)} />
          <ul className="divide-y divide-slate-100">
            {links.filter(l => !busca || l.nome.toLowerCase().includes(busca.toLowerCase())).slice(0, 100).map(l => (
              <li key={l.participante_id} className="py-2 flex items-center gap-3">
                <span className="flex-1 text-sm font-bold text-slate-800">{l.nome}<span className="block text-[11px] font-normal text-slate-400">{l.email || 'sem e-mail'}</span></span>
                <button onClick={() => copiar(l.url)} className="text-[11px] font-bold text-amber-700">copiar link</button>
                <button onClick={() => verQr(l)} className="text-[11px] font-bold text-slate-600">QR</button>
                <a href={l.url} target="_blank" rel="noreferrer" className="text-[11px] font-bold text-slate-600">abrir</a>
              </li>
            ))}
          </ul>
        </>
      )}
      {qr && (
        <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center" onClick={() => setQr(null)}>
          <div className="bg-white rounded-xl p-6 text-center" onClick={e => e.stopPropagation()}>
            <p className="text-sm font-bold text-slate-800 mb-3">{qr.nome}</p>
            <img src={qr.img} alt="QR" className="mx-auto" />
            <button onClick={() => setQr(null)} className="mt-3 text-xs font-bold uppercase tracking-widest text-slate-500">Fechar</button>
          </div>
        </div>
      )}
    </div>
  );
};
