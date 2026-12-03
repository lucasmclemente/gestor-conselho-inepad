import React, { useEffect, useState } from 'react';
import { Cookie } from 'lucide-react';

// Banner de cookies — versão "A" (aviso simples). O Boardplan usa apenas cookies essenciais
// (segurança do Cloudflare) e analytics sem cookie; por isso basta ciência, sem botões de
// consentimento. A escolha é lembrada no localStorage (conveniência por dispositivo).
const KEY = 'bp_cookie_notice_v1';

export const CookieBanner = () => {
  const [show, setShow] = useState(false);

  useEffect(() => {
    try { if (!localStorage.getItem(KEY)) setShow(true); } catch { /* storage bloqueado: não mostra */ }
  }, []);

  const dismiss = () => {
    try { localStorage.setItem(KEY, new Date().toISOString()); } catch { /* ignora */ }
    setShow(false);
  };

  if (!show) return null;

  return (
    <div className="fixed bottom-0 inset-x-0 z-[70] px-4 pb-4 pointer-events-none">
      <div className="pointer-events-auto max-w-3xl mx-auto bg-slate-900 text-slate-200 rounded-2xl shadow-xl border border-slate-700 p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center gap-3">
        <Cookie size={20} className="text-amber-500 shrink-0" />
        <p className="text-xs leading-relaxed flex-1">
          Utilizamos <b className="text-white">cookies essenciais</b> para manter sua sessão e proteger a plataforma.
          Ao continuar, você concorda com o uso desses cookies. Saiba mais na nossa Política de Cookies.
        </p>
        <button onClick={dismiss} className="shrink-0 bg-amber-600 hover:bg-amber-700 text-white font-bold uppercase tracking-widest text-[11px] rounded-xl px-5 py-2.5 transition-colors w-full sm:w-auto">
          Entendi
        </button>
      </div>
    </div>
  );
};
