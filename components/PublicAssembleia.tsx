import React, { useEffect, useState } from 'react';
import { supabase } from '../services/supabaseClient';

// Página do PARTICIPANTE da assembleia (sem login) — acessada pelo link pessoal ?assembleia=TOKEN.
// Feita para celular: registra presença (no local ou a distância) e vota nas votações abertas.
// Atualiza sozinha a cada 4 s (a mesa abre/encerra as votações ao vivo).

const fmtData = (s?: string) => (s ? new Date(s + 'T00:00:00').toLocaleDateString('pt-BR') : '');

export const PublicAssembleia: React.FC<{ token: string }> = ({ token }) => {
  const [info, setInfo] = useState<any>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [escolha, setEscolha] = useState<Record<string, string>>({});
  const [aviso, setAviso] = useState('');

  const call = async (body: any) => {
    const { data, error } = await supabase.functions.invoke('assembleia-public', { body: { token, ...body } });
    if (data?.error) throw new Error(data.error);
    if (error) {
      let msg = error.message;
      try { const j = await (error as any).context?.json?.(); if (j?.error) msg = j.error; } catch { /* */ }
      throw new Error(msg);
    }
    return data;
  };

  const load = async () => {
    try { setInfo(await call({ action: 'info' })); setErr(''); }
    catch (e: any) { if (!info) setErr(e?.message || 'Link indisponível.'); }
  };
  useEffect(() => { load(); const t = setInterval(load, 4000); return () => clearInterval(t); }, [token]);

  const checkin = async (via: 'local' | 'online') => {
    setBusy('checkin'); setAviso('');
    try { await call({ action: 'checkin', via }); await load(); }
    catch (e: any) { setAviso(e?.message || 'Erro ao registrar presença.'); }
    finally { setBusy(null); }
  };

  const votar = async (v: any) => {
    const opcao = escolha[v.id];
    if (!opcao) return;
    if (!confirm(`Confirmar seu voto: "${opcao}"?\nDepois de confirmado, o voto não pode ser alterado.`)) return;
    setBusy(v.id); setAviso('');
    try { await call({ action: 'votar', votacaoId: v.id, opcao }); await load(); }
    catch (e: any) { setAviso(e?.message || 'Erro ao votar.'); await load(); }
    finally { setBusy(null); }
  };

  if (err && !info) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-8 max-w-md text-center">
          <p className="text-sm font-bold text-slate-800">{err}</p>
          <p className="text-xs text-slate-500 mt-2">Confira se abriu o link completo enviado para você ou procure a secretaria.</p>
        </div>
      </div>
    );
  }
  if (!info) return <div className="min-h-screen bg-slate-100 flex items-center justify-center text-amber-600 font-bold italic uppercase tracking-widest text-sm">Carregando…</div>;

  const a = info.assembleia;
  const pres = info.presenca;
  const vots: any[] = info.votacoes || [];
  const abertas = vots.filter(v => v.status === 'aberta');
  const encerradas = vots.filter(v => v.status === 'encerrada');

  return (
    <div className="min-h-screen bg-slate-100">
      <header className="bg-slate-900 text-white px-5 py-5">
        <p className="text-[10px] font-bold uppercase tracking-widest text-amber-500">{a.tipo === 'colegiado' ? 'Reunião do colegiado' : `Assembleia ${a.tipo}`}</p>
        <h1 className="text-lg font-bold italic mt-1 leading-tight">{a.titulo}</h1>
        <p className="text-xs text-slate-300 mt-1">{fmtData(a.data)}{a.local ? ` · ${a.local}` : ''}</p>
      </header>

      <main className="max-w-lg mx-auto p-4 space-y-4">
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
          <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Participante</p>
          <p className="text-base font-bold text-slate-800">{info.participante.nome}</p>
          {!info.participante.apto && <p className="text-xs text-red-600 mt-1">Seu cadastro não está apto a votar. Procure a secretaria.</p>}
        </div>

        {Array.isArray(a.ordem_do_dia) && a.ordem_do_dia.length > 0 && (
          <details className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
            <summary className="text-[10px] font-bold uppercase tracking-widest text-slate-400 cursor-pointer">Ordem do dia ({a.ordem_do_dia.length})</summary>
            <ol className="list-decimal pl-5 mt-2 space-y-1 text-sm text-slate-700">
              {a.ordem_do_dia.map((t: string, i: number) => <li key={i}>{t}</li>)}
            </ol>
          </details>
        )}

        {aviso && <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl p-3">{aviso}</div>}

        {/* Presença */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
          <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Presença</p>
          {pres ? (
            <p className="text-sm font-bold text-emerald-700 mt-1">✓ Presença registrada {pres.via === 'online' ? '(a distância)' : '(no local)'} às {new Date(pres.checkin_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</p>
          ) : a.status === 'convocada' ? (
            <p className="text-sm text-slate-600 mt-1">O credenciamento abre quando a mesa abrir a assembleia. Deixe esta página aberta: ela se atualiza sozinha.</p>
          ) : a.status === 'encerrada' ? (
            <p className="text-sm text-slate-600 mt-1">A assembleia foi encerrada.</p>
          ) : (
            <div className="mt-2 space-y-2">
              <button disabled={busy === 'checkin'} onClick={() => checkin('local')} className="w-full bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-lg py-3 text-sm disabled:opacity-50">Estou no local da assembleia</button>
              <button disabled={busy === 'checkin'} onClick={() => checkin('online')} className="w-full bg-slate-900 text-amber-500 font-bold rounded-lg py-3 text-sm disabled:opacity-50">Estou participando a distância</button>
            </div>
          )}
          {a.link_online && a.status !== 'encerrada' && (
            <a href={a.link_online} target="_blank" rel="noreferrer" className="block text-xs text-amber-700 font-bold mt-3 underline">Abrir a transmissão / sala online</a>
          )}
        </div>

        {/* Votações abertas */}
        {pres && abertas.map(v => (
          <div key={v.id} className="bg-white rounded-xl border-2 border-amber-400 shadow-sm p-4">
            <p className="text-[10px] font-bold uppercase tracking-widest text-amber-600">Votação aberta {v.tipo === 'secreta' ? '· voto secreto' : '· voto nominal'}</p>
            <p className="text-base font-bold text-slate-800 mt-1">{v.titulo}</p>
            {v.votei ? (
              <p className="text-sm font-bold text-emerald-700 mt-3">✓ Voto registrado{v.meu_voto ? `: ${v.meu_voto}` : ' (secreto)'}</p>
            ) : (
              <div className="mt-3 space-y-2">
                {(v.opcoes || []).map((o: string) => (
                  <label key={o} className={`flex items-center gap-3 border rounded-lg p-3 cursor-pointer ${escolha[v.id] === o ? 'border-amber-500 bg-amber-50' : 'border-slate-200'}`}>
                    <input type="radio" name={v.id} checked={escolha[v.id] === o} onChange={() => setEscolha(s => ({ ...s, [v.id]: o }))} />
                    <span className="text-sm font-bold text-slate-800">{o}</span>
                  </label>
                ))}
                <button disabled={!escolha[v.id] || busy === v.id} onClick={() => votar(v)} className="w-full bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-lg py-3 text-sm disabled:opacity-40">Confirmar voto</button>
                {v.tipo === 'secreta' && <p className="text-[11px] text-slate-500">Voto secreto: o sistema registra que você votou, mas não guarda em quem.</p>}
              </div>
            )}
          </div>
        ))}
        {pres && a.status === 'aberta' && abertas.length === 0 && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 text-sm text-slate-600">Nenhuma votação aberta agora. Quando a mesa abrir, ela aparece aqui.</div>
        )}

        {/* Resultados */}
        {encerradas.length > 0 && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
            <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Resultados</p>
            <ul className="mt-2 space-y-3">
              {encerradas.map(v => {
                const tot = Object.values(v.resultado || {}).reduce((s: number, n: any) => s + n, 0) as number;
                return (
                  <li key={v.id}>
                    <p className="text-sm font-bold text-slate-800">{v.titulo}</p>
                    {(v.opcoes || []).map((o: string) => {
                      const n = (v.resultado || {})[o] || 0;
                      return <p key={o} className="text-xs text-slate-600">{o}: <b>{n}</b>{tot ? ` (${Math.round((n / tot) * 100)}%)` : ''}</p>;
                    })}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        <p className="text-center text-[10px] text-slate-400 pb-6">Boardplan · link pessoal e intransferível</p>
      </main>
    </div>
  );
};
