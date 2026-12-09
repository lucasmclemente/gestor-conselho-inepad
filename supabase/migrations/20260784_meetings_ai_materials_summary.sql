-- Resumo por IA dos materiais da ABA GERAL da reunião (meeting.materiais).
-- Os resumos por pauta ficam no jsonb pautas[i].ai_summary; o brief em ai_brief.
-- Coluna simples, nullable; serve dev e prod (não toca internal.*).
alter table public.meetings add column if not exists ai_materials_summary text;
