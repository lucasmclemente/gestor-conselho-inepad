-- 20260789_comites_acoes_client_id.sql
-- Escopo do SuperAdmin no Acompanhamento dos Comitês.
-- A RPC comites_acoes() devolve TODOS os tenants para o SuperAdmin (linha de gate
-- "role = 'SuperAdmin'"), o que é correto para a visão Consolidado Geral, mas o
-- front não tinha como estreitar ao cliente selecionado no seletor do topo — então
-- o SuperAdmin, mesmo no perfil de um cliente, via comitês de outros clientes.
-- (NÃO é vazamento entre clientes: um Administrador/Secretário/Conselheiro comum
--  só recebe os comitês do próprio tenant / dos clientes em secretary_clients — o
--  filtro de tenant nas linhas abaixo continua intacto.)
--
-- Fix: expor client_id na saída para o front filtrar pelo cliente ativo (mostrando
-- todos só no Consolidado Geral). Mudar a assinatura de retorno exige DROP + CREATE.
-- Portável: usa auth.jwt() direto (igual em produção schema internal.* e develop).

drop function if exists public.comites_acoes();

create or replace function public.comites_acoes()
returns table (
  client_id      text,
  comite_id      uuid,
  comite_nome    text,
  meeting_id     uuid,
  meeting_title  text,
  meeting_date   date,
  action_id      text,
  title          text,
  resps          jsonb,
  due_date       text,
  status         text,
  priority       text,
  subtasks_total int,
  subtasks_done  int
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    c.client_id,
    c.id,
    c.nome,
    m.id,
    m.title,
    m.date,
    a->>'id',
    coalesce(a->>'title', ''),
    coalesce(
      a->'resps',
      case when a->>'resp' is not null and a->>'resp' <> ''
           then jsonb_build_array(a->>'resp')
           else '[]'::jsonb end
    ),
    coalesce(a->>'date', ''),
    coalesce(a->>'status', 'Pendente'),
    coalesce(a->>'priority', 'Média'),
    coalesce(jsonb_array_length(a->'subtasks'), 0),
    coalesce(
      (select count(*)::int
         from jsonb_array_elements(coalesce(a->'subtasks', '[]'::jsonb)) s
        where s->>'status' = 'Concluída'),
      0
    )
  from public.comites c
  join public.meetings m on m.comite_id = c.id
  cross join lateral jsonb_array_elements(coalesce(m.acoes, '[]'::jsonb)) a
  where c.ativo
    -- Só o Conselho enxerga (supervisor OU membro do Conselho). Gestor só-de-comitê não.
    and (public.can_supervise_comites() or public.is_conselho_member())
    -- B1: e só papéis com alçada de acompanhamento (exclui Assistente/Controller/Diretor).
    and (auth.jwt() -> 'app_metadata' ->> 'role')
          in ('SuperAdmin', 'Administrador', 'Secretário', 'Conselheiro')
    -- Escopo do tenant (próprio client, multi-empresa via secretary_clients, ou SuperAdmin)
    and (
      c.client_id = (auth.jwt() -> 'app_metadata' ->> 'client_id')
      or (auth.jwt() -> 'app_metadata' ->> 'role') = 'SuperAdmin'
      or ((auth.jwt() -> 'app_metadata' -> 'secretary_clients') ? c.client_id)
    );
$$;

revoke all on function public.comites_acoes() from public, anon;
grant execute on function public.comites_acoes() to authenticated;

comment on function public.comites_acoes() is
  'Comitês Fase 2: ações dos comitês para acompanhamento/cobrança do Conselho (read-only). Só campos de ação; gated a supervisor ou Conselheiro+ do tenant (B1). Expõe client_id p/ o front escopar ao cliente ativo (SuperAdmin vê todos só no Consolidado Geral).';
