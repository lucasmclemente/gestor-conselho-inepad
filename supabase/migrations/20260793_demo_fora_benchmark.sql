-- ============================================================================
-- Contas DEMO fora do benchmark anônimo e do relatório "Estado da Governança"
-- ----------------------------------------------------------------------------
-- As contas de demonstração (client_id DEMO_*) têm maturidade e selo fictícios.
-- Sem este filtro, elas entrariam na média/percentil que os clientes reais veem
-- (benchmark_maturity) e no relatório consolidado da INEPAD (governance_report).
-- Recria as duas funções IDÊNTICAS às de produção, só com o filtro client_id not like 'DEMO\_%'.
-- Roda igual em develop e produção.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.benchmark_maturity(my_overall integer DEFAULT NULL::integer, my_delta integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with latest as (
    select distinct on (client_id) client_id, overall, pillars
    from public.maturity_history
    where client_id not like 'DEMO\_%'
    order by client_id, snapshot_date desc, created_at desc
  ),
  agg as (
    select count(*)::int as n,
           round(avg(overall))::int as avg,
           round(percentile_cont(0.5)  within group (order by overall))::int as median,
           round(percentile_cont(0.25) within group (order by overall))::int as p25,
           round(percentile_cont(0.75) within group (order by overall))::int as p75,
           case when my_overall is null then null
                else round(100.0 * count(*) filter (where overall <= my_overall) / nullif(count(*), 0))::int
           end as my_percentile
    from latest
  ),
  pil as (
    select coalesce(jsonb_agg(jsonb_build_object('key', key, 'avg', a) order by key), '[]'::jsonb) as pillars
    from (
      select p->>'key' as key, round(avg((p->>'score')::numeric))::int as a
      from latest, jsonb_array_elements(pillars) p
      where (p->>'score') is not null
      group by p->>'key'
    ) q
  ),
  bounds as (
    select client_id,
      (array_agg(overall order by snapshot_date asc,  created_at asc))[1]  as first_overall,
      (array_agg(overall order by snapshot_date desc, created_at desc))[1] as last_overall,
      min(snapshot_date) as first_date,
      max(snapshot_date) as last_date,
      count(*) as n_snaps
    from public.maturity_history
    where client_id not like 'DEMO\_%'
    group by client_id
  ),
  evo as (
    select (last_overall - first_overall) as delta
    from bounds
    where n_snaps >= 2 and (last_date - first_date) >= 21
  ),
  evo_agg as (
    select count(*)::int as n,
      case when my_delta is null then null
           else round(100.0 * count(*) filter (where delta <= my_delta) / nullif(count(*), 0))::int
      end as my_pct
    from evo
  )
  select case
    when public.jwt_role() not in ('SuperAdmin', 'Administrador', 'Secretário', 'Certificador')
      then jsonb_build_object('error', 'forbidden')
    when (select n from agg) < 5
      then jsonb_build_object('n', (select n from agg), 'insufficient', true, 'min_n', 5)
    else jsonb_build_object(
      'n',            (select n from agg),
      'avg',          (select avg from agg),
      'median',       (select median from agg),
      'p25',          (select p25 from agg),
      'p75',          (select p75 from agg),
      'my_percentile',(select my_percentile from agg),
      'pillars',      (select pillars from pil),
      'evolution', case
        when (select n from evo_agg) < 5 then jsonb_build_object('insufficient', true, 'n', (select n from evo_agg))
        else jsonb_build_object('n', (select n from evo_agg), 'my_percentile', (select my_pct from evo_agg))
      end
    )
  end;
$function$;

CREATE OR REPLACE FUNCTION public.governance_report()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with latest as (
    select distinct on (client_id) client_id, overall, pillars
    from public.maturity_history
    where client_id not like 'DEMO\_%'
    order by client_id, snapshot_date desc, created_at desc
  ),
  base as (
    select count(*)::int as n,
           round(avg(overall))::int as avg,
           round(percentile_cont(0.5)  within group (order by overall))::int as median,
           round(percentile_cont(0.25) within group (order by overall))::int as p25,
           round(percentile_cont(0.75) within group (order by overall))::int as p75,
           min(overall)::int as mn, max(overall)::int as mx
    from latest
  ),
  bands as (
    select coalesce(jsonb_object_agg(band, cnt), '{}'::jsonb) as obj from (
      select case
        when overall >= 80 then 'avancado'
        when overall >= 60 then 'estruturado'
        when overall >= 40 then 'em_desenvolvimento'
        when overall >= 20 then 'em_estruturacao'
        else 'inicial' end as band,
        count(*) as cnt
      from latest group by 1
    ) q
  ),
  pil as (
    select coalesce(jsonb_agg(jsonb_build_object('key', key, 'avg', a) order by key), '[]'::jsonb) as pillars from (
      select p->>'key' as key, round(avg((p->>'score')::numeric))::int as a
      from latest, jsonb_array_elements(pillars) p
      where (p->>'score') is not null
      group by 1
    ) q
  ),
  top_seal as (
    select distinct on (client_id) client_id, level
    from public.governance_seals
    where status = 'valido' and valid_until > now() and client_id not like 'DEMO\_%'
    order by client_id, case level when 'ouro' then 3 when 'prata' then 2 else 1 end desc
  ),
  seals as (
    select coalesce(jsonb_object_agg(level, cnt), '{}'::jsonb) as obj, coalesce(sum(cnt), 0)::int as total from (
      select level, count(*) as cnt from top_seal group by level
    ) q
  ),
  bounds as (
    select client_id,
      (array_agg(overall order by snapshot_date asc,  created_at asc))[1]  as first_o,
      (array_agg(overall order by snapshot_date desc, created_at desc))[1] as last_o,
      min(snapshot_date) as fd, max(snapshot_date) as ld, count(*) as ns
    from public.maturity_history where client_id not like 'DEMO\_%' group by client_id
  ),
  evo as (
    select (last_o - first_o) as delta from bounds where ns >= 2 and (ld - fd) >= 21
  ),
  evoagg as (
    select count(*)::int as n,
           count(*) filter (where delta > 0)::int as improved,
           round(avg(delta))::int as avg_delta,
           round(percentile_cont(0.5) within group (order by delta))::int as median_delta
    from evo
  )
  select case
    when public.jwt_role() not in ('SuperAdmin', 'Certificador')
      then jsonb_build_object('error', 'forbidden')
    when (select n from base) < 5
      then jsonb_build_object('n', (select n from base), 'insufficient', true, 'min_n', 5)
    else jsonb_build_object(
      'n', (select n from base),
      'avg', (select avg from base), 'median', (select median from base),
      'p25', (select p25 from base), 'p75', (select p75 from base),
      'min', (select mn from base), 'max', (select mx from base),
      'bands', (select obj from bands),
      'pillars', (select pillars from pil),
      'seals', jsonb_build_object('by_level', (select obj from seals), 'total', (select total from seals)),
      'evolution', case
        when (select n from evoagg) < 3 then jsonb_build_object('insufficient', true, 'n', (select n from evoagg))
        else jsonb_build_object('n', (select n from evoagg), 'improved', (select improved from evoagg), 'avg_delta', (select avg_delta from evoagg), 'median_delta', (select median_delta from evoagg))
      end
    )
  end;
$function$;
