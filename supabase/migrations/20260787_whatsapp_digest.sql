-- ============================================================================
-- WhatsApp — digest proativo semanal das pendências do conselheiro
-- ----------------------------------------------------------------------------
-- Toggle por cliente (começa DESLIGADO). Quando ligado (E whatsapp_enabled),
-- a Edge Function whatsapp-weekly-digest (pg_cron, segunda de manhã) envia um
-- TEMPLATE de WhatsApp a cada conselheiro com opt-in que tenha ações do CONSELHO
-- em aberto, convidando a responder (abre a janela de 24h → o assistente inbound
-- lista e atualiza). Ações de comitê têm seu próprio fluxo (cron-cobrar-comites).
-- O agendamento pg_cron é feito por ambiente no SQL Editor (reusa CRON_SECRET).
-- ============================================================================

alter table public.clients
  add column if not exists whatsapp_digest_enabled boolean not null default false;

comment on column public.clients.whatsapp_digest_enabled is
  'WhatsApp: digest proativo semanal (cron) das pendências do conselheiro. Off por padrão; exige whatsapp_enabled + opt-in do membro.';
