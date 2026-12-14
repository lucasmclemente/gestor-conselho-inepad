-- ============================================================
-- Views de acompanhamento do CUSTO DE IA por cliente (ai_usage).
-- security_invoker=true → respeitam a RLS de ai_usage (no SQL Editor você vê tudo).
-- custo_brl_aprox usa um câmbio FIXO de referência (ajuste o 5.6 se quiser).
-- ============================================================

-- Resumo por cliente: custo total e dos últimos 30 dias
create or replace view public.vw_ia_custo_cliente
with (security_invoker = true) as
select
  u.client_id,
  coalesce(c.name, u.client_id)                                                   as conselho,
  count(*)                                                                        as chamadas_total,
  round(sum(u.cost_usd), 4)                                                       as custo_usd_total,
  round(sum(u.cost_usd) * 5.6, 2)                                                 as custo_brl_total,
  round(coalesce(sum(u.cost_usd) filter (where u.created_at >= now() - interval '30 days'), 0), 4) as custo_usd_30d,
  round(coalesce(sum(u.cost_usd) filter (where u.created_at >= now() - interval '30 days'), 0) * 5.6, 2) as custo_brl_30d,
  max(u.created_at)                                                               as ultimo_uso
from public.ai_usage u
left join public.clients c on c.client_id = u.client_id
group by u.client_id, coalesce(c.name, u.client_id);

-- Detalhe por cliente × mês × recurso (feature)
create or replace view public.vw_ia_custo_mensal
with (security_invoker = true) as
select
  u.client_id,
  coalesce(c.name, u.client_id)              as conselho,
  date_trunc('month', u.created_at)::date    as mes,
  u.feature,
  count(*)                                   as chamadas,
  sum(u.input_tokens)                        as input_tokens,
  sum(u.output_tokens)                       as output_tokens,
  round(sum(u.cost_usd), 4)                  as custo_usd,
  round(sum(u.cost_usd) * 5.6, 2)            as custo_brl_aprox
from public.ai_usage u
left join public.clients c on c.client_id = u.client_id
group by u.client_id, coalesce(c.name, u.client_id), date_trunc('month', u.created_at), u.feature;
