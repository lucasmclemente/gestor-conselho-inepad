import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { supabase } from '../services/supabaseClient';
import { segmentTerms } from '../services/segmentTerms';
import { generateEditalPDF, generateAtaAssembleiaPDF, textoResultado, vencedora } from '../services/generateAssembleiaPDF';
import { checarEleicao, fimPorMeses, type Mandato } from '../services/mandatos';

// F3 — Assembleia e colegiados ampliados (NÚCLEO AO VIVO).
// Base de participantes sem login · assembleias · credenciamento (secretaria, no local, online) ·
// quórum ao vivo por chamada (com modo telão) · votações abertas/secretas · links pessoais.
// + EDITAL (ordem do dia, prazo, PDF e envio por e-mail com o link pessoal) e ENCERRAMENTO
//   (ata com lista de presença e resultados; eleitos levados à composição do órgão — F1).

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
const ehBrancoAbst = (o: string) => /branco|nulo|absten|abster/i.test(o);
// mesmo filtro da função de envio: e-mails de teste (.invalid etc.) não recebem
const emailEntregavel = (e?: string | null) => {
  const m = String(e || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m)) return false;
  return !/\.(invalid|test|example|localhost)$/.test(m) && !/@(example|exemplo)\.(com|org|net)$/.test(m);
};
const normNome = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/^(dr|dra|prof|profa|sr|sra)\.?\s+/, '').replace(/\s+/g, ' ').trim();
const diaAnterior = (iso: string) => {
  const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const somaDias = (iso: string, n: number) => {
  const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const hojeISO = () => new Date().toLocaleDateString('sv-SE');
type Orgao = { key: string; nome: string };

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

  const orgaos: Orgao[] = [{ key: 'principal', nome: terms.orgaoPrincipal }, ...comites.filter((c: any) => c.ativo !== false).map((c: any) => ({ key: String(c.id), nome: c.nome }))];
  if (sel) return <AssembleiaDetalhe a={sel} clientId={clientId} clientName={clientName} orgaos={orgaos} comites={comites} canEdit={canEdit} addLog={addLog} onBack={() => { setSel(null); loadLista(); }} onChange={loadLista} />;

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
const AssembleiaDetalhe: React.FC<any> = ({ a, clientId, clientName, orgaos, comites, canEdit, addLog, onBack, onChange }) => {
  const [parts, setParts] = useState<any[]>([]);
  const [pres, setPres] = useState<any[]>([]);
  const [vots, setVots] = useState<any[]>([]);
  const [abertos, setAbertos] = useState<any[]>([]);
  const [votou, setVotou] = useState<any[]>([]);
  const [secretos, setSecretos] = useState<any[]>([]);
  type Aba = 'edital' | 'painel' | 'credenciamento' | 'votacoes' | 'links' | 'encerramento';
  const [aba, setAba] = useState<Aba>(a.status === 'convocada' ? 'edital' : a.status === 'encerrada' ? 'encerramento' : 'painel');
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
        {([['edital', 'Edital'], ['painel', 'Quórum'], ['credenciamento', 'Credenciamento'], ['votacoes', 'Votações'], ['links', 'Links pessoais'], ['encerramento', 'Encerramento e ata']] as const).map(([k, l]) => (
          <button key={k} onClick={() => setAba(k)} className={`px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-widest ${aba === k ? 'bg-slate-900 text-amber-500' : 'bg-white border border-slate-200 text-slate-600'}`}>{l}</button>
        ))}
      </div>

      {aba === 'painel' && <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">{quorumBox()}</div>}
      {aba === 'credenciamento' && <Credenciamento a={a} parts={parts} pres={pres} canEdit={canEdit} reload={load} />}
      {aba === 'edital' && <Edital a={a} clientId={clientId} clientName={clientName} comites={comites} parts={parts} aptos={aptosSet.size} canEdit={canEdit} addLog={addLog} onChange={onChange} />}
      {aba === 'votacoes' && <Votacoes a={a} vots={vots} parts={parts} abertos={abertos} resultado={resultado} presentes={presentesAptos.length} orgaos={orgaos} canEdit={canEdit} addLog={addLog} reload={load} />}
      {aba === 'links' && <Links a={a} />}
      {aba === 'encerramento' && <Encerramento a={a} clientId={clientId} clientName={clientName} orgaos={orgaos} parts={parts} pres={pres} aptosSet={aptosSet} vots={vots} resultado={resultado} canEdit={canEdit} addLog={addLog} onChange={onChange} reload={load} />}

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
const Votacoes: React.FC<any> = ({ a, vots, parts, abertos, resultado, presentes, orgaos, canEdit, addLog, reload }) => {
  const [f, setF] = useState({ titulo: '', tipo: 'aberta', opcoes: OPCOES_PADRAO.join('\n'), orgao_key: '' });
  const [comp, setComp] = useState<Record<string, string>>({});
  const opcoesForm = f.opcoes.split('\n').map(x => x.trim()).filter(Boolean);
  const nomeOrgao = (k?: string | null) => orgaos.find((o: Orgao) => o.key === k)?.nome || '—';
  const [verNomes, setVerNomes] = useState<string | null>(null);
  const nome = (id: string) => parts.find((p: any) => p.id === id)?.nome || '—';

  const criar = async () => {
    const opcoes = f.opcoes.split('\n').map(s => s.trim()).filter(Boolean);
    if (!f.titulo.trim() || opcoes.length < 2) { alert('Informe o título e pelo menos 2 opções.'); return; }
    // composição de cada chapa: "Nome; Cargo" por linha (só quando a votação elege um órgão)
    const composicao: Record<string, { nome: string; cargo: string }[]> = {};
    if (f.orgao_key) for (const o of opcoes.filter(o => !ehBrancoAbst(o))) {
      const pessoas = (comp[o] || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => {
        const [nome, cargo] = l.split(/[;\t]/).map(x => x.trim());
        return { nome, cargo: cargo || 'Conselheiro' };
      }).filter(x => x.nome);
      if (pessoas.length) composicao[o] = pessoas;
    }
    const { error } = await supabase.from('assembleia_votacoes').insert({ assembleia_id: a.id, client_id: a.client_id, titulo: f.titulo.trim(), tipo: f.tipo, opcoes, ordem: vots.length + 1, orgao_key: f.orgao_key || null, composicao });
    if (error) { alert(error.message); return; }
    setF({ titulo: '', tipo: 'aberta', opcoes: OPCOES_PADRAO.join('\n'), orgao_key: '' }); setComp({}); reload();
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
                {v.orgao_key && <p className="text-[11px] text-amber-700 font-bold">Eleição para: {nomeOrgao(v.orgao_key)}{v.eleitos_aplicados_em ? ' · eleitos já na composição ✓' : ''}</p>}
                {v.orgao_key && Object.keys(v.composicao || {}).length > 0 && (
                  <div className="text-[11px] text-slate-500 mt-1 space-y-0.5">
                    {Object.entries(v.composicao).map(([ch, ps]: any) => <p key={ch}><b>{ch}:</b> {ps.map((x: any) => `${x.nome} (${x.cargo})`).join(', ')}</p>)}
                  </div>
                )}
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
            <select className="border border-slate-200 rounded-lg px-3 py-2 text-sm" value={f.orgao_key} onChange={e => setF({ ...f, orgao_key: e.target.value })} title="Se esta votação elege um órgão, os eleitos podem ir direto para a composição (aba Encerramento)">
              <option value="">Não elege órgão</option>
              {orgaos.map((o: Orgao) => <option key={o.key} value={o.key}>Elege: {o.nome}</option>)}
            </select>
          </div>
          <textarea className="w-full border border-slate-200 rounded-lg p-2 text-sm h-24" value={f.opcoes} onChange={e => setF({ ...f, opcoes: e.target.value })} placeholder="Uma opção por linha" />
          {f.orgao_key && (
            <div className="space-y-2 bg-slate-50 rounded-lg p-3">
              <p className="text-[11px] text-slate-600">Composição de cada chapa/candidatura — uma pessoa por linha, no formato <b>Nome; Cargo</b> (ex.: <i>Dra. Ana Souza; Presidente</i>). Sem cargo, entra como Conselheiro.</p>
              {opcoesForm.filter(o => !ehBrancoAbst(o)).map(o => (
                <div key={o}>
                  <p className="text-xs font-bold text-slate-700">{o}</p>
                  <textarea className="w-full border border-slate-200 rounded-lg p-2 text-sm h-20 bg-white" value={comp[o] || ''} onChange={e => setComp({ ...comp, [o]: e.target.value })} placeholder={'Nome; Cargo\nNome; Cargo'} />
                </div>
              ))}
            </div>
          )}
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
      <p className="text-sm text-slate-600">Cada participante tem um <b>link pessoal e intransferível</b> para registrar presença (no local ou a distância) e votar pelo celular. O envio por e-mail fica na aba Edital; aqui você gera e copia os links (para quem não tem e-mail, por exemplo).</p>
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

// ───────────────────────────── Edital ─────────────────────────────
const regrasDoGrupo = async (clientId: string, comites: any[], grupo: string) => {
  const orgaoKey = comites.find((c: any) => c.nome === grupo)?.id;
  const keys = orgaoKey ? [String(orgaoKey), 'principal'] : ['principal'];
  const { data } = await supabase.from('orgao_regras').select('*').eq('client_id', clientId).in('orgao_key', keys);
  return (data || []).find((x: any) => x.orgao_key === keys[0] && x.antecedencia_edital_dias) || (data || []).find((x: any) => x.antecedencia_edital_dias) || null;
};

const Edital: React.FC<any> = ({ a, clientId, clientName, comites, parts, aptos, canEdit, addLog, onChange }) => {
  const [f, setF] = useState({ ordem: (a.ordem_do_dia || []).join('\n'), convocante: a.convocante || '', publicado: a.edital_publicado_em || '' });
  const [antecedencia, setAntecedencia] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [envio, setEnvio] = useState<string | null>(null);
  useEffect(() => { regrasDoGrupo(clientId, comites, a.grupo).then(r => setAntecedencia(r?.antecedencia_edital_dias ?? null)); }, [clientId, a.grupo]);
  useEffect(() => { setF({ ordem: (a.ordem_do_dia || []).join('\n'), convocante: a.convocante || '', publicado: a.edital_publicado_em || '' }); }, [a.id, a.ordem_do_dia, a.convocante, a.edital_publicado_em]);

  const ordem = f.ordem.split('\n').map((x: string) => x.trim()).filter(Boolean);
  const ativos = parts.filter((p: any) => p.situacao === 'ativo');
  const comEmail = ativos.filter((p: any) => emailEntregavel(p.email)).length;
  const limite = antecedencia != null ? somaDias(a.data, -antecedencia) : null;
  const diasAntes = f.publicado ? Math.round((new Date(a.data + 'T00:00:00').getTime() - new Date(f.publicado + 'T00:00:00').getTime()) / 86400000) : null;
  const prazo = antecedencia == null ? null
    : f.publicado ? (diasAntes! >= antecedencia ? { ok: true, t: `Publicado ${diasAntes} dias antes da assembleia — atende ao mínimo de ${antecedencia} dias.` } : { ok: false, t: `Publicado só ${diasAntes} dias antes — o mínimo configurado é ${antecedencia} dias.` })
      : hojeISO() <= limite! ? { ok: true, t: `Publique até ${fmtData(limite!)} (mínimo de ${antecedencia} dias de antecedência).` }
        : { ok: false, t: `O prazo mínimo de ${antecedencia} dias já passou (era ${fmtData(limite!)}). Avalie remarcar a assembleia.` };
  const sujo = ordem.join('\n') !== (a.ordem_do_dia || []).join('\n') || f.convocante !== (a.convocante || '') || f.publicado !== (a.edital_publicado_em || '');

  const salvar = async () => {
    setSaving(true);
    const { error } = await supabase.from('assembleias').update({ ordem_do_dia: ordem, convocante: f.convocante.trim() || null, edital_publicado_em: f.publicado || null }).eq('id', a.id);
    setSaving(false);
    if (error) { alert(error.message); return; }
    addLog('Assembleia', `Atualizou o edital de "${a.titulo}"`);
    onChange();
  };
  const pdf = () => generateEditalPDF({ clientName, aptos, a: { ...a, ordem_do_dia: ordem, convocante: f.convocante, edital_publicado_em: f.publicado || null } });
  const enviar = async (teste: boolean) => {
    if (sujo) { alert('Salve o edital antes de enviar.'); return; }
    if (!ordem.length && !confirm('A ordem do dia está vazia. Enviar mesmo assim?')) return;
    if (!teste && !confirm(`Enviar o edital por e-mail para ${comEmail} participante(s), cada um com o seu link pessoal?` +
      (ativos.length - comEmail ? `\n\n${ativos.length - comEmail} sem e-mail válido ficam de fora: entregue o link a eles pela aba Links pessoais.` : '') +
      (a.edital_enviado_em ? `\n\nAtenção: o edital já foi enviado em ${new Date(a.edital_enviado_em).toLocaleString('pt-BR')}. Todos receberão de novo.` : ''))) return;
    setEnvio(teste ? 'Enviando o teste…' : 'Enviando…');
    const { data, error } = await supabase.functions.invoke('assembleia-public', { body: { action: 'edital', assembleiaId: a.id, appOrigin: window.location.origin, teste } });
    if (error || data?.error) { setEnvio(null); alert(data?.error || error?.message || 'Erro no envio.'); return; }
    setEnvio(teste ? (data.enviados ? 'Teste enviado para o seu e-mail.' : 'Seu e-mail não pôde receber o teste.')
      : `${data.enviados} e-mail(s) enviado(s)${data.falhas ? ` · ${data.falhas} falha(s)` : ''}${data.sem_email ? ` · ${data.sem_email} sem e-mail válido` : ''}.`);
    if (!teste) { addLog('Assembleia', `Enviou o edital de "${a.titulo}" para ${data.enviados} participante(s)`); onChange(); }
  };

  const inp = 'w-full border border-slate-200 rounded-lg px-3 py-2 text-sm';
  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-3">
        <p className="text-xs font-bold uppercase tracking-widest text-slate-500">Edital de convocação</p>
        <label className="block text-xs font-bold text-slate-600">Ordem do dia <span className="font-normal text-slate-400">(um item por linha)</span>
          <textarea disabled={!canEdit} className={inp + ' h-32 mt-1 font-normal'} value={f.ordem} onChange={e => setF({ ...f, ordem: e.target.value })}
            placeholder={'Prestação de contas do exercício, com o parecer do Conselho Fiscal\nDestinação das sobras\nEleição do Conselho Fiscal'} />
        </label>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="block text-xs font-bold text-slate-600">Quem convoca (nome, cargo)
            <input disabled={!canEdit} className={inp + ' mt-1 font-normal'} value={f.convocante} onChange={e => setF({ ...f, convocante: e.target.value })} placeholder="Dr. Fulano de Tal, Presidente do Conselho de Administração" />
          </label>
          <label className="block text-xs font-bold text-slate-600">Data de publicação / afixação
            <input disabled={!canEdit} type="date" className={inp + ' mt-1 font-normal'} value={f.publicado} onChange={e => setF({ ...f, publicado: e.target.value })} />
          </label>
        </div>
        {prazo && <p className={`text-xs font-bold ${prazo.ok ? 'text-emerald-700' : 'text-red-600'}`}>{prazo.ok ? '✓ ' : '⚠ '}{prazo.t}</p>}
        {antecedencia == null && <p className="text-xs text-slate-400">Sem prazo mínimo de edital nas regras do órgão (menu Órgãos → Regras).</p>}
        <p className="text-xs text-slate-500">Aptos a votar hoje: <b>{aptos}</b> — esse número vai no edital, para o cálculo do quórum.</p>
        <div className="flex gap-2 flex-wrap">
          {canEdit && <button disabled={saving || !sujo} onClick={salvar} className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold uppercase tracking-widest px-4 py-2 rounded-lg disabled:opacity-40">{saving ? 'Salvando…' : 'Salvar'}</button>}
          <button onClick={pdf} className="bg-slate-900 text-amber-500 text-xs font-bold uppercase tracking-widest px-4 py-2 rounded-lg">Baixar edital (PDF)</button>
        </div>
      </div>
      {canEdit && a.status !== 'encerrada' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-3">
          <p className="text-xs font-bold uppercase tracking-widest text-slate-500">Envio por e-mail</p>
          <p className="text-sm text-slate-600">Cada participante recebe o edital e o seu <b>link pessoal</b> para registrar presença e votar. <b>{comEmail}</b> de {ativos.length} ativos têm e-mail válido{ativos.length - comEmail ? `; os outros ${ativos.length - comEmail} recebem o link pela aba Links pessoais` : ''}.</p>
          {a.edital_enviado_em && <p className="text-xs text-emerald-700 font-bold">✓ Último envio: {new Date(a.edital_enviado_em).toLocaleString('pt-BR')} · {a.edital_enviados} e-mail(s)</p>}
          <div className="flex gap-2 flex-wrap">
            <button disabled={!!envio && envio.endsWith('…')} onClick={() => enviar(false)} className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold uppercase tracking-widest px-4 py-2 rounded-lg disabled:opacity-40">Enviar edital para {comEmail}</button>
            <button disabled={!!envio && envio.endsWith('…')} onClick={() => enviar(true)} className="text-xs font-bold uppercase tracking-widest px-4 py-2 rounded-lg border border-slate-200 text-slate-600">Enviar um teste para mim</button>
          </div>
          {envio && <p className="text-xs font-bold text-slate-700">{envio}</p>}
        </div>
      )}
    </div>
  );
};

// ───────────────────────────── Encerramento e ata ─────────────────────────────
const Encerramento: React.FC<any> = ({ a, clientId, clientName, orgaos, parts, pres, aptosSet, vots, resultado, canEdit, addLog, onChange, reload }) => {
  const chamadas: Chamada[] = (Array.isArray(a.chamadas) ? a.chamadas : []).slice().sort((x: Chamada, y: Chamada) => x.n - y.n);
  // chamada de instalação sugerida: a 1ª cujo quórum já estava presente no horário (pelos horários de check-in);
  // sem dado de horário, a 1ª cujo quórum o total de presentes atinge
  const sugerida = useMemo(() => {
    const aptosPres = pres.filter((p: any) => aptosSet.has(p.participante_id));
    const local = (iso: string) => { const d = new Date(iso); return { dia: d.toLocaleDateString('sv-SE'), hora: d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) }; };
    for (const c of chamadas) {
      const ate = aptosPres.filter((p: any) => { const l = local(p.checkin_em); return l.dia < a.data || (l.dia === a.data && l.hora <= c.hora); }).length;
      if (ate >= necessarios(c, aptosSet.size)) return c.n;
    }
    return chamadas.find(c => aptosPres.length >= necessarios(c, aptosSet.size))?.n ?? null;
  }, [pres, aptosSet, a.chamadas, a.data]);
  const [mesa, setMesa] = useState({ presidente: a.mesa_presidente || '', secretario: a.mesa_secretario || '', chamada: a.instalada_chamada ? String(a.instalada_chamada) : '' });
  useEffect(() => { setMesa({ presidente: a.mesa_presidente || '', secretario: a.mesa_secretario || '', chamada: a.instalada_chamada ? String(a.instalada_chamada) : '' }); }, [a.id, a.mesa_presidente, a.mesa_secretario, a.instalada_chamada]);
  const chamadaEscolhida = mesa.chamada ? Number(mesa.chamada) : sugerida;
  const sujo = mesa.presidente !== (a.mesa_presidente || '') || mesa.secretario !== (a.mesa_secretario || '') || mesa.chamada !== (a.instalada_chamada ? String(a.instalada_chamada) : '');

  const salvarMesa = async () => {
    const { error } = await supabase.from('assembleias').update({ mesa_presidente: mesa.presidente.trim() || null, mesa_secretario: mesa.secretario.trim() || null, instalada_chamada: mesa.chamada ? Number(mesa.chamada) : null }).eq('id', a.id);
    if (error) { alert(error.message); return; }
    onChange();
  };
  const encerradas = vots.filter((v: any) => v.status === 'encerrada');
  const ata = () => {
    const nomeDe = new Map(parts.map((p: any) => [p.id, p]));
    const presentes = pres.map((p: any) => {
      const pp: any = nomeDe.get(p.participante_id) || {};
      return { nome: pp.nome || '—', documento: maskDoc(pp.documento), via: p.via, hora: new Date(p.checkin_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }), apto: aptosSet.has(p.participante_id) };
    }).sort((x: any, y: any) => x.nome.localeCompare(y.nome));
    generateAtaAssembleiaPDF({
      clientName, aptos: aptosSet.size, presentes,
      instalada: chamadas.find(c => c.n === chamadaEscolhida) || null,
      a: { ...a, mesa_presidente: mesa.presidente, mesa_secretario: mesa.secretario },
      votacoes: encerradas.map((v: any) => {
        const r = resultado(v); const w = vencedora(v.opcoes || [], r.m);
        return { titulo: v.titulo, tipo: v.tipo, opcoes: v.opcoes || [], resultado: r.m, votantes: r.votantes, composicaoVencedora: w ? (v.composicao || {})[w] || null : null };
      }),
    });
  };
  const eleicoes = encerradas.filter((v: any) => v.orgao_key);
  const inp = 'w-full border border-slate-200 rounded-lg px-3 py-2 text-sm mt-1 font-normal';
  return (
    <div className="space-y-4">
      {a.status !== 'encerrada' && <p className="text-xs text-amber-700 font-bold">A assembleia ainda está {a.status === 'aberta' ? 'em andamento' : 'convocada'}. A ata fica completa depois de encerrada.</p>}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-3">
        <p className="text-xs font-bold uppercase tracking-widest text-slate-500">Ata da assembleia</p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <label className="block text-xs font-bold text-slate-600">Presidente da mesa<input disabled={!canEdit} className={inp} value={mesa.presidente} onChange={e => setMesa({ ...mesa, presidente: e.target.value })} /></label>
          <label className="block text-xs font-bold text-slate-600">Secretário(a)<input disabled={!canEdit} className={inp} value={mesa.secretario} onChange={e => setMesa({ ...mesa, secretario: e.target.value })} /></label>
          <label className="block text-xs font-bold text-slate-600">Instalada em
            <select disabled={!canEdit} className={inp} value={mesa.chamada} onChange={e => setMesa({ ...mesa, chamada: e.target.value })}>
              <option value="">{sugerida ? `Automático: ${sugerida}ª chamada` : 'Automático (quórum não atingido)'}</option>
              {chamadas.map(c => <option key={c.n} value={c.n}>{c.n}ª chamada · {c.hora}</option>)}
            </select>
          </label>
        </div>
        <p className="text-xs text-slate-500">A ata traz a instalação, a ordem do dia, o resultado de cada votação encerrada ({encerradas.length}) e, em anexo, a lista de presença ({pres.length}). Confira com o estatuto antes de assinar.</p>
        <div className="flex gap-2 flex-wrap">
          {canEdit && <button disabled={!sujo} onClick={salvarMesa} className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold uppercase tracking-widest px-4 py-2 rounded-lg disabled:opacity-40">Salvar</button>}
          <button onClick={ata} className="bg-slate-900 text-amber-500 text-xs font-bold uppercase tracking-widest px-4 py-2 rounded-lg">Baixar ata (PDF)</button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-3">
        <p className="text-xs font-bold uppercase tracking-widest text-slate-500">Eleitos → composição dos órgãos</p>
        {eleicoes.length === 0
          ? <p className="text-sm text-slate-500">Nenhuma eleição encerrada. Ao preparar a votação, escolha "Elege: (órgão)" e informe a composição de cada chapa — aqui os eleitos vão direto para os mandatos.</p>
          : eleicoes.map((v: any) => <EleitosParaMandatos key={v.id} v={v} a={a} clientId={clientId} orgaos={orgaos} resultado={resultado} canEdit={canEdit} addLog={addLog} reload={reload} />)}
      </div>
    </div>
  );
};

const EleitosParaMandatos: React.FC<any> = ({ v, a, clientId, orgaos, resultado, canEdit, addLog, reload }) => {
  const r = resultado(v);
  const w = vencedora(v.opcoes || [], r.m);
  const eleitos: { nome: string; cargo: string }[] = w ? (v.composicao || {})[w] || [] : [];
  const orgao = orgaos.find((o: Orgao) => o.key === v.orgao_key);
  const [mandatos, setMandatos] = useState<Mandato[]>([]);
  const [regras, setRegras] = useState<any>(null);
  const [porNome, setPorNome] = useState<Map<string, string>>(new Map());
  const [inicio, setInicio] = useState(a.data);
  const [fim, setFim] = useState('');
  const [encerrar, setEncerrar] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    Promise.all([
      supabase.from('orgao_mandatos').select('*').eq('client_id', clientId).eq('orgao_key', v.orgao_key),
      supabase.from('orgao_regras').select('*').eq('client_id', clientId).eq('orgao_key', v.orgao_key).maybeSingle(),
      supabase.from('members').select('id, name').eq('client_id', clientId).limit(5000),
    ]).then(([{ data: ms }, { data: rg }, { data: mem }]) => {
      setMandatos((ms || []) as Mandato[]); setRegras(rg); setFim(fimPorMeses(a.data, rg?.mandato_meses) || '');
      // quem tem login no Boardplan é identificado pelo id (assim a checagem reconhece quem é reconduzido)
      setPorNome(new Map((mem || []).map((m: any) => [normNome(m.name || ''), m.id])));
    });
  }, [v.id, v.orgao_key, clientId]);
  const vigentes = mandatos.filter(m => m.status === 'vigente' && m.inicio < inicio);
  const memberId = (nome: string) => porNome.get(normNome(nome)) || null;
  const chec = useMemo(() => checarEleicao(mandatos, v.orgao_key, inicio, eleitos.map(e => ({ member_id: memberId(e.nome), nome: e.nome, cargo: e.cargo })), regras),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mandatos, inicio, regras, w, porNome]);

  const registrar = async () => {
    if (!eleitos.length) return;
    if (fim && fim < inicio) { alert('O fim do mandato não pode ser antes do início.'); return; }
    if (chec.renovacaoOk === false && !confirm(`A renovação ficou em ${chec.pctRenovacao.toLocaleString('pt-BR')}%, abaixo do mínimo de ${chec.minimoPct?.toLocaleString('pt-BR')}%. Registrar mesmo assim?`)) return;
    if (chec.excedemReeleicao.length && !confirm(`Ultrapassa o limite de reeleições: ${chec.excedemReeleicao.map(x => x.nome).join(', ')}. Registrar mesmo assim?`)) return;
    if (!confirm(`Registrar ${eleitos.length} eleito(s) em ${orgao?.nome}, com mandato de ${fmtData(inicio)} a ${fim ? fmtData(fim) : 'sem data de fim'}?`)) return;
    setBusy(true);
    const now = new Date().toISOString();
    if (encerrar && vigentes.length) {
      const fimAnterior = diaAnterior(inicio);
      for (const m of vigentes) {
        const novoFim = m.fim && m.fim < fimAnterior ? m.fim : (fimAnterior < m.inicio ? m.inicio : fimAnterior);
        const { error } = await supabase.from('orgao_mandatos').update({ status: novoFim < hojeISO() ? 'encerrado' : 'vigente', fim: novoFim, updated_at: now }).eq('id', m.id);
        if (error) { setBusy(false); alert('Erro ao encerrar mandatos anteriores: ' + error.message); return; }
      }
    }
    const rows = eleitos.map(e => ({
      client_id: clientId, orgao_key: v.orgao_key, member_id: memberId(e.nome), nome: e.nome, cargo: e.cargo,
      forma: 'eleito', inicio, fim: fim || null, status: 'vigente', eleicao_data: a.data, obs: `Eleito(a) na ${a.titulo} (${w}).`,
    }));
    const { error } = await supabase.from('orgao_mandatos').insert(rows);
    if (error) { setBusy(false); alert('Erro ao registrar: ' + error.message); return; }
    await supabase.from('assembleia_votacoes').update({ eleitos_aplicados_em: now }).eq('id', v.id);
    setBusy(false);
    addLog('Órgãos', `Eleição registrada em ${orgao?.nome} pela assembleia "${a.titulo}": ${eleitos.map(e => e.nome).join(', ')} (renovação ${chec.pctRenovacao.toLocaleString('pt-BR')}%)`);
    reload();
  };

  return (
    <div className="border border-slate-200 rounded-lg p-4 space-y-2">
      <p className="text-sm font-bold text-slate-800">{v.titulo} <span className="text-xs font-normal text-slate-500">→ {orgao?.nome || 'órgão removido'}</span></p>
      <p className="text-xs text-slate-600">Resultado: <b>{textoResultado(v.opcoes || [], r.m)}</b></p>
      {!w ? <p className="text-xs text-red-600">Sem chapa vencedora: não há eleitos a registrar.</p>
        : !eleitos.length ? <p className="text-xs text-red-600">A composição da {w} não foi informada ao preparar a votação. Registre os eleitos em Órgãos → Composição.</p>
          : (
            <>
              <ul className="text-xs text-slate-700 grid grid-cols-1 md:grid-cols-2 gap-1">{eleitos.map((e, i) => <li key={i}>• {e.nome} — {e.cargo}</li>)}</ul>
              {v.eleitos_aplicados_em ? <p className="text-xs font-bold text-emerald-700">✓ Registrados na composição em {new Date(v.eleitos_aplicados_em).toLocaleDateString('pt-BR')}.</p> : canEdit && (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
                    <label className="block text-xs font-bold text-slate-600">Início do mandato<input type="date" className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm mt-1" value={inicio} onChange={e => { setInicio(e.target.value); const f2 = fimPorMeses(e.target.value, regras?.mandato_meses); if (f2) setFim(f2); }} /></label>
                    <label className="block text-xs font-bold text-slate-600">Fim do mandato<input type="date" className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm mt-1" value={fim} onChange={e => setFim(e.target.value)} /></label>
                    <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={encerrar} onChange={e => setEncerrar(e.target.checked)} /> Encerrar os {vigentes.length} mandato(s) vigente(s) na véspera</label>
                  </div>
                  <p className={`text-xs font-bold ${chec.renovacaoOk === false ? 'text-red-600' : 'text-slate-600'}`}>
                    {chec.novos} novo(s) e {chec.reconduzidos} reconduzido(s): renovação de {chec.pctRenovacao.toLocaleString('pt-BR')}%
                    {chec.minimoPct != null ? (chec.renovacaoOk ? ` — atende ao mínimo de ${chec.minimoPct.toLocaleString('pt-BR')}%` : ` — abaixo do mínimo de ${chec.minimoPct.toLocaleString('pt-BR')}%`) : ''}
                    {chec.excedemReeleicao.length ? ` · passa do limite de reeleições: ${chec.excedemReeleicao.map(x => x.nome).join(', ')}` : ''}
                  </p>
                  <button disabled={busy} onClick={registrar} className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold uppercase tracking-widest px-4 py-2 rounded-lg disabled:opacity-40">{busy ? 'Registrando…' : `Registrar eleitos em ${orgao?.nome}`}</button>
                </>
              )}
            </>
          )}
    </div>
  );
};
