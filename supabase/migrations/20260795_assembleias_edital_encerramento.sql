-- F3 (MVP Cooperativas e Filantrópicas) — Assembleia: EDITAL e ENCERRAMENTO.
-- Acrescenta à assembleia a ordem do dia e o controle do edital (publicação/envio), e às votações
-- de ELEIÇÃO o órgão eleito e a composição de cada chapa (para levar os eleitos aos mandatos da F1).
-- Só colunas novas, com padrão: nada muda para o que já existe. Roda igual na develop e na produção.

alter table public.assembleias
  add column if not exists ordem_do_dia        jsonb not null default '[]'::jsonb,  -- ["Prestação de contas...", ...]
  add column if not exists convocante          text,                                -- quem assina o edital
  add column if not exists edital_publicado_em date,                                -- data de publicação/afixação
  add column if not exists edital_enviado_em   timestamptz,                         -- último envio por e-mail
  add column if not exists edital_enviados     int not null default 0,              -- e-mails enviados no último envio
  add column if not exists instalada_chamada   int,                                 -- chamada em que a assembleia foi instalada (ata)
  add column if not exists mesa_presidente     text,                                -- quem presidiu (ata)
  add column if not exists mesa_secretario     text;                                -- quem secretariou (ata)

alter table public.assembleia_votacoes
  add column if not exists orgao_key           text,                                -- eleição: 'principal' ou id do órgão
  add column if not exists composicao          jsonb not null default '{}'::jsonb,  -- { "Chapa 1": [{nome, cargo}], ... }
  add column if not exists eleitos_aplicados_em timestamptz;                        -- quando os eleitos foram para os mandatos

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'assembleias_ordem_do_dia_chk') then
    alter table public.assembleias add constraint assembleias_ordem_do_dia_chk check (jsonb_typeof(ordem_do_dia) = 'array');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'assembleia_votacoes_composicao_chk') then
    alter table public.assembleia_votacoes add constraint assembleia_votacoes_composicao_chk check (jsonb_typeof(composicao) = 'object');
  end if;
end $$;
