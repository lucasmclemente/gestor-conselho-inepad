import React, { useMemo, useState } from 'react';
import { supabase } from '../services/supabaseClient';
import { UserPlus, Vote, History, X, AlertTriangle, CheckCircle2, Trash2 } from 'lucide-react';
import {
  type Mandato, type Eleito, CARGOS, FORMA_LABELS, STATUS_LABELS,
  fimPorMeses, alertaComSucessao, textoVencimento, progressoMandato, fmtData, todayISO, checarEleicao, emExercicio, aTomarPosse,
} from '../services/mandatos';

// Composição de UM órgão (F1 do MVP Cooperativas e Filantrópicas):
// membros vigentes com barra de mandato e alerta de vencimento, histórico,
// cadastro avulso e "Registrar eleição/indicação" com checagem de renovação e reeleição.

const ALERTA_STYLE: Record<string, string> = {
  vencido: 'bg-red-100 text-red-700 border-red-200',
  critico: 'bg-red-50 text-red-700 border-red-200',
  atencao: 'bg-amber-50 text-amber-800 border-amber-200',
  proximo: 'bg-slate-100 text-slate-700 border-slate-200',
};

const diaAnterior = (iso: string) => {
  const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

type Linha = { member_id: string; nome: string; cargo: string };

export const Composicao: React.FC<{
  clientId: string;
  orgaoKey: string;
  orgaoNome: string;
  regras?: any;
  mandatos: Mandato[];            // todos os mandatos do cliente (filtra aqui)
  members: any[];
  canEdit: boolean;
  onChange: (list: Mandato[]) => void;
  addLog: (action: string, details: string) => void;
}> = ({ clientId, orgaoKey, orgaoNome, regras, mandatos, members, canEdit, onChange, addLog }) => {
  const doOrgao = useMemo(() => mandatos.filter(m => m.orgao_key === orgaoKey), [mandatos, orgaoKey]);
  const porCargo = (a: Mandato, b: Mandato) => CARGOS.indexOf(a.cargo) - CARGOS.indexOf(b.cargo) || a.nome.localeCompare(b.nome);
  // Em exercício (já empossados) e eleitos que ainda vão tomar posse
  const vigentes = useMemo(() => doOrgao.filter(m => emExercicio(m)).sort(porCargo), [doOrgao]);
  const posse = useMemo(() => doOrgao.filter(m => aTomarPosse(m)).sort(porCargo), [doOrgao]);
  const historico = useMemo(() => doOrgao.filter(m => m.status !== 'vigente')
    .sort((a, b) => b.inicio.localeCompare(a.inicio)), [doOrgao]);

  const [verHist, setVerHist] = useState(false);
  const [modal, setModal] = useState<null | 'avulso' | 'eleicao'>(null);
  const [saving, setSaving] = useState(false);

  // ── formulário comum (avulso e eleição) ──
  const hoje = todayISO();
  const [dataEleicao, setDataEleicao] = useState(hoje);
  const [inicio, setInicio] = useState(hoje);
  const [fim, setFim] = useState<string>(fimPorMeses(hoje, regras?.mandato_meses) || '');
  const [forma, setForma] = useState<'eleito' | 'indicado' | 'nato'>('eleito');
  const [indicadoPor, setIndicadoPor] = useState('');
  const [encerrarVigentes, setEncerrarVigentes] = useState(true);
  const [linhas, setLinhas] = useState<Linha[]>([{ member_id: '', nome: '', cargo: 'Conselheiro' }]);

  const abrir = (tipo: 'avulso' | 'eleicao') => {
    setDataEleicao(hoje); setInicio(hoje); setFim(fimPorMeses(hoje, regras?.mandato_meses) || '');
    setForma('eleito'); setIndicadoPor(''); setEncerrarVigentes(true);
    setLinhas([{ member_id: '', nome: '', cargo: 'Conselheiro' }]);
    setModal(tipo);
  };
  const mudarInicio = (v: string) => { setInicio(v); const f = fimPorMeses(v, regras?.mandato_meses); if (f) setFim(f); };

  const setLinha = (i: number, patch: Partial<Linha>) => setLinhas(ls => ls.map((l, j) => j === i ? { ...l, ...patch } : l));
  const escolherPessoa = (i: number, memberId: string) => {
    const m = members.find((x: any) => x.id === memberId);
    setLinha(i, { member_id: memberId, nome: m ? m.name : '' });
  };
  const carregarVigentes = () => setLinhas(vigentes.map(v => ({ member_id: v.member_id || '', nome: v.nome, cargo: v.cargo })));

  const eleitos: Eleito[] = linhas.filter(l => l.nome.trim()).map(l => ({ member_id: l.member_id || null, nome: l.nome.trim(), cargo: l.cargo }));
  const checagem = useMemo(() => checarEleicao(mandatos, orgaoKey, inicio, eleitos, regras),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mandatos, orgaoKey, inicio, JSON.stringify(eleitos), regras]);

  const salvar = async () => {
    if (!eleitos.length) { alert('Inclua ao menos uma pessoa.'); return; }
    if (fim && fim < inicio) { alert('O fim do mandato não pode ser antes do início.'); return; }
    if (modal === 'eleicao' && checagem.renovacaoOk === false &&
      !window.confirm(`A renovação ficou em ${checagem.pctRenovacao.toLocaleString('pt-BR')}%, abaixo do mínimo de ${checagem.minimoPct?.toLocaleString('pt-BR')}% configurado para este órgão.\n\nRegistrar mesmo assim?`)) return;
    if (modal === 'eleicao' && checagem.excedemReeleicao.length &&
      !window.confirm(`Ultrapassa o limite de reeleições: ${checagem.excedemReeleicao.map(x => x.nome).join(', ')}.\n\nRegistrar mesmo assim?`)) return;
    setSaving(true);
    const now = new Date().toISOString();
    // 1) Ajusta a composição anterior (só na eleição, se marcado): o mandato termina na véspera da
    //    posse dos eleitos. Quem ainda está no cargo até lá continua "vigente"; só vira "encerrado"
    //    se essa véspera já passou.
    let atualizados: Mandato[] = [];
    if (modal === 'eleicao' && encerrarVigentes && vigentes.length) {
      const fimAnterior = diaAnterior(inicio);
      for (const v of vigentes) {
        const novoFim = v.fim && v.fim < fimAnterior ? v.fim : (fimAnterior < v.inicio ? v.inicio : fimAnterior);
        const novoStatus = novoFim < hoje ? 'encerrado' : 'vigente';
        const { data, error } = await supabase.from('orgao_mandatos')
          .update({ status: novoStatus, fim: novoFim, updated_at: now }).eq('id', v.id).select().single();
        if (error) { setSaving(false); alert('Erro ao encerrar mandatos anteriores: ' + error.message); return; }
        atualizados.push(data as Mandato);
      }
    }
    // 2) Insere os novos mandatos
    const rows = eleitos.map(e => ({
      client_id: clientId, orgao_key: orgaoKey, member_id: e.member_id || null, nome: e.nome, cargo: e.cargo,
      forma, indicado_por: forma === 'indicado' ? (indicadoPor.trim() || null) : null,
      inicio, fim: fim || null, status: 'vigente', eleicao_data: modal === 'eleicao' ? dataEleicao : null,
    }));
    const { data: novos, error } = await supabase.from('orgao_mandatos').insert(rows).select();
    setSaving(false);
    if (error) { alert('Erro ao registrar: ' + error.message); return; }
    const porId = new Map(atualizados.map(a => [a.id, a]));
    onChange([...mandatos.map(m => porId.get(m.id) || m), ...((novos || []) as Mandato[])]);
    addLog('Órgãos', modal === 'eleicao'
      ? `${forma === 'indicado' ? 'Indicação' : 'Eleição'} registrada em ${orgaoNome}: ${eleitos.map(e => e.nome).join(', ')} (renovação ${checagem.pctRenovacao.toLocaleString('pt-BR')}%)`
      : `Mandato incluído em ${orgaoNome}: ${eleitos.map(e => e.nome).join(', ')}`);
    setModal(null);
  };

  const encerrar = async (m: Mandato, status: 'encerrado' | 'renunciou' | 'substituido') => {
    if (!window.confirm(`Marcar o mandato de ${m.nome} como "${STATUS_LABELS[status]}"?`)) return;
    const fimNovo = !m.fim || m.fim > hoje ? (hoje < m.inicio ? m.inicio : hoje) : m.fim;
    const { data, error } = await supabase.from('orgao_mandatos')
      .update({ status, fim: fimNovo, updated_at: new Date().toISOString() }).eq('id', m.id).select().single();
    if (error) { alert('Erro: ' + error.message); return; }
    onChange(mandatos.map(x => x.id === m.id ? (data as Mandato) : x));
    addLog('Órgãos', `${m.nome} (${orgaoNome}): mandato ${STATUS_LABELS[status].toLowerCase()}`);
  };

  const excluir = async (m: Mandato) => {
    if (!window.confirm(`Excluir o registro do mandato de ${m.nome}? Use só para corrigir um lançamento errado; para fim de mandato, use "Encerrar".`)) return;
    const { error } = await supabase.from('orgao_mandatos').delete().eq('id', m.id);
    if (error) { alert('Erro: ' + error.message); return; }
    onChange(mandatos.filter(x => x.id !== m.id));
    addLog('Órgãos', `Registro de mandato excluído: ${m.nome} (${orgaoNome})`);
  };

  const membrosOrdenados = useMemo(() => [...members].sort((a: any, b: any) => (a.name || '').localeCompare(b.name || '')), [members]);

  return (
    <div className="space-y-4">
      {/* Vigentes */}
      {vigentes.length === 0 ? (
        <p className="text-sm text-slate-500 italic">Nenhum membro com mandato vigente registrado.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-[10px] font-bold uppercase tracking-widest text-slate-400 text-left border-b border-slate-200">
                <th className="py-2 pr-4">Nome</th><th className="py-2 pr-4">Cargo</th><th className="py-2 pr-4">Investidura</th>
                <th className="py-2 pr-4">Mandato</th><th className="py-2 pr-4 w-56">Situação</th>{canEdit && <th className="py-2" />}
              </tr>
            </thead>
            <tbody>
              {vigentes.map(m => {
                const al = alertaComSucessao(m, mandatos);
                const prog = progressoMandato(m);
                return (
                  <tr key={m.id} className="border-b border-slate-100 align-top">
                    <td className="py-3 pr-4 font-bold text-slate-800">{m.nome}</td>
                    <td className="py-3 pr-4 text-slate-600">{m.cargo}</td>
                    <td className="py-3 pr-4 text-slate-600">{FORMA_LABELS[m.forma]}{m.indicado_por ? <span className="block text-[11px] text-slate-400">por {m.indicado_por}</span> : null}</td>
                    <td className="py-3 pr-4 text-slate-600 whitespace-nowrap">{fmtData(m.inicio)} – {m.fim ? fmtData(m.fim) : 'indeterminado'}</td>
                    <td className="py-3 pr-4">
                      {prog !== null && <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden mb-1.5"><div className={`h-full rounded-full ${al === 'vencido' || al === 'critico' ? 'bg-red-500' : al ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{ width: `${prog}%` }} /></div>}
                      <span className={`inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${al ? ALERTA_STYLE[al] : 'bg-emerald-50 text-emerald-700 border-emerald-200'}`}>{textoVencimento(m)}</span>
                      {!al && posse.length > 0 && m.fim && <span className="block text-[10px] text-slate-500 mt-1">Sucessão já eleita</span>}
                    </td>
                    {canEdit && (
                      <td className="py-3 text-right whitespace-nowrap">
                        <select defaultValue="" onChange={e => { const v = e.target.value as any; e.target.value = ''; if (v) encerrar(m, v); }} className="text-[11px] border border-slate-200 rounded-lg px-2 py-1 bg-white" aria-label={`Encerrar mandato de ${m.nome}`}>
                          <option value="">Encerrar…</option>
                          <option value="encerrado">Fim do mandato</option>
                          <option value="renunciou">Renúncia</option>
                          <option value="substituido">Substituição</option>
                        </select>
                        <button onClick={() => excluir(m)} className="ml-2 p-1 text-slate-300 hover:text-red-600" title="Excluir registro (correção)" aria-label={`Excluir registro de ${m.nome}`}><Trash2 size={14} /></button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Eleitos que ainda vão tomar posse */}
      {posse.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4">
          <p className="text-[10px] font-bold uppercase tracking-widest text-amber-700 mb-2">A tomar posse em {fmtData(posse[0].inicio)}</p>
          <ul className="space-y-1">
            {posse.map(m => (
              <li key={m.id} className="text-sm text-slate-700 flex flex-wrap items-center gap-x-2">
                <b className="text-slate-900">{m.nome}</b> · {m.cargo} · {FORMA_LABELS[m.forma]}{m.indicado_por ? ` por ${m.indicado_por}` : ''} · até {m.fim ? fmtData(m.fim) : 'indeterminado'}
                {canEdit && <button onClick={() => excluir(m)} className="p-1 text-slate-300 hover:text-red-600" title="Excluir registro (correção)" aria-label={`Excluir registro de ${m.nome}`}><Trash2 size={13} /></button>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap gap-3">
        {canEdit && <button onClick={() => abrir('eleicao')} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold uppercase tracking-widest"><Vote size={14} /> Registrar eleição / indicação</button>}
        {canEdit && <button onClick={() => abrir('avulso')} className="flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 text-[11px] font-bold uppercase tracking-widest text-slate-700 hover:bg-white"><UserPlus size={14} /> Incluir mandato</button>}
        {historico.length > 0 && <button onClick={() => setVerHist(v => !v)} className="flex items-center gap-2 px-4 py-2 rounded-lg text-[11px] font-bold uppercase tracking-widest text-slate-500 hover:text-amber-700"><History size={14} /> {verHist ? 'Ocultar histórico' : `Histórico (${historico.length})`}</button>}
      </div>

      {verHist && historico.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-[10px] font-bold uppercase tracking-widest text-slate-400 text-left border-b border-slate-200"><th className="py-2 pr-4">Nome</th><th className="py-2 pr-4">Cargo</th><th className="py-2 pr-4">Mandato</th><th className="py-2">Desfecho</th></tr></thead>
            <tbody>
              {historico.map(m => (
                <tr key={m.id} className="border-b border-slate-100 text-slate-500">
                  <td className="py-2 pr-4">{m.nome}</td><td className="py-2 pr-4">{m.cargo}</td>
                  <td className="py-2 pr-4 whitespace-nowrap">{fmtData(m.inicio)} – {fmtData(m.fim)}</td>
                  <td className="py-2">{STATUS_LABELS[m.status]}{canEdit && <button onClick={() => excluir(m)} className="ml-2 p-1 text-slate-300 hover:text-red-600 align-middle" title="Excluir registro (correção)" aria-label={`Excluir registro de ${m.nome}`}><Trash2 size={13} /></button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal: eleição/indicação ou inclusão avulsa */}
      {modal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-3xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b border-slate-100">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-amber-600">{orgaoNome}</p>
                <h3 className="text-lg font-bold italic text-slate-900">{modal === 'eleicao' ? 'Registrar eleição / indicação' : 'Incluir mandato'}</h3>
              </div>
              <button onClick={() => setModal(null)} className="p-2 text-slate-400 hover:text-slate-700" aria-label="Fechar"><X size={18} /></button>
            </div>
            <div className="p-5 space-y-5">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {modal === 'eleicao' && (
                  <label className="block"><span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Data da eleição</span>
                    <input type="date" value={dataEleicao} onChange={e => setDataEleicao(e.target.value)} className="w-full mt-1 border border-slate-200 rounded-lg px-3 py-2 text-sm" /></label>
                )}
                <label className="block"><span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Início do mandato</span>
                  <input type="date" value={inicio} onChange={e => mudarInicio(e.target.value)} className="w-full mt-1 border border-slate-200 rounded-lg px-3 py-2 text-sm" /></label>
                <label className="block"><span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Fim do mandato</span>
                  <input type="date" value={fim} onChange={e => setFim(e.target.value)} className="w-full mt-1 border border-slate-200 rounded-lg px-3 py-2 text-sm" />
                  {regras?.mandato_meses ? <span className="text-[10px] text-slate-400">Calculado pela regra: {regras.mandato_meses} meses</span> : <span className="text-[10px] text-slate-400">Em branco = indeterminado</span>}</label>
                <label className="block"><span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Investidura</span>
                  <select value={forma} onChange={e => setForma(e.target.value as any)} className="w-full mt-1 border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white">
                    <option value="eleito">Eleito</option><option value="indicado">Indicado</option><option value="nato">Membro nato</option>
                  </select></label>
              </div>
              {forma === 'indicado' && (
                <label className="block"><span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Entidade que indicou</span>
                  <input value={indicadoPor} onChange={e => setIndicadoPor(e.target.value)} placeholder="Ex.: Prefeitura Municipal" className="w-full mt-1 border border-slate-200 rounded-lg px-3 py-2 text-sm" /></label>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">{modal === 'eleicao' ? 'Eleitos / indicados' : 'Pessoa(s)'}</span>
                  {modal === 'eleicao' && vigentes.length > 0 && <button onClick={carregarVigentes} className="text-[11px] font-bold text-amber-700 hover:underline">Partir da composição atual</button>}
                </div>
                {linhas.map((l, i) => (
                  <div key={i} className="flex flex-wrap gap-2 items-center">
                    <select value={l.member_id} onChange={e => escolherPessoa(i, e.target.value)} className="flex-1 min-w-[200px] border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white" aria-label="Membro cadastrado">
                      <option value="">— Sem login (digite o nome) —</option>
                      {membrosOrdenados.map((m: any) => <option key={m.id} value={m.id}>{m.name}</option>)}
                    </select>
                    {!l.member_id && <input value={l.nome} onChange={e => setLinha(i, { nome: e.target.value })} placeholder="Nome completo" className="flex-1 min-w-[180px] border border-slate-200 rounded-lg px-3 py-2 text-sm" />}
                    <select value={l.cargo} onChange={e => setLinha(i, { cargo: e.target.value })} className="w-44 border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white" aria-label="Cargo">
                      {CARGOS.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                    <button onClick={() => setLinhas(ls => ls.filter((_, j) => j !== i))} className="p-2 text-slate-300 hover:text-red-600" aria-label="Remover linha"><X size={16} /></button>
                  </div>
                ))}
                <button onClick={() => setLinhas(ls => [...ls, { member_id: '', nome: '', cargo: 'Conselheiro' }])} className="text-[11px] font-bold text-slate-600 hover:text-amber-700">+ Adicionar pessoa</button>
              </div>

              {modal === 'eleicao' && eleitos.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-sm">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Checagem das regras do órgão</p>
                  <p className="text-slate-700">{checagem.novos} novo(s) e {checagem.reconduzidos} reconduzido(s): renovação de <b>{checagem.pctRenovacao.toLocaleString('pt-BR')}%</b>.</p>
                  {checagem.renovacaoOk === true && <p className="flex items-center gap-2 text-emerald-700"><CheckCircle2 size={15} /> Atende a renovação mínima de {checagem.minimoPct?.toLocaleString('pt-BR')}%.</p>}
                  {checagem.renovacaoOk === false && <p className="flex items-center gap-2 text-red-700"><AlertTriangle size={15} /> Abaixo da renovação mínima de {checagem.minimoPct?.toLocaleString('pt-BR')}%.</p>}
                  {checagem.renovacaoOk === null && <p className="text-slate-500">Sem regra de renovação mínima configurada para este órgão.</p>}
                  {checagem.excedemReeleicao.map(x => <p key={x.nome} className="flex items-center gap-2 text-red-700"><AlertTriangle size={15} /> {x.nome} já soma {x.reeleicoes} mandato(s) seguido(s); o limite é {checagem.maxReeleicoes} reeleição(ões).</p>)}
                  {vigentes.length > 0 && (
                    <label className="flex items-center gap-2 text-slate-700 pt-1">
                      <input type="checkbox" checked={encerrarVigentes} onChange={e => setEncerrarVigentes(e.target.checked)} />
                      Encerrar os {vigentes.length} mandato(s) vigente(s) deste órgão na véspera do novo início
                    </label>
                  )}
                </div>
              )}
            </div>
            <div className="flex justify-end gap-3 p-5 border-t border-slate-100">
              <button onClick={() => setModal(null)} className="px-4 py-2 rounded-lg text-[11px] font-bold uppercase tracking-widest text-slate-500">Cancelar</button>
              <button disabled={saving} onClick={salvar} className="px-5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold uppercase tracking-widest disabled:opacity-50">{saving ? 'Salvando…' : 'Registrar'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
