# Contas DEMO — Cooperativas e Filantrópicas

Duas contas fictícias para demonstração em produção:

| Cliente | client_id | Destaques |
|---|---|---|
| Cooperativa Médica Exemplo | `DEMO_COOPERATIVA` | Conselho de Adm. (7) com 2 mandatos vencendo em ~60 dias, Conselho Fiscal (3+3), Conselho Técnico, Diretoria; 13 atas aprovadas; impedimento numa deliberação de credenciamento; reunião próxima em votação com impedimento; indicadores (sinistralidade em atenção), mapa estratégico, OKR, SWOT; maturidade preenchida + **Selo Prata** |
| Fundação Educacional Exemplo | `DEMO_FUNDACAO` | Conselho Curador com curadores indicados por entidades e um vencendo em ~45 dias; Conselho Fiscal; Conselho Universitário (CONSU) com 38 membros e votação em andamento; 2 declarações de vínculos pendentes; indicadores acadêmicos; maturidade sem selo |

Pessoas e entidades são **fictícias**. E-mails em `@exemplo.invalid` (nunca entregam).
**Na demo, não clique em Convocar / Publicar ata / Enviar para aprovação** nessas contas.
Também evite **"Emitir selo Bronze"** (Maturidade da Fundação): grava um selo de verdade na conta demo — se acontecer, basta rodar o `demo_seed.sql` de novo.
As contas DEMO aparecem no **Consolidado Geral** do SuperAdmin (somam nos números); para apresentar, selecione a conta demo no seletor de cliente.
Membros fictícios: na develop há FK `members.id -> auth.users` (na produção não); o script usa `session_replication_role = replica` só nesse insert.

## Gerar (de novo)

```
python gerar_demo.py AAAA-MM-DD
```

A data é o "hoje" da demonstração. Rode de novo alguns dias antes da apresentação para
que vencimentos e reuniões fiquem atuais, e repita os passos abaixo.

## Aplicar

1. (uma vez) Migração `supabase/migrations/20260793_demo_fora_benchmark.sql` — tira as contas
   `DEMO_*` do benchmark anônimo e do relatório "Estado da Governança".
2. `demo_seed.sql` no SQL Editor. É **recriável**: apaga e recria só os clientes `DEMO_*`.
3. Atas em PDF no Storage (bucket `meeting-files`, pasta `atas/<CLIENTE>/`):

```
supabase storage cp -r --experimental atas/DEMO_COOPERATIVA ss:///meeting-files/atas/DEMO_COOPERATIVA
supabase storage cp -r --experimental atas/DEMO_FUNDACAO ss:///meeting-files/atas/DEMO_FUNDACAO
```

Entrar: SuperAdmin → seletor de cliente → "Cooperativa Médica Exemplo" ou "Fundação Educacional Exemplo".
