-- F3 (MVP Cooperativas e Filantrópicas) — Assembleia e colegiados ampliados: NÚCLEO AO VIVO.
-- Base de participantes (cooperados/associados/membros de colegiado, SEM login no Boardplan),
-- assembleias, presenças (check-in presencial ou online), quórum e votações abertas/secretas.
--
-- Os participantes acessam por LINK PESSOAL (token HMAC, k:'assembleia'), via Edge Function
-- `assembleia-public` (service role). Por isso as tabelas de voto NÃO têm policy de INSERT:
-- o voto entra só pela função public.assembleia_registrar_voto (SECURITY DEFINER, só service_role).
--
-- Voto SECRETO: assembleia_votou guarda QUEM votou; assembleia_votos_secretos guarda O QUE foi votado,
-- sem participante e sem horário — as duas linhas nascem na mesma transação e não há como ligá-las.
--
-- Leitura/escrita da gestão: Adm/Sec/Super do cliente (can_write_governance). Mesmo padrão de
-- isolamento (gov_tenant_visible) e MFA (require_mfa_aal2) das demais tabelas sensíveis.
-- Roda igual na develop e na produção (os helpers existem nos dois ambientes).

-- 1) Base de participantes --------------------------------------------------------------------
create table if not exists public.participantes_base (
  id          uuid primary key default gen_random_uuid(),
  client_id   text not null,
  grupo       text not null default 'cooperados',   -- ex.: cooperados | associados | o nome de um colegiado
  nome        text not null,
  documento   text,                                 -- CPF/matrícula (dado pessoal: mascarado na UI)
  email       text,
  telefone    text,
  situacao    text not null default 'ativo' check (situacao in ('ativo', 'desligado', 'eliminado')),
  apto_votar  boolean not null default true,
  obs         text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists idx_participantes_client_grupo on public.participantes_base (client_id, grupo);
create unique index if not exists uq_participantes_doc on public.participantes_base (client_id, grupo, documento) where documento is not null;

-- 2) Assembleias --------------------------------------------------------------------------------
create table if not exists public.assembleias (
  id            uuid primary key default gen_random_uuid(),
  client_id     text not null,
  titulo        text not null,
  tipo          text not null default 'AGO' check (tipo in ('AGO', 'AGE', 'colegiado', 'outra')),
  grupo         text not null default 'cooperados',
  data          date not null,
  local         text,
  link_online   text,
  -- [{ n: 1, hora: '08:00', tipo: 'pct'|'min', valor: 66.67 }] — vem das regras do órgão, editável
  chamadas      jsonb not null default '[]'::jsonb,
  status        text not null default 'convocada' check (status in ('convocada', 'aberta', 'encerrada')),
  meeting_id    uuid,                               -- (encerramento) reunião vinculada p/ ata
  aberta_em     timestamptz,
  encerrada_em  timestamptz,
  created_at    timestamptz not null default now()
);
create index if not exists idx_assembleias_client on public.assembleias (client_id, data desc);

-- 3) Presenças ----------------------------------------------------------------------------------
create table if not exists public.assembleia_presencas (
  assembleia_id   uuid not null references public.assembleias (id) on delete cascade,
  participante_id uuid not null references public.participantes_base (id) on delete cascade,
  client_id       text not null,
  via             text not null check (via in ('secretaria', 'local', 'online')),
  checkin_em      timestamptz not null default now(),
  primary key (assembleia_id, participante_id)
);

-- 4) Votações -----------------------------------------------------------------------------------
create table if not exists public.assembleia_votacoes (
  id             uuid primary key default gen_random_uuid(),
  assembleia_id  uuid not null references public.assembleias (id) on delete cascade,
  client_id      text not null,
  titulo         text not null,
  tipo           text not null default 'aberta' check (tipo in ('aberta', 'secreta')),
  opcoes         jsonb not null default '["Aprovar","Reprovar","Abster-se"]'::jsonb,
  status         text not null default 'rascunho' check (status in ('rascunho', 'aberta', 'encerrada')),
  ordem          int not null default 0,
  aberta_em      timestamptz,
  encerrada_em   timestamptz,
  created_at     timestamptz not null default now(),
  check (jsonb_typeof(opcoes) = 'array' and jsonb_array_length(opcoes) between 2 and 30)
);
create index if not exists idx_assembleia_votacoes on public.assembleia_votacoes (assembleia_id, ordem);

