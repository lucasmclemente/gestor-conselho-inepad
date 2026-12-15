import React, { useEffect, useMemo, useState } from 'react';
import { Scale, X, Plus, Trash2, CheckCircle2, AlertTriangle, ChevronDown, ChevronUp } from 'lucide-react';
import { supabase } from '../services/supabaseClient';

// F2 do MVP Cooperativas e Filantrópicas — Declaração anual de vínculos (conflito de interesses).
// Cada conselheiro/dirigente declara uma vez por ano seus vínculos que podem gerar conflito,
// ou que não possui nenhum. Tabela conflito_declaracoes (migração 20260792): cada um grava
// só a própria; Adm/Sec/Super leem todas.

export type Vinculo = { tipo: string; descricao: string };
export type Declaracao = {
  id: string; client_id: string; member_id: string; nome: string; ano: number;
  sem_vinculos: boolean; vinculos: Vinculo[]; obs: string | null; declarado_em: string; updated_at: string;
};

export const TIPOS_VINCULO = [
  'Participação societária em empresa que contrata ou fornece à entidade',
  'Prestação de serviços à entidade (inclusive como cooperado)',
  'Cargo ou função em outra entidade do mesmo setor',
  'Parentesco com conselheiro, dirigente ou funcionário',
  'Remuneração ou benefício recebido da entidade',
  'Outro',
];

export const anoAtual = () => new Date().getFullYear();
const fmtDataHora = (iso?: string | null) => iso ? new Date(iso).toLocaleDateString('pt-BR') : '—';

