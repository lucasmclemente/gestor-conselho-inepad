import React, { useState } from 'react';
import { supabase } from '../services/supabaseClient';
import { ShieldCheck, Send, CheckCircle2, Building2 } from 'lucide-react';

const TYPES = [
  { v: 'confirmacao_acesso', l: 'Confirmação de tratamento / Acesso aos meus dados' },
  { v: 'correcao', l: 'Correção de dados' },
  { v: 'eliminacao', l: 'Eliminação de dados' },
  { v: 'portabilidade', l: 'Portabilidade de dados' },
  { v: 'revogacao', l: 'Revogação de consentimento' },
  { v: 'outro', l: 'Outro' },
];

export const PublicTitularRequest = () => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [requestType, setRequestType] = useState('confirmacao_acesso');
  const [clientHint, setClientHint] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState('');

  const submit = async () => {
    setErr('');
    if (!name.trim() || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) {
      setErr('Informe seu nome e um e-mail válido.');
      return;
    }
    setSending(true);
    try {
      const { data, error } = await supabase.functions.invoke('titular-request', {
        body: { name: name.trim(), email: email.trim(), requestType, clientHint: clientHint.trim(), message: message.trim() },
      });
      if (error) {
        let detail = error.message || 'Falha ao enviar.';
        try { const ctx = await (error as any)?.context?.json?.(); if (ctx?.error) detail = ctx.error; } catch {}
        throw new Error(detail);
      }
      if ((data as any)?.ok) setDone(true);
      else throw new Error('Não foi possível registrar o pedido.');
    } catch (e: any) {
      setErr(e?.message || 'Falha ao enviar. Tente novamente.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="bg-slate-900 border-b-4 border-amber-600">
        <div className="max-w-2xl mx-auto px-6 py-12 text-center">
          <p className="text-amber-500 text-[11px] font-bold uppercase tracking-[3px]">Boardplan · INEPAD Governança e Sucessão</p>
          <h1 className="text-white text-3xl font-black italic mt-3 tracking-tight">Canal do Titular de Dados</h1>
          <p className="text-slate-300 text-sm mt-3 leading-relaxed">
            Exerça seus direitos previstos na LGPD (Art. 18). Seu pedido será registrado e encaminhado ao
            nosso Encarregado (DPO), que responderá no prazo legal.
          </p>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-6 py-10">
        {done ? (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-10 text-center">
            <CheckCircle2 size={48} className="mx-auto text-emerald-500 mb-3" />
            <p className="font-black text-slate-800 text-lg italic">Pedido registrado</p>
            <p className="text-sm text-slate-500 mt-2">
              Recebemos sua solicitação e o Encarregado entrará em contato pelo e-mail informado.
              Guardamos o registro do seu pedido para acompanhamento do prazo de atendimento.
            </p>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8">
            <div className="space-y-4">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-1">Nome completo *</label>
                <input value={name} onChange={e => setName(e.target.value)} className="w-full border border-slate-200 rounded-xl px-4 py-3 text-sm outline-none focus:border-amber-400" />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-1">E-mail *</label>
                <input type="email" value={email} onChange={e => setEmail(e.target.value)} className="w-full border border-slate-200 rounded-xl px-4 py-3 text-sm outline-none focus:border-amber-400" />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-1">Tipo de pedido *</label>
                <select value={requestType} onChange={e => setRequestType(e.target.value)} className="w-full border border-slate-200 rounded-xl px-4 py-3 text-sm outline-none focus:border-amber-400 bg-white">
                  {TYPES.map(t => <option key={t.v} value={t.v}>{t.l}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-1">Empresa / Conselho (se souber)</label>
                <input value={clientHint} onChange={e => setClientHint(e.target.value)} placeholder="Ajuda a localizar seus dados" className="w-full border border-slate-200 rounded-xl px-4 py-3 text-sm outline-none focus:border-amber-400" />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-1">Mensagem</label>
                <textarea value={message} onChange={e => setMessage(e.target.value)} rows={4} className="w-full border border-slate-200 rounded-xl px-4 py-3 text-sm outline-none focus:border-amber-400 resize-none" />
              </div>

              {err && <p className="text-sm text-red-500 font-semibold">{err}</p>}

              <button onClick={submit} disabled={sending} className="w-full bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white font-bold uppercase tracking-widest text-xs rounded-xl py-3.5 flex items-center justify-center gap-2 transition-colors">
                <Send size={15} /> {sending ? 'Enviando…' : 'Enviar pedido'}
              </button>

              <p className="text-[11px] text-slate-400 leading-relaxed flex items-start gap-1.5 pt-1">
                <ShieldCheck size={13} className="shrink-0 mt-0.5" />
                Poderemos solicitar informações adicionais para confirmar sua identidade antes de atender ao pedido,
                protegendo seus dados contra acesso indevido.
              </p>
            </div>
          </div>
        )}
      </div>

      <div className="border-t border-slate-200 py-6 text-center">
        <p className="text-[11px] text-slate-400 flex items-center justify-center gap-1.5"><Building2 size={13} /> Canal do Titular · Boardplan • INEPAD Governança e Sucessão</p>
      </div>
    </div>
  );
};
