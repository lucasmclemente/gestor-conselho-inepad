import React, { useState } from 'react';
import { ShieldCheck } from 'lucide-react';

// Modal de ciência (LGPD) no 1º login: o usuário confirma ciência da Política de Privacidade
// e dos Termos de Uso. O aceite é registrado (tabela user_consents) pelo App.
export const ConsentModal: React.FC<{ userName?: string; saving?: boolean; onAccept: () => void }> = ({ userName, saving, onAccept }) => {
  const [checked, setChecked] = useState(false);

  return (
    <div className="fixed inset-0 z-[90] bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full p-6 sm:p-8">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-100 flex items-center justify-center">
            <ShieldCheck size={22} className="text-amber-600" />
          </div>
          <h2 className="text-lg font-black italic text-slate-800">Privacidade e Termos</h2>
        </div>

        <p className="text-sm text-slate-600 leading-relaxed">
          {userName ? `Olá, ${userName}. ` : ''}Antes de continuar, confirme que você está ciente de como o
          Boardplan trata os dados pessoais. O tratamento observa a <b>LGPD</b> e está descrito na nossa
          <b> Política de Privacidade</b> e nos <b>Termos de Uso</b>.
        </p>

        <label className="flex items-start gap-2.5 mt-5 cursor-pointer select-none">
          <input type="checkbox" checked={checked} onChange={e => setChecked(e.target.checked)} className="w-4 h-4 accent-amber-600 mt-0.5" />
          <span className="text-sm text-slate-700 leading-snug">
            Declaro ciência da Política de Privacidade e dos Termos de Uso do Boardplan.
          </span>
        </label>

        <button
          onClick={onAccept}
          disabled={!checked || saving}
          className="w-full mt-6 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold uppercase tracking-widest text-xs rounded-xl py-3.5 transition-colors"
        >
          {saving ? 'Registrando…' : 'Concordar e continuar'}
        </button>
      </div>
    </div>
  );
};
