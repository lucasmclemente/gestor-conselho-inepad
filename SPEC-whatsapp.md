# SPEC — Integração WhatsApp (avisos + links) no Boardplan

Canal de **notificação** que espelha os e-mails e leva o conselheiro para as páginas
seguras que já existem. **Não** fecha voto/aprovação dentro do WhatsApp — a mensagem
deep-linka para o token/página autenticada, preservando a trilha de auditoria.

Add-on por cliente (`clients.whatsapp_enabled`). Faseado.

---

## 1. Modelo de dados (migração nova, ex: `20260774_whatsapp.sql`)

```sql
-- Telefone + consentimento no membro
alter table public.members
  add column if not exists phone text,                       -- E.164: +5511999999999
  add column if not exists wa_opt_in boolean not null default false,
  add column if not exists wa_opt_in_at timestamptz;

-- Add-on por cliente (padrão dos outros add-ons)
alter table public.clients
  add column if not exists whatsapp_enabled boolean not null default false;

-- Trilha de entrega (espelha material_access_logs)
create table if not exists public.whatsapp_logs (
  id uuid primary key default gen_random_uuid(),
  client_id text not null,
  member_email text,
  phone text,
  template text,            -- nome do template Meta
  meeting_id uuid,
  wam_id text,              -- id da mensagem retornado pela Meta
  status text,              -- sent/delivered/read/failed (via webhook)
  error text,
  created_at timestamptz not null default now()
);
alter table public.whatsapp_logs enable row level security;
-- SELECT: staff do tenant (reusar can_read_governance / jwt_client_id)
-- INSERT: só via Edge Function (service role) — sem policy de insert exposta
```

- `phone` é **PII** → já fica isolado por `client_id` na RLS de `members`.
- Nada de telefone/token em `audit_logs.details`.

## 2. Secrets (por ambiente — prod e develop)

| Secret | Para quê |
|---|---|
| `WHATSAPP_PHONE_NUMBER_ID` | id do número remetente (Cloud API) |
| `WHATSAPP_ACCESS_TOKEN` | token permanente (System User da Meta) |
| `WHATSAPP_WABA_ID` | conta WhatsApp Business (gestão de templates) |
| `WHATSAPP_APP_SECRET` | validar assinatura do webhook (`X-Hub-Signature-256`) |
| `WHATSAPP_WEBHOOK_VERIFY_TOKEN` | handshake GET do webhook |

> **Provedor:** recomendo a **Meta Cloud API direta** (sem markup de BSP; só paga a
> conversa à Meta). Alternativa mais "plug-and-play": BSP (Twilio/360dialog/Zenvia) —
> mais caro por mensagem, porém menos setup. A arquitetura abaixo não muda, só a URL/SDK.

## 3. Módulo compartilhado — `supabase/functions/_shared/whatsapp.ts`

```ts
// sendTemplate — POST graph.facebook.com/v21.0/{PHONE_NUMBER_ID}/messages
// - normaliza telefone p/ E.164 (só dígitos, garante 55)
// - monta components (body params + botão URL dinâmico)
// - NUNCA manda param com \n, \t ou 4+ espaços (a Meta rejeita)
// - devolve { ok, wam_id?, error? }
export async function sendTemplate(opts: {
  to: string;                 // telefone do membro
  template: string;           // ex: 'convocacao_reuniao'
  lang?: string;              // 'pt_BR'
  bodyParams: string[];       // {{1}}, {{2}}...
  urlButtonSuffix?: string;   // sufixo dinâmico do botão (ex: token)
}): Promise<{ ok: boolean; wam_id?: string; error?: string }> { /* ... */ }

export function toE164BR(raw: string): string | null { /* valida/normaliza */ }
```

- Empacota junto com a função no deploy (igual `ics.ts`/`triggers.ts`/`votetoken.ts`).
- **Reusa `votetoken.ts`**: o botão da mensagem aponta para
  `https://app.boardplan.com.br/?ata=<token>` (ou `?vote=`, `?materiais=`), que as
  páginas atuais já entendem — **nenhuma tela nova**.

## 4. Edge Functions

| Função | Papel | Deploy |
|---|---|---|
| **(hook nas existentes)** | `send-invitation`, `send-minute-notification`, `evaluate-triggers`/`reevaluate-triggers` passam a disparar WhatsApp **além** do e-mail, quando `client.whatsapp_enabled && member.wa_opt_in && member.phone` | reusa deploy delas |
| `whatsapp-webhook` (nova) | Recebe **status** (sent/delivered/read/failed → `whatsapp_logs`) e **inbound**; palavra-chave `SAIR`/`PARAR`/`STOP` → `wa_opt_in=false` (opt-out obrigatório). Valida `X-Hub-Signature-256` (fail-closed) | `--no-verify-jwt` (valida assinatura no código) |
| `send-whatsapp-test` (opcional) | Disparo manual de um template p/ um número (teste do admin) | JWT ON (Adm/Sec/Super) |

