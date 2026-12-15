import React, { useEffect, useMemo, useState } from 'react';
import { supabase } from '../services/supabaseClient';
import { Landmark, Plus, Save, Wand2, ChevronDown, ChevronUp, Info, Loader2, Users, FileDown, AlertTriangle } from 'lucide-react';
import { Composicao } from './Composicao';
import { type Mandato, alertaComSucessao, emExercicio } from '../services/mandatos';
import { generateComposicaoPDF } from '../services/generateComposicaoPDF';
import { PainelDeclaracoes } from './DeclaracaoConflitos';
import {
  segmentTerms, orgaoTipoLabel, ORGAO_TIPO_LABELS, SEGMENT_LABELS,
  type OrgaoTipo, type RegrasPadrao,
} from '../services/segmentTerms';

// Tela "Órgãos" — MVP Cooperativas e Filantrópicas (F0).
// Lista o órgão principal (espaço comite_id IS NULL) + os espaços (tabela comites) com seu TIPO,
// e permite configurar as REGRAS de cada órgão (mandato, renovação, edital, quórum) em orgao_regras.
// Os padrões do segmento são apenas SUGERIDOS (botão "Usar padrões sugeridos"); nada é imposto.

type Regras = RegrasPadrao & { obs?: string | null };

const CAMPOS: { key: keyof RegrasPadrao; label: string; suffix: string; step?: string; hint: string }[] = [
  { key: 'mandato_meses', label: 'Duração do mandato', suffix: 'meses', hint: 'Em branco = sem regra' },
  { key: 'renovacao_minima_pct', label: 'Renovação mínima', suffix: '% dos membros', step: '0.01', hint: 'Exigida a cada eleição' },
  { key: 'max_reeleicoes', label: 'Reeleições permitidas', suffix: 'vezes seguidas', hint: 'Em branco = ilimitado' },
  { key: 'antecedencia_edital_dias', label: 'Antecedência da convocação', suffix: 'dias', hint: 'Prazo mínimo do edital' },
  { key: 'quorum_1a_pct', label: 'Quórum na 1ª chamada', suffix: '% dos aptos', step: '0.01', hint: '' },
  { key: 'quorum_2a_pct', label: 'Quórum na 2ª chamada', suffix: '% dos aptos', step: '0.01', hint: '' },
  { key: 'quorum_3a_min', label: 'Quórum na 3ª chamada', suffix: 'pessoas (mínimo)', hint: '' },
];

const toNum = (v: any) => (v === '' || v === null || v === undefined ? null : Number(v));

