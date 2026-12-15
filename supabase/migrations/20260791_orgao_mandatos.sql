-- ============================================================
-- MVP Cooperativas e Filantrópicas — F1: MANDATOS E ELEIÇÕES
-- Plano: PLANO-cooperativas-filantropicas.md (§4).
--
-- Aditiva, idempotente e PORTÁVEL (prod + develop): UMA tabela nova de governança
-- com os helpers jwt_* (iguais nos dois ambientes). Não toca o núcleo.
-- ⚠ Confira no topo do SQL Editor em QUAL projeto está rodando.
-- ============================================================

create table if not exists public.orgao_mandatos (
  id                    uuid primary key default gen_random_uuid(),
  client_id             text not null,
  orgao_key             text not null,                 -- 'principal' ou o uuid (texto) de public.comites
  member_id             uuid,                          -- opcional: suplente/curador pode não ter login
  nome                  text not null,
  cargo                 text not null default 'Conselheiro',
  forma                 text not null default 'eleito' check (forma in ('eleito','indicado','nato')),
  indicado_por          text,                          -- entidade que indicou (quando forma='indicado')
  inicio                date not null,
  fim                   date,                          -- null = indeterminado
  status                text not null default 'vigente' check (status in ('vigente','encerrado','renunciou','substituido')),
  eleicao_data          date,                          -- data da eleição/indicação que originou o mandato
  eleito_em_meeting_id  uuid,                          -- reunião/assembleia que elegeu (F3 preenche)
  obs                   text,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  check (fim is null or fim >= inicio)
);
create index if not exists idx_orgao_mandatos_client on public.orgao_mandatos (client_id);
create index if not exists idx_orgao_mandatos_orgao  on public.orgao_mandatos (client_id, orgao_key, status);
alter table public.orgao_mandatos enable row level security;

-- Leitura: quem lê governança no cliente. Escrita: Adm/Sec/Super do cliente.
drop policy if exists orgao_mandatos_select on public.orgao_mandatos;
create policy orgao_mandatos_select on public.orgao_mandatos for select to authenticated
  using ( public.gov_tenant_visible(client_id) and public.can_read_governance(client_id) );

drop policy if exists orgao_mandatos_write on public.orgao_mandatos;
create policy orgao_mandatos_write on public.orgao_mandatos for all to authenticated
  using ( public.gov_tenant_visible(client_id) and public.can_write_governance(client_id) )
  with check ( public.gov_tenant_visible(client_id) and public.can_write_governance(client_id) );

grant select, insert, update, delete on public.orgao_mandatos to authenticated;

-- Gate de MFA (mesma regra das demais tabelas sensíveis — migração 20260774)
do $$ begin
  if to_regprocedure('public.mfa_satisfied()') is not null then
    drop policy if exists require_mfa_aal2 on public.orgao_mandatos;
    create policy require_mfa_aal2 on public.orgao_mandatos as restrictive to authenticated
      using ( (select public.mfa_satisfied()) )
      with check ( (select public.mfa_satisfied()) );
  end if;
end $$;
