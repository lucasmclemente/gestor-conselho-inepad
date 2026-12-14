-- ============================================================
-- Assistente de WhatsApp (inbound) — base de dados.
-- Camada 1 do "conselheiro conversa com a plataforma": recebe mensagens no
-- WhatsApp, identifica o conselheiro pelo telefone (members.phone + wa_opt_in),
-- responde com IA (Claude) SOBRE OS DADOS DELE e permite confirmar presença.
-- Atos vinculantes (voto/aprovação) continuam no link tokenizado (não-repúdio).
-- Aditivo e idempotente. Portável (prod internal.* + develop jwt_*): só DDL + jwt_*.
-- ============================================================

-- 1) Confirmação de presença (RSVP) registrada pelo assistente
create table if not exists public.meeting_rsvps (
  id           uuid primary key default gen_random_uuid(),
  client_id    text not null,
  meeting_id   uuid not null,
  member_email text not null,
  member_name  text,
  status       text not null default 'confirmado',  -- confirmado | ausente
  source       text not null default 'whatsapp',    -- whatsapp | app
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (meeting_id, member_email)
);
create index if not exists meeting_rsvps_meeting_idx on public.meeting_rsvps (client_id, meeting_id);
alter table public.meeting_rsvps enable row level security;

-- Staff do tenant lê (acompanhar presença). INSERT/UPDATE só via Edge Function (service role).
drop policy if exists meeting_rsvps_read on public.meeting_rsvps;
create policy meeting_rsvps_read on public.meeting_rsvps for select to authenticated
  using (
    public.jwt_role() = 'SuperAdmin'
    or (public.jwt_role() in ('Administrador','Secretário')
        and (client_id = public.jwt_client_id() or (public.jwt_secretary_clients() ? client_id)))
  );

-- MFA aal2 (RESTRICTIVE) para leitura, como as demais tabelas sensíveis.
do $$ begin
  if to_regprocedure('public.mfa_satisfied()') is not null then
    execute 'drop policy if exists require_mfa_aal2 on public.meeting_rsvps';
    execute $p$
      create policy require_mfa_aal2 on public.meeting_rsvps as restrictive to authenticated
        using ((select public.mfa_satisfied())) with check (true)
    $p$;
  end if;
end $$;

-- 2) Trilha das conversas do assistente (auditoria + debug). Não expõe por API: só service role.
create table if not exists public.whatsapp_inbound_logs (
  id           uuid primary key default gen_random_uuid(),
  client_id    text,
  member_email text,
  phone        text,
  direction    text,            -- in | out
  body         text,
  intent       text,            -- rotulo opcional (ex.: presenca, acoes, ata)
  created_at   timestamptz not null default now()
);
create index if not exists whatsapp_inbound_logs_idx on public.whatsapp_inbound_logs (created_at desc);
alter table public.whatsapp_inbound_logs enable row level security;

drop policy if exists whatsapp_inbound_logs_read on public.whatsapp_inbound_logs;
create policy whatsapp_inbound_logs_read on public.whatsapp_inbound_logs for select to authenticated
  using (public.jwt_role() = 'SuperAdmin');