// ───────────────────────────── Formulário (modal) ─────────────────────────────
const FormDeclaracao: React.FC<{
  clientId: string; userName: string; ano: number; atual: Declaracao | null;
  onClose: () => void; onSaved: (d: Declaracao) => void; addLog?: (a: string, d: string) => void;
}> = ({ clientId, userName, ano, atual, onClose, onSaved, addLog }) => {
  const [semVinculos, setSemVinculos] = useState<boolean>(atual ? atual.sem_vinculos : false);
  const [vinculos, setVinculos] = useState<Vinculo[]>(atual?.vinculos?.length ? atual.vinculos : [{ tipo: TIPOS_VINCULO[0], descricao: '' }]);
  const [obs, setObs] = useState(atual?.obs || '');
  const [ciente, setCiente] = useState(false);
  const [saving, setSaving] = useState(false);

  const validos = vinculos.filter(v => v.descricao.trim());
  const podeSalvar = ciente && (semVinculos || validos.length > 0);

  const salvar = async () => {
    if (!podeSalvar) return;
    setSaving(true);
    const { data: auth } = await supabase.auth.getUser();
    const uid = auth?.user?.id;
    if (!uid) { setSaving(false); alert('Sessão expirada. Entre novamente.'); return; }
    const row = {
      client_id: clientId, member_id: uid, nome: userName, ano,
      sem_vinculos: semVinculos,
      vinculos: semVinculos ? [] : validos.map(v => ({ tipo: v.tipo, descricao: v.descricao.trim().slice(0, 500) })),
      obs: obs.trim() || null,
      declarado_em: new Date().toISOString(), updated_at: new Date().toISOString(),
    };
    const { data, error } = await supabase.from('conflito_declaracoes')
      .upsert(row, { onConflict: 'client_id,member_id,ano' }).select().single();
    setSaving(false);
    if (error) { alert('Erro ao salvar a declaração: ' + error.message); return; }
    addLog?.('Conflito de interesses', `Declaração anual de vínculos ${ano} ${atual ? 'atualizada' : 'registrada'}${semVinculos ? ' (sem vínculos)' : ` (${row.vinculos.length} vínculo(s))`}`);
    onSaved(data as Declaracao);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="p-6 border-b border-slate-100 flex items-start justify-between gap-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-amber-600">Conflito de interesses · {ano}</p>
            <h2 className="text-lg font-bold italic text-slate-900">Declaração anual de vínculos</h2>
            <p className="text-xs text-slate-500 mt-1">Informe vínculos que possam gerar conflito com as decisões da entidade. A declaração fica com a secretaria e serve de referência para os impedimentos nas votações.</p>
          </div>
          <button onClick={onClose} aria-label="Fechar" className="p-1 text-slate-400 hover:text-slate-700"><X size={18} /></button>
        </div>
        <div className="p-6 space-y-5">
          <label className="flex items-start gap-3 p-4 rounded-xl border border-slate-200 cursor-pointer hover:border-amber-300">
            <input type="checkbox" checked={semVinculos} onChange={e => setSemVinculos(e.target.checked)} className="mt-0.5 accent-amber-600 w-4 h-4" />
            <span className="text-sm text-slate-700"><b>Declaro não possuir vínculos</b> que possam gerar conflito de interesses com a entidade.</span>
          </label>

          {!semVinculos && (
            <div className="space-y-3">
              <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Vínculos</p>
              {vinculos.map((v, i) => (
                <div key={i} className="rounded-xl border border-slate-200 p-3 space-y-2">
                  <div className="flex gap-2">
                    <select value={v.tipo} onChange={e => setVinculos(vinculos.map((x, j) => j === i ? { ...x, tipo: e.target.value } : x))} className="flex-1 text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white" aria-label="Tipo de vínculo">
                      {TIPOS_VINCULO.map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                    {vinculos.length > 1 && <button onClick={() => setVinculos(vinculos.filter((_, j) => j !== i))} aria-label="Remover vínculo" className="p-2 text-slate-300 hover:text-red-600"><Trash2 size={15} /></button>}
                  </div>
                  <textarea value={v.descricao} onChange={e => setVinculos(vinculos.map((x, j) => j === i ? { ...x, descricao: e.target.value } : x))} rows={2} maxLength={500}
                    placeholder='Descreva (ex.: "sócio do Laboratório X, que presta serviços à cooperativa")' className="w-full text-sm border border-slate-200 rounded-lg p-2.5 resize-none focus:outline-none focus:ring-2 focus:ring-amber-200" />
                </div>
              ))}
              <button onClick={() => setVinculos([...vinculos, { tipo: TIPOS_VINCULO[0], descricao: '' }])} className="text-xs font-bold text-amber-700 hover:text-amber-800 flex items-center gap-1"><Plus size={13} /> Adicionar vínculo</button>
            </div>
          )}

          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1">Observações (opcional)</p>
            <textarea value={obs} onChange={e => setObs(e.target.value)} rows={2} maxLength={1000} className="w-full text-sm border border-slate-200 rounded-lg p-2.5 resize-none focus:outline-none focus:ring-2 focus:ring-amber-200" />
          </div>

          <label className="flex items-start gap-3 text-xs text-slate-600 cursor-pointer">
            <input type="checkbox" checked={ciente} onChange={e => setCiente(e.target.checked)} className="mt-0.5 accent-amber-600 w-4 h-4" />
            <span>Declaro que as informações são verdadeiras e me comprometo a atualizá-las se houver mudança, e a me declarar impedido(a) nas deliberações em que tiver conflito de interesses.</span>
          </label>
        </div>
        <div className="p-6 border-t border-slate-100 flex justify-end gap-3">
          <button onClick={onClose} className="px-4 py-2 text-[11px] font-bold uppercase tracking-widest text-slate-500">Cancelar</button>
          <button onClick={salvar} disabled={!podeSalvar || saving} className="px-5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold uppercase tracking-widest disabled:opacity-40">{saving ? 'Salvando…' : 'Enviar declaração'}</button>
        </div>
      </div>
    </div>
  );
};

// ───────────────────────── Card do próprio usuário (Dashboard) ─────────────────────────
export const MinhaDeclaracaoCard: React.FC<{
  clientId: string; userId: string; userName: string; addLog?: (a: string, d: string) => void;
}> = ({ clientId, userId, userName, addLog }) => {
  const ano = anoAtual();
  const [decl, setDecl] = useState<Declaracao | null | undefined>(undefined);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let active = true;
    supabase.from('conflito_declaracoes').select('*')
      .eq('client_id', clientId).eq('member_id', userId).eq('ano', ano).maybeSingle()
      .then(({ data }) => { if (active) setDecl((data as Declaracao) || null); });
    return () => { active = false; };
  }, [clientId, userId, ano]);

  if (decl === undefined) return null;
  return (
    <>
      {decl ? (
        <div className="bg-white px-5 py-3 rounded-xl border border-slate-200 shadow-sm flex flex-wrap items-center gap-3">
          <CheckCircle2 size={16} className="text-emerald-600" />
          <p className="text-xs text-slate-600 flex-1"><b className="text-slate-800">Declaração de conflitos de interesse {ano}</b> enviada em {fmtDataHora(decl.declarado_em)} · {decl.sem_vinculos ? 'sem vínculos' : `${decl.vinculos.length} vínculo(s) declarado(s)`}</p>
          <button onClick={() => setOpen(true)} className="text-[10px] font-bold uppercase tracking-widest text-amber-700 hover:text-amber-800">Atualizar</button>
        </div>
      ) : (
        <button onClick={() => setOpen(true)} className="group w-full bg-white p-5 rounded-xl border border-violet-200 shadow-sm flex items-start gap-4 text-left transition-all hover:shadow-md hover:border-violet-300">
          <div className="p-3 rounded-lg bg-violet-100 text-violet-700"><Scale /></div>
          <div className="flex-1 min-w-0">
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Pendente · conflito de interesses</p>
            <p className="text-sm font-bold text-slate-800 mt-1">Preencha a sua declaração anual de vínculos de {ano}</p>
            <p className="text-xs text-slate-500 mt-1">Leva 2 minutos: informe vínculos que possam gerar conflito com as decisões da entidade, ou declare que não possui nenhum.</p>
          </div>
          <span className="self-center text-[10px] font-bold uppercase tracking-widest text-violet-700 group-hover:text-violet-900">Preencher</span>
        </button>
      )}
      {open && <FormDeclaracao clientId={clientId} userName={userName} ano={ano} atual={decl} onClose={() => setOpen(false)} onSaved={d => { setDecl(d); setOpen(false); }} addLog={addLog} />}
    </>
  );
};

