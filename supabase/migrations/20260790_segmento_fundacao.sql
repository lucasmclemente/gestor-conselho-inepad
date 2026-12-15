-- ============================================================
-- MVP Cooperativas e Filantrópicas — F0: FUNDAÇÃO (segmento + tipos de órgão + regras)
-- Plano: PLANO-cooperativas-filantropicas.md (§3).
--
-- Aditiva, idempotente e PORTÁVEL (prod + develop): não toca policy do núcleo
-- (meetings/members/audit), só cria colunas novas e UMA tabela nova de governança
-- que usa os helpers jwt_* (iguais nos dois ambientes, como a governança já faz).
--
-- Compat: clients.segment default 'empresa' e comites.tipo default 'comite' →
-- comportamento 100% inalterado para quem já existe.
-- ============================================================

-- 1) Segmento do cliente (decide terminologia e menu "Órgãos")
alter table public.clients add column if not exists segment text not null default 'empresa';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'clients_segment_chk') then
    alter table public.clients add constraint clients_segment_chk
      check (segment in ('empresa','cooperativa','fundacao','associacao'));
  end if;
end $$;
comment on column public.clients.segment is
  'Segmento do cliente: empresa (padrão) | cooperativa | fundacao | associacao. Muda terminologia e libera o menu Órgãos.';

-- 2) Tipo de órgão para cada espaço (comitê). O órgão PRINCIPAL continua sendo comite_id IS NULL.
alter table public.comites add column if not exists tipo text not null default 'comite';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'comites_tipo_chk') then
    alter table public.comites add constraint comites_tipo_chk
      check (tipo in ('comite','conselho_fiscal','diretoria','conselho_curador','conselho_etica','conselho_tecnico','colegiado'));
  end if;
end $$;
comment on column public.comites.tipo is
  'Tipo do órgão: comite | conselho_fiscal | diretoria | conselho_curador | conselho_etica | conselho_tecnico | colegiado.';

-- 3) Regras por órgão (mandato, renovação, edital, quórum). Tudo opcional/configurável:
--    os padrões legais (ex.: Lei 5.764 p/ cooperativas) são SUGERIDOS no front, nunca impostos aqui.
create table if not exists public.orgao_regras (
  id                        uuid primary key default gen_random_uuid(),
  client_id                 text not null,
  orgao_key                 text not null,          -- 'principal' ou o uuid (texto) de public.comites
  mandato_meses             integer check (mandato_meses is null or mandato_meses between 1 and 120),
  renovacao_minima_pct      numeric(5,2) check (renovacao_minima_pct is null or renovacao_minima_pct between 0 and 100),
  max_reeleicoes            integer check (max_reeleicoes is null or max_reeleicoes between 0 and 20),
  antecedencia_edital_dias  integer check (antecedencia_edital_dias is null or antecedencia_edital_dias between 0 and 120),
  quorum_1a_pct             numeric(5,2) check (quorum_1a_pct is null or quorum_1a_pct between 0 and 100),
  quorum_2a_pct             numeric(5,2) check (quorum_2a_pct is null or quorum_2a_pct between 0 and 100),
  quorum_3a_min             integer check (quorum_3a_min is null or quorum_3a_min >= 0),
  obs                       text,
  updated_at                timestamptz not null default now(),
  unique (client_id, orgao_key)
);
create index if not exists idx_orgao_regras_client on public.orgao_regras (client_id);
alter table public.orgao_regras enable row level security;

-- Leitura: quem lê governança no cliente da linha. Escrita: Adm/Sec/Super do cliente.
drop policy if exists orgao_regras_select on public.orgao_regras;
create policy orgao_regras_select on public.orgao_regras for select to authenticated
  using ( public.gov_tenant_visible(client_id) and public.can_read_governance(client_id) );

drop policy if exists orgao_regras_write on public.orgao_regras;
create policy orgao_regras_write on public.orgao_regras for all to authenticated
  using ( public.gov_tenant_visible(client_id) and public.can_write_governance(client_id) )
  with check ( public.gov_tenant_visible(client_id) and public.can_write_governance(client_id) );

grant select, insert, update, delete on public.orgao_regras to authenticated;

-- 4) Gate de MFA (mesma regra das demais 43 tabelas sensíveis — migração 20260774)
do $$ begin
  if to_regprocedure('public.mfa_satisfied()') is not null then
    drop policy if exists require_mfa_aal2 on public.orgao_regras;
    create policy require_mfa_aal2 on public.orgao_regras as restrictive to authenticated
      using ( (select public.mfa_satisfied()) )
      with check ( (select public.mfa_satisfied()) );
  end if;
end $$;