**Regra de disparo (dentro de cada função que já manda e-mail):**
```
se clients.whatsapp_enabled
  para cada destinatário interno com wa_opt_in && phone:
     sendTemplate(...) ; grava whatsapp_logs
  (externos e quem não deu opt-in continuam só no e-mail)
```
E-mail **continua sendo o canal oficial**; WhatsApp é reforço. Se o WhatsApp falhar,
não quebra o fluxo (try/catch, loga `failed`).

## 5. Templates (pré-aprovados pela Meta — categoria "utilidade", `pt_BR`)

> Aprovação leva ~1–2 dias úteis por template. Botão = **URL dinâmica** (sufixo = token).

**`convocacao_reuniao`**
> *Conselho {{1}}: reunião "{{2}}" em {{3}} às {{4}}. Pauta e logística no link.*
> [Botão URL: Ver convocação → `/?reuniao=<id>`]

**`ata_publicada`**
> *A ata da reunião "{{1}}" ({{2}}) já está disponível. Toque para revisar e aprovar.*
> [Botão URL: Abrir ata → `/?ata=<token>`]

**`aprovacao_pendente`** (cobrança)
> *Lembrete: sua aprovação da ata "{{1}}" está pendente. Toque para aprovar ou ressalvar.*
> [Botão URL: Aprovar → `/?ata=<token>`]

**`alerta_indicador`**
> *Atenção, {{1}}: o indicador "{{2}}" ficou {{3}} em {{4}}. Veja a ação no plano.*
> [Botão URL: Ver plano → `/?acao=<id>`]

**`lembrete_reuniao`** (24h antes)
> *Lembrete: "{{1}}" é amanhã, {{2}} às {{3}} ({{4}}).*
> [Botão URL: Detalhes → `/?reuniao=<id>`]

> Variáveis nunca podem conter quebra de linha/tab (a Meta reprova). Sanitizar no
> `_shared/whatsapp.ts`.

## 6. Opt-in / LGPD (obrigatório pela política do WhatsApp)

- **Coleta:** campo **Telefone** + checkbox **"Autorizo avisos por WhatsApp"** no
  cadastro/edição do membro (grava `wa_opt_in_at`).
- **Opt-out:** sempre honrar `SAIR`/`PARAR` (webhook zera `wa_opt_in`). Toda mensagem
  pode trazer rodapé "Responda SAIR para não receber".
- Sem opt-in → só e-mail. Add-on ligado por cliente (contratou → liga `whatsapp_enabled`).

## 7. Frontend (App.tsx / componentes)

- **Cadastro de membro:** inputs Telefone + toggle opt-in (gate: só aparece se
  `client.whatsapp_enabled`).
- **Contas de Clientes (Super/Adm):** toggle **WhatsApp** (padrão dos outros add-ons —
  upsert `{client_id, name, logo_url, whatsapp_enabled}` onConflict `client_id`).
- Nada muda nos fluxos existentes; o WhatsApp sai "de carona" com os e-mails.

## 8. Fases e esforço

| Fase | Entrega | Esforço |
|---|---|---|
| **0 — Setup Meta** | Conta Business verificada + número + WABA + templates submetidos | ~1 semana (lead time da Meta, pouco código) |
| **1 — Avisos + link** | migração + `_shared/whatsapp.ts` + hook em convocação e ata + campos no cadastro + toggle no cliente | 2–3 dias |
| **2 — Alertas + status + opt-out** | hook em indicadores + lembrete 24h + `whatsapp-webhook` (status/opt-out) | 2–3 dias |
| **3 — Enquete informal (opcional)** | botões interativos p/ pulso rápido (sem valor jurídico) | 2–3 dias |

## 9. Riscos / decisões

- **Formal x informal:** voto de deliberação e aprovação de ata = link p/ página segura
  (nunca "botão do zap"). Enquete informal pode usar botão.
- **Lead time da Meta** (verificação + templates) é o maior gargalo — iniciar cedo.
- **Custo:** por conversa à Meta (utilidade, baixo no BR). **Confirmar a tabela vigente**
  — a Meta mudou o modelo de cobrança recentemente.
- **Número:** dedicado ao WhatsApp Business (não pode ser um número que já usa o app
  comum do WhatsApp).
- E-mail segue oficial; WhatsApp é reforço de adesão (não substitui).