// ───────────────────────── Painel da secretaria (Órgãos) ─────────────────────────
type Pessoa = { key: string; member_id: string | null; nome: string; orgaos: string[] };

export const PainelDeclaracoes: React.FC<{
  clientId: string;
  /** Mandatos EM EXERCÍCIO (já filtrados) com o nome do órgão resolvido. */
  pessoasEmExercicio: { member_id: string | null; nome: string; orgao: string }[];
}> = ({ clientId, pessoasEmExercicio }) => {
  const [ano, setAno] = useState(anoAtual());
  const [decls, setDecls] = useState<Declaracao[]>([]);
  const [loading, setLoading] = useState(true);
  const [aberto, setAberto] = useState<string | null>(null);
  const [verSemLogin, setVerSemLogin] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    supabase.from('conflito_declaracoes').select('*').eq('client_id', clientId).eq('ano', ano)
      .then(({ data }) => { if (active) { setDecls((data as Declaracao[]) || []); setLoading(false); } });
    return () => { active = false; };
  }, [clientId, ano]);

  // Uma linha por pessoa (pode ter assento em mais de um órgão)
  const pessoas = useMemo(() => {
    const map = new Map<string, Pessoa>();
    for (const p of pessoasEmExercicio) {
      const key = p.member_id || `nome:${p.nome.trim().toLowerCase()}`;
      const cur = map.get(key) || { key, member_id: p.member_id, nome: p.nome, orgaos: [] };
      if (!cur.orgaos.includes(p.orgao)) cur.orgaos.push(p.orgao);
      map.set(key, cur);
    }
    return [...map.values()].sort((a, b) => a.nome.localeCompare(b.nome));
  }, [pessoasEmExercicio]);

  const declDe = (p: Pessoa) => p.member_id ? decls.find(d => d.member_id === p.member_id) : undefined;
  const comLogin = pessoas.filter(p => p.member_id);
  // Pessoas sem login (ex.: membros de colegiados grandes) não declaram no sistema:
  // ficam resumidas numa linha, para não esconder quem precisa ser cobrado.
  const semLogin = pessoas.filter(p => !p.member_id);
  const emDia = comLogin.filter(p => declDe(p)).length;
  const comVinculo = decls.filter(d => !d.sem_vinculos).length;

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
      <div className="p-5 flex flex-wrap items-start justify-between gap-3 border-b border-slate-100">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-widest text-violet-600 flex items-center gap-1"><Scale size={12} /> Conflito de interesses</p>
          <h2 className="text-lg font-bold italic text-slate-900">Declarações anuais de vínculos</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {loading ? 'Carregando…' : <>{emDia} de {comLogin.length} em dia{comVinculo > 0 && <> · <b className="text-violet-700">{comVinculo} com vínculo declarado</b></>}</>}
          </p>
        </div>
        <select value={ano} onChange={e => setAno(Number(e.target.value))} aria-label="Ano da declaração" className="text-xs font-bold border border-slate-200 rounded-lg px-3 py-2 bg-white">
          {[anoAtual(), anoAtual() - 1, anoAtual() - 2].map(a => <option key={a} value={a}>{a}</option>)}
        </select>
      </div>
      {pessoas.length === 0 ? (
        <p className="p-5 text-sm italic text-slate-400">Registre a composição dos órgãos para acompanhar as declarações.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {comLogin.map(p => {
            const d = declDe(p);
            const isOpen = aberto === p.key;
            return (
              <li key={p.key} className="px-5 py-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-slate-800">{p.nome}</p>
                    <p className="text-[11px] text-slate-400">{p.orgaos.join(' · ')}</p>
                  </div>
                  {loading ? null : d ? (
                    <>
                      <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${d.sem_vinculos ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-violet-50 text-violet-700 border-violet-200'}`}>
                        {d.sem_vinculos ? 'Sem vínculos' : `${d.vinculos.length} vínculo(s)`}
                      </span>
                      <span className="text-[11px] text-slate-400">{fmtDataHora(d.declarado_em)}</span>
                      {!d.sem_vinculos && <button onClick={() => setAberto(isOpen ? null : p.key)} className="text-slate-400 hover:text-violet-700" aria-label={`Ver vínculos de ${p.nome}`}>{isOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}</button>}
                    </>
                  ) : (
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border bg-amber-50 text-amber-800 border-amber-200 flex items-center gap-1"><AlertTriangle size={11} /> Pendente</span>
                  )}
                </div>
                {isOpen && d && (
                  <ul className="mt-2 ml-1 space-y-1.5">
                    {d.vinculos.map((v, i) => (
                      <li key={i} className="text-xs text-slate-700 bg-violet-50/60 border border-violet-100 rounded-lg px-3 py-2"><b className="text-violet-800">{v.tipo}:</b> {v.descricao}</li>
                    ))}
                    {d.obs && <li className="text-xs text-slate-500 italic px-1">Obs.: {d.obs}</li>}
                  </ul>
                )}
              </li>
            );
          })}
          {semLogin.length > 0 && (
            <li className="px-5 py-3 bg-slate-50/60">
              <button onClick={() => setVerSemLogin(v => !v)} className="w-full flex items-center gap-2 text-left text-xs text-slate-500 hover:text-slate-700">
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border bg-white text-slate-500 border-slate-200">Sem login</span>
                <span className="flex-1">{semLogin.length} pessoa(s) sem acesso ao Boardplan — colha a declaração em papel.</span>
                {verSemLogin ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
              {verSemLogin && (
                <p className="mt-2 text-[11px] text-slate-500 leading-relaxed">
                  {semLogin.map(p => `${p.nome} (${p.orgaos.join(', ')})`).join(' · ')}
                </p>
              )}
            </li>
          )}
        </ul>
      )}
    </div>
  );
};
