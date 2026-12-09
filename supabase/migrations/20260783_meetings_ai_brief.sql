-- Resumo de materiais por IA: guarda o resumo executivo (brief) da reunião.
-- Os resumos POR PAUTA ficam no jsonb meetings.pautas[i].ai_summary (sem coluna nova).
-- Coluna simples, nullable; serve dev e prod (não toca internal.*).
alter table public.meetings add column if not exists ai_brief text;
