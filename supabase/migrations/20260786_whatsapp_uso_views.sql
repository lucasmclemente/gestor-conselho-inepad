-- Views de acompanhamento do assistente de WhatsApp (inbound).
-- security_invoker=true → respeitam a RLS da whatsapp_inbound_logs (só SuperAdmin via API);
-- no SQL Editor (postgres) enxergam tudo. Idempotentes.

-- 1) Timeline amigável (pergunta/resposta)
create or replace view public.vw_whatsapp_uso
with (security_invoker = true) as
select
  l.id,
  l.created_at,
  (l.created_at at time zone 'America/Sao_Paulo') as quando_brt,
  l.client_id,
  l.member_email as conselheiro,
  l.phone,
  case l.direction when 'in' then 'pergunta' else 'resposta' end as tipo,
  l.direction,
  l.intent,
  l.body as mensagem
from public.whatsapp_inbound_logs l;

-- 2) Resumo por conselheiro (quem usa e quanto)
create or replace view public.vw_whatsapp_resumo
with (security_invoker = true) as
select
  l.client_id,
  l.member_email as conselheiro,
  count(*) filter (where l.direction = 'in')  as perguntas,
  count(*) filter (where l.direction = 'out') as respostas,
  (min(l.created_at) at time zone 'America/Sao_Paulo') as primeira_interacao,
  (max(l.created_at) at time zone 'America/Sao_Paulo') as ultima_interacao
from public.whatsapp_inbound_logs l
group by l.client_id, l.member_email;
