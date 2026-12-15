-- F2 do MVP Cooperativas e Filantrópicas — Conflito de interesses
--
-- 1) Impedimento por deliberação: NÃO precisa de schema novo. Fica no jsonb de
--    meetings.deliberacoes[i].impedidos = { [nome]: { motivo, declaradoEm, via, por } }.
--    O impedido sai dos votantes elegíveis (o resultado conta sem ele) e as
--    Edge Functions de voto recusam o voto dele.
--
-- 2) Declaração anual de vínculos (esta migração): cada conselheiro/dirigente
--    declara, uma vez por ano, seus vínculos que podem gerar conflito
--    (participação em hospital/laboratório/fornecedor, parentesco com
--    funcionários, prestação de serviço à entidade etc.) ou que não tem nenhum.
--
-- Segurança:
--   - cada pessoa grava/atualiza só a PRÓPRIA declaração (member_id = auth.uid());
--   - Adm/Sec/Super do cliente leem todas (painel "quem está em dia");
--   - os demais leem só a própria;
--   - ninguém apaga pela API (registro de conformidade);
--   - mesmo gate de MFA das demais tabelas sensíveis.
-- Portável: usa só os helpers jwt_* / gov_* (igual em develop e produção).

create table if not exists public.conflito_declaracoes (
  id             uuid primary key default gen_random_uuid(),
  client_id      text not null,
  member_id      uuid not null default auth.uid(),
  nome           text not null,
  ano            int  not null check (ano between 2020 and 2100),
  sem_vinculos   boolean not null default false,       -- "declaro não possuir vínculos"
  vinculos       jsonb not null default '[]'::jsonb,   -- [{ tipo, descricao }]
  obs            text,
  declarado_em   timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (client_id, member_id, ano),
  check (sem_vinculos or jsonb_array_length(vinculos) > 0)
);
create index if not exists idx_conflito_decl_client on public.conflito_declaracoes (client_id, ano);
alter table public.conflito_declaracoes enable row level security;

drop policy if exists conflito_decl_select on public.conflito_declaracoes;
create policy conflito_decl_select on public.conflito_declaracoes for select to authenticated
  using (
    public.gov_tenant_visible(client_id)
    and ( member_id = auth.uid() or public.can_write_governance(client_id) )
  );

drop policy if exists conflito_decl_insert on public.conflito_declaracoes;
create policy conflito_decl_insert on public.conflito_declaracoes for insert to authenticated
  with check ( public.gov_tenant_visible(client_id) and member_id = auth.uid() );

drop policy if exists conflito_decl_update on public.conflito_declaracoes;
create policy conflito_decl_update on public.conflito_declaracoes for update to authenticated
  using ( public.gov_tenant_visible(client_id) and member_id = auth.uid() )
  with check ( public.gov_tenant_visible(client_id) and member_id = auth.uid() );

grant select, insert, update on public.conflito_declaracoes to authenticated;

do $$ begin
  if to_regprocedure('public.mfa_satisfied()') is not null then
    drop policy if exists require_mfa_aal2 on public.conflito_declaracoes;
    create policy require_mfa_aal2 on public.conflito_declaracoes as restrictive to authenticated
      using ( (select public.mfa_satisfied()) )
      with check ( (select public.mfa_satisfied()) );
  end if;
end $$;