export const Orgaos: React.FC<{
  clientId: string;
  clientName: string;
  segment: any;
  committeesEnabled: boolean;
  comites: any[];
  members: any[];
  canEdit: boolean;
  onComitesChange: (list: any[]) => void;
  addLog: (action: string, details: string) => void;
}> = ({ clientId, clientName, segment, committeesEnabled, comites, members, canEdit, onComitesChange, addLog }) => {
  const terms = segmentTerms(segment);
  const [regras, setRegras] = useState<Record<string, Regras>>({});
  const [loading, setLoading] = useState(true);
  const [aberto, setAberto] = useState<string | null>(null);
  const [aba, setAba] = useState<'composicao' | 'regras'>('composicao');
  const [mandatos, setMandatos] = useState<Mandato[]>([]);
  const [draft, setDraft] = useState<Regras>({});
  const [saving, setSaving] = useState(false);
  const [novoNome, setNovoNome] = useState('');
  const [novoTipo, setNovoTipo] = useState<OrgaoTipo>(terms.tiposSugeridos[0] || 'comite');

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      supabase.from('orgao_regras').select('*').eq('client_id', clientId),
      supabase.from('orgao_mandatos').select('*').eq('client_id', clientId).order('inicio', { ascending: false }),
    ]).then(([rg, md]) => {
      if (!active) return;
      const map: Record<string, Regras> = {};
      (rg.data || []).forEach((r: any) => { map[r.orgao_key] = r; });
      setRegras(map);
      setMandatos((md.data || []) as Mandato[]);
      setLoading(false);
    });
    return () => { active = false; };
  }, [clientId]);

  const orgaos = useMemo(() => [
    { key: 'principal', nome: terms.orgaoPrincipal, tipoLabel: 'Órgão principal', tipo: null as OrgaoTipo | null, comite: null as any },
    ...comites.map((c: any) => ({ key: String(c.id), nome: c.nome, tipoLabel: orgaoTipoLabel(c.tipo), tipo: (c.tipo || 'comite') as OrgaoTipo, comite: c })),
  ], [comites, terms.orgaoPrincipal]);

  const sugestao = (tipo: OrgaoTipo | null): RegrasPadrao =>
    tipo === null ? terms.regrasPrincipal : (terms.regrasPorTipo[tipo] || {});

  const abrir = (key: string, qual: 'composicao' | 'regras') => {
    if (aberto === key && aba === qual) { setAberto(null); return; }
    setAberto(key);
    setAba(qual);
    setDraft({ ...(regras[key] || {}) });
  };

  const resumoComposicao = (key: string) => {
    const vig = mandatos.filter(m => m.orgao_key === key && emExercicio(m));
    const alertas = vig.filter(m => alertaComSucessao(m, mandatos));
    return { n: vig.length, alertas: alertas.length };
  };

  const exportarPDF = () => generateComposicaoPDF({
    clientName,
    orgaos: orgaos.map(o => ({ nome: o.nome, tipo: o.tipoLabel, mandatos: mandatos.filter(m => m.orgao_key === o.key && emExercicio(m)) })),
  });

  const salvarRegras = async (key: string, nome: string) => {
    setSaving(true);
    const row: any = { client_id: clientId, orgao_key: key, obs: draft.obs || null, updated_at: new Date().toISOString() };
    CAMPOS.forEach(c => { row[c.key] = toNum((draft as any)[c.key]); });
    const { data, error } = await supabase.from('orgao_regras').upsert(row, { onConflict: 'client_id,orgao_key' }).select().single();
    setSaving(false);
    if (error) { alert('Erro ao salvar as regras: ' + error.message); return; }
    setRegras(prev => ({ ...prev, [key]: data }));
    setAberto(null);
    addLog('Órgãos', `Regras atualizadas: ${nome}`);
  };

  const mudarTipo = async (c: any, tipo: OrgaoTipo) => {
    const { error } = await supabase.from('comites').update({ tipo }).eq('id', c.id);
    if (error) { alert('Erro ao alterar o tipo: ' + error.message); return; }
    onComitesChange(comites.map((x: any) => x.id === c.id ? { ...x, tipo } : x));
    addLog('Órgãos', `${c.nome}: tipo alterado para ${orgaoTipoLabel(tipo)}`);
  };

  const criarOrgao = async () => {
    const nome = novoNome.trim();
    if (!nome) return;
    const { data, error } = await supabase.from('comites').insert([{ client_id: clientId, nome, tipo: novoTipo }]).select().single();
    if (error) { alert('Erro ao criar o órgão: ' + error.message); return; }
    onComitesChange([...comites, data].sort((a: any, b: any) => (a.nome || '').localeCompare(b.nome || '')));
    setNovoNome('');
    addLog('Órgãos', `Órgão criado: ${nome} (${orgaoTipoLabel(novoTipo)})`);
  };

  const resumo = (r?: Regras) => {
    if (!r) return 'Sem regras configuradas';
    const partes: string[] = [];
    if (r.mandato_meses) partes.push(`mandato de ${r.mandato_meses} meses`);
    if (r.renovacao_minima_pct) partes.push(`renovação mínima de ${Number(r.renovacao_minima_pct).toLocaleString('pt-BR')}%`);
    if (r.max_reeleicoes !== null && r.max_reeleicoes !== undefined) partes.push(`${r.max_reeleicoes} reeleição(ões)`);
    if (r.antecedencia_edital_dias) partes.push(`edital com ${r.antecedencia_edital_dias} dias`);
    if (r.quorum_1a_pct || r.quorum_2a_pct || r.quorum_3a_min) partes.push('quórum por chamada');
    return partes.length ? partes.join(' · ') : 'Sem regras configuradas';
  };

  return (
    <div className="space-y-6 animate-in fade-in">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold italic uppercase tracking-tight text-slate-900 flex items-center gap-3">
            <Landmark className="text-amber-600" size={26} /> Órgãos
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            {clientName} · {SEGMENT_LABELS[terms.segment]} — composição institucional e regras de cada órgão.
          </p>
        </div>
        <button onClick={exportarPDF} disabled={loading} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-amber-500 text-[11px] font-bold uppercase tracking-widest disabled:opacity-40">
          <FileDown size={14} /> Composição em PDF
        </button>
      </div>

      {terms.fontePadroes && (
        <div className="flex items-start gap-3 p-4 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900">
          <Info size={16} className="shrink-0 mt-0.5" />
          <p>{terms.fontePadroes} Os valores sugeridos são uma referência: o estatuto da entidade prevalece.</p>
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 text-slate-400 text-sm p-8"><Loader2 className="animate-spin" size={16} /> Carregando…</div>
      ) : (
        <div className="space-y-3">
          {orgaos.map(o => {
            const r = regras[o.key];
            const isOpen = aberto === o.key;
            const sug = sugestao(o.tipo);
            const temSug = Object.values(sug).some(v => v !== null && v !== undefined);
            const rc = resumoComposicao(o.key);
            return (
              <div key={o.key} className="bg-white rounded-xl border border-slate-200 shadow-sm">
                <div className="flex flex-wrap items-center gap-4 p-5">
                  <div className="flex-1 min-w-[240px]">
                    <p className="text-[10px] font-bold uppercase tracking-widest text-amber-600">{o.tipoLabel}</p>
                    <p className="text-lg font-bold italic text-slate-900">{o.nome}</p>
                    <p className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-3">
                      <span>{rc.n} membro{rc.n === 1 ? '' : 's'} em exercício</span>
                      {rc.alertas > 0 && <span className="flex items-center gap-1 text-red-700 font-bold"><AlertTriangle size={12} /> {rc.alertas} vencendo ou vencido{rc.alertas === 1 ? '' : 's'}</span>}
                      <span className="text-slate-400">{resumo(r)}</span>
                    </p>
                  </div>
                  {o.comite && canEdit && (
                    <select
                      value={o.tipo || 'comite'}
                      onChange={e => mudarTipo(o.comite, e.target.value as OrgaoTipo)}
                      className="text-xs border border-slate-200 rounded-lg px-3 py-2 bg-slate-50"
                      aria-label={`Tipo do órgão ${o.nome}`}
                    >
                      {(Object.keys(ORGAO_TIPO_LABELS) as OrgaoTipo[]).map(t => <option key={t} value={t}>{ORGAO_TIPO_LABELS[t]}</option>)}
                    </select>
                  )}
                  <button onClick={() => abrir(o.key, 'composicao')} className={`flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest px-3 py-2 ${isOpen && aba === 'composicao' ? 'text-amber-700' : 'text-slate-600 hover:text-amber-700'}`}>
                    <Users size={14} /> Composição {isOpen && aba === 'composicao' ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </button>
                  <button onClick={() => abrir(o.key, 'regras')} className={`flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest px-3 py-2 ${isOpen && aba === 'regras' ? 'text-amber-700' : 'text-slate-600 hover:text-amber-700'}`}>
                    {canEdit ? 'Regras' : 'Ver regras'} {isOpen && aba === 'regras' ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </button>
                </div>

                {isOpen && aba === 'composicao' && (
                  <div className="border-t border-slate-100 p-5 bg-slate-50/60 rounded-b-xl">
                    <Composicao
                      clientId={clientId} orgaoKey={o.key} orgaoNome={o.nome} regras={r}
                      mandatos={mandatos} members={members} canEdit={canEdit}
                      onChange={setMandatos} addLog={addLog}
                    />
                  </div>
                )}

                {isOpen && aba === 'regras' && (
                  <div className="border-t border-slate-100 p-5 space-y-4 bg-slate-50/60 rounded-b-xl">
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {CAMPOS.map(c => (
                        <label key={c.key} className="block">
                          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">{c.label}</span>
                          <div className="flex items-center gap-2 mt-1">
                            <input
                              type="number" min={0} step={c.step || '1'} disabled={!canEdit}
                              value={(draft as any)[c.key] ?? ''}
                              onChange={e => setDraft(d => ({ ...d, [c.key]: e.target.value }))}
                              className="w-28 border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white disabled:bg-slate-100"
                            />
                            <span className="text-xs text-slate-500">{c.suffix}</span>
                          </div>
                          {c.hint && <span className="text-[10px] text-slate-400">{c.hint}</span>}
                        </label>
                      ))}
                    </div>
                    <label className="block">
                      <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Observações (ex.: artigo do estatuto)</span>
                      <textarea
                        disabled={!canEdit} rows={2}
                        value={draft.obs ?? ''}
                        onChange={e => setDraft(d => ({ ...d, obs: e.target.value }))}
                        className="w-full mt-1 border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white disabled:bg-slate-100"
                      />
                    </label>
                    {canEdit && (
                      <div className="flex flex-wrap gap-3 justify-end">
                        {temSug && (
                          <button onClick={() => setDraft(d => ({ ...d, ...sug }))} className="flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 text-[11px] font-bold uppercase tracking-widest text-slate-700 hover:bg-white">
                            <Wand2 size={14} /> Usar padrões sugeridos
                          </button>
                        )}
                        <button disabled={saving} onClick={() => salvarRegras(o.key, o.nome)} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold uppercase tracking-widest disabled:opacity-50">
                          <Save size={14} /> {saving ? 'Salvando…' : 'Salvar regras'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Conflito de interesses: quem está em dia com a declaração anual (só a secretaria vê) */}
      {canEdit && !loading && (
        <PainelDeclaracoes
          clientId={clientId}
          pessoasEmExercicio={mandatos.filter(m => emExercicio(m)).map(m => ({
            member_id: m.member_id || null, nome: m.nome,
            orgao: orgaos.find(o => o.key === m.orgao_key)?.nome || 'Órgão',
          }))}
        />
      )}

      {canEdit && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-3">
          <h3 className="text-[10px] font-bold uppercase tracking-widest text-slate-500 flex items-center gap-2"><Plus size={13} className="text-amber-600" /> Novo órgão</h3>
          {committeesEnabled ? (
            <div className="flex flex-wrap gap-3">
              <input
                value={novoNome} onChange={e => setNovoNome(e.target.value)}
                placeholder="Ex.: Conselho Fiscal"
                className="flex-1 min-w-[240px] border border-slate-200 rounded-lg px-3 py-2 text-sm"
              />
              <select value={novoTipo} onChange={e => setNovoTipo(e.target.value as OrgaoTipo)} className="text-sm border border-slate-200 rounded-lg px-3 py-2 bg-slate-50" aria-label="Tipo do novo órgão">
                {terms.tiposSugeridos.map(t => <option key={t} value={t}>{ORGAO_TIPO_LABELS[t]}</option>)}
              </select>
              <button onClick={criarOrgao} disabled={!novoNome.trim()} className="px-5 py-2 rounded-lg bg-slate-900 text-amber-500 text-[11px] font-bold uppercase tracking-widest disabled:opacity-40">Criar</button>
            </div>
          ) : (
            <p className="text-xs text-slate-500">Para criar outros órgãos (Conselho Fiscal, Diretoria…) como espaços próprios, o add-on Comitês precisa estar ativo para este cliente.</p>
          )}
          <p className="text-[10px] text-slate-400">Cada órgão vira um espaço próprio, com reuniões, atas e plano de ação isolados. Os membros de cada órgão são definidos no menu Comitês.</p>
        </div>
      )}
    </div>
  );
};
