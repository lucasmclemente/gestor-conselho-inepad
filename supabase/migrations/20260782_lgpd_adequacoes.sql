-- LGPD — ajustes de adequação: canal do titular + registro de consentimento + retenção de logs.
-- Usa auth.jwt() direto e tabelas novas; NÃO depende do schema internal.* nem das policies do
-- núcleo, portanto este arquivo é ÚNICO (serve develop e produção).

-- 1) Canal self-service do titular (LGPD Art. 18) ---------------------------------------------
create table if not exists public.titular_requests (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null,
  email text not null,
  request_type text not null,          -- confirmacao_acesso | correcao | eliminacao | portabilidade | revogacao | outro
  message text,
  client_hint text,                    -- empresa/conselho informado pelo titular (texto livre)
  status text not null default 'novo'  -- novo | em_andamento | concluido
);
alter table public.titular_requests enable row level security;

-- INSERT ocorre apenas pela Edge Function (service role ignora RLS). Nenhuma policy de INSERT exposta.
-- Leitura e atualização de status: somente SuperAdmin (o Encarregado é SuperAdmin da INEPAD).
drop policy if exists "titular_requests super read" on public.titular_requests;
create policy "titular_requests super read" on public.titular_requests
  for select to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'SuperAdmin');

drop policy if exists "titular_requests super update" on public.titular_requests;
create policy "titular_requests super update" on public.titular_requests
  for update to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'SuperAdmin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'SuperAdmin');

-- 2) Registro de consentimento/ciência do usuário (ciência de Privacidade/Termos no 1º login) ---
create table if not exists public.user_consents (
  user_id uuid not null references auth.users(id) on delete cascade,
  doc text not null,                   -- ex.: 'privacidade-termos'
  version text,                        -- versão/data do documento aceito
  accepted_at timestamptz not null default now(),
  primary key (user_id, doc)
);
alter table public.user_consents enable row level security;

-- O próprio usuário insere e lê o seu consentimento.
drop policy if exists "user_consents self select" on public.user_consents;
create policy "user_consents self select" on public.user_consents
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "user_consents self insert" on public.user_consents;
create policy "user_consents self insert" on public.user_consents
  for insert to authenticated with check (user_id = auth.uid());

-- 3) Retenção de logs de auditoria (DECLARAÇÃO) --------------------------------------------------
-- Mantidos por 5 anos sob legítimo interesse / obrigação legal / exercício regular de direitos.
-- Sem expurgo automático por ora (a imutabilidade do log é, ela própria, um controle de segurança).
comment on table public.audit_logs is
  'Logs de auditoria imutáveis. Retenção declarada: 5 anos (legítimo interesse / obrigação legal / exercício de direitos). Nunca UPDATE/DELETE.';