-- Voto ABERTO: quem votou em quê (nominal)
create table if not exists public.assembleia_votos_abertos (
  votacao_id      uuid not null references public.assembleia_votacoes (id) on delete cascade,
  participante_id uuid not null references public.participantes_base (id) on delete cascade,
  client_id       text not null,
  opcao           text not null,
  votado_em       timestamptz not null default now(),
  primary key (votacao_id, participante_id)
);

-- Voto SECRETO: quem votou (sem a opção) ...
create table if not exists public.assembleia_votou (
  votacao_id      uuid not null references public.assembleia_votacoes (id) on delete cascade,
  participante_id uuid not null references public.participantes_base (id) on delete cascade,
  client_id       text not null,
  primary key (votacao_id, participante_id)
);
-- ... e o que foi votado (sem quem, sem horário)
create table if not exists public.assembleia_votos_secretos (
  id          uuid primary key default gen_random_uuid(),
  votacao_id  uuid not null references public.assembleia_votacoes (id) on delete cascade,
  client_id   text not null,
  opcao       text not null
);
create index if not exists idx_votos_secretos on public.assembleia_votos_secretos (votacao_id);

-- 5) RLS: gestão do cliente (Adm/Sec/Super) lê e escreve; votos só leitura -----------------------
do $$
declare t text;
begin
  foreach t in array array['participantes_base', 'assembleias', 'assembleia_presencas', 'assembleia_votacoes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_staff', t);
    execute format('create policy %I on public.%I for all to authenticated
      using ( public.gov_tenant_visible(client_id) and public.can_write_governance(client_id) )
      with check ( public.gov_tenant_visible(client_id) and public.can_write_governance(client_id) )', t || '_staff', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
  foreach t in array array['assembleia_votos_abertos', 'assembleia_votou', 'assembleia_votos_secretos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_select', t);
    execute format('create policy %I on public.%I for select to authenticated
      using ( public.gov_tenant_visible(client_id) and public.can_write_governance(client_id) )', t || '_select', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
  if to_regprocedure('public.mfa_satisfied()') is not null then
    foreach t in array array['participantes_base', 'assembleias', 'assembleia_presencas', 'assembleia_votacoes',
                             'assembleia_votos_abertos', 'assembleia_votou', 'assembleia_votos_secretos'] loop
      execute format('drop policy if exists require_mfa_aal2 on public.%I', t);
      execute format('create policy require_mfa_aal2 on public.%I as restrictive to authenticated
        using ( (select public.mfa_satisfied()) ) with check ( (select public.mfa_satisfied()) )', t);
    end loop;
  end if;
end $$;

-- 6) Registro de voto atômico (chamado só pela Edge Function, com service role) ------------------
create or replace function public.assembleia_registrar_voto(p_votacao uuid, p_participante uuid, p_opcao text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v record;
  a record;
  p record;
begin
  select * into v from public.assembleia_votacoes where id = p_votacao for share;
  if not found then return 'votacao_inexistente'; end if;
  if v.status <> 'aberta' then return 'votacao_fechada'; end if;

  select * into a from public.assembleias where id = v.assembleia_id;
  if a.status <> 'aberta' then return 'assembleia_fechada'; end if;

  select * into p from public.participantes_base where id = p_participante;
  if not found or p.client_id <> a.client_id or p.grupo <> a.grupo then return 'participante_invalido'; end if;
  if p.situacao <> 'ativo' or not p.apto_votar then return 'nao_apto'; end if;

  if not exists (select 1 from public.assembleia_presencas where assembleia_id = a.id and participante_id = p_participante) then
    return 'sem_presenca';
  end if;

  if not (v.opcoes ? p_opcao) then return 'opcao_invalida'; end if;

  if v.tipo = 'aberta' then
    insert into public.assembleia_votos_abertos (votacao_id, participante_id, client_id, opcao)
    values (p_votacao, p_participante, a.client_id, p_opcao)
    on conflict do nothing;
    if not found then return 'ja_votou'; end if;
  else
    insert into public.assembleia_votou (votacao_id, participante_id, client_id)
    values (p_votacao, p_participante, a.client_id)
    on conflict do nothing;
    if not found then return 'ja_votou'; end if;
    insert into public.assembleia_votos_secretos (votacao_id, client_id, opcao) values (p_votacao, a.client_id, p_opcao);
  end if;
  return 'ok';
end;
$$;
revoke execute on function public.assembleia_registrar_voto(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.assembleia_registrar_voto(uuid, uuid, text) to service_role;
