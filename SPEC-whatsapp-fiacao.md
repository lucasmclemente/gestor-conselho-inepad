# SPEC — Fiação do WhatsApp nos fluxos do Boardplan (ligar após aprovação dos templates)

> Status: **3.1 (ata_publicada) e 3.2 (aprovacao_pendente, via botão "cobrar" = send-ata-approval onlyPending) LIGADOS na develop em 11/12/2026** — helper `_shared/notifyWhatsapp.ts` (gate+log); App aceita `?ata=` como alias de `?atatoken=`. Demais fluxos: especificados. Teste real aguarda aprovação dos templates na Meta.
> Base só na **develop** (WhatsApp não vai pra `main` até estar validado ponta a ponta).
> Escrito em 26/11/2026. Complementa `SPEC-whatsapp.md` (visão geral) e `SPEC-whatsapp-templates.md` (os textos).

## 0. Decisão de arquitetura (releia antes de ligar)

**Forma 1 — WhatsApp é um canal de ENTREGA do mesmo link seguro que já usamos.**
O WhatsApp manda um template com o link; a pessoa toca e cai na **mesma página sem login**
(token HMAC assinado por pessoa) onde ela aprova ata / vota. Reaproveita versionamento,
ressalvas, painel de votantes, auditoria. **É o caminho padrão de tudo abaixo.**

**Forma 2 — responder DENTRO do WhatsApp** (botões de resposta rápida) fica para depois,
e depende do webhook de entrada (§6). Não bloqueia a Forma 1.

### O que já está pronto vs. o que falta construir
| Fluxo | Link/token sem login existe? | Falta |
|---|---|---|
| Aprovação de ata | ✅ sim (`k:'ata'`, `?ata=<token>`) | só trocar/duplicar o canal (e-mail → +WhatsApp) |
| Cobrança de aprovação | ✅ reusa o mesmo `k:'ata'` | gatilho (botão "cobrar" ou cron semanal) |
| Alerta de indicador | parcial (deep link `?acao=`/`?reuniao=` **a confirmar**) | deep link + template já aprovado |
| Convocação | deep link `?reuniao=<id>` **a confirmar** | deep link (ou cair na home logada) |
| Lembrete 24h | idem convocação | cron novo de lembrete |
| **Votação de deliberação** | ❌ **NÃO existe página/handler público de voto** | construir página de voto + handler + **template novo** (não submetido ainda) |

---

## 1. Pré-condições (gate) — valem para TODO envio de WhatsApp

Antes de mandar qualquer WhatsApp, checar, por destinatário:
1. `clients.whatsapp_enabled = true` (add-on ligado para o tenant).
2. `member.phone` preenchido (E.164) **e** `member.wa_opt_in = true`.
3. Template correspondente **Approved** na Twilio.

Quem não atende: **não recebe WhatsApp** (segue só por e-mail). WhatsApp é **aditivo** ao e-mail,
nunca substituto — e-mail continua sendo o canal oficial/legal.

Envio sempre via `service_role` nas Edge Functions (ignora RLS/MFA — ok, é servidor).
Cap anti-spam: reusar o teto de **200 destinatários** por disparo (padrão B3 do hardening).
Toda tentativa gera linha em `whatsapp_logs` (status `sent`/`failed`, `wam_id`, `error`).

---

## 2. Helper de envio (já existe, só padronizar)

`_shared/whatsapp.ts` → `sendTemplate({ to, contentSid, variables })` já monta o
`ContentVariables` numerado (`{"1":...,"2":...}`) da Twilio. A fiação usa o mapa
`_shared/whatsappTemplates.ts` (nome lógico → `HX...`).

Sugestão de wrapper fino (a criar quando ligar), para não repetir o gate em cada função:
```ts
// _shared/notifyWhatsapp.ts (a criar)
// envia 1 template para 1 membro, respeitando gate + log. Retorna {ok, skipped?, error?}.
async function notifyWhatsapp(admin, { clientId, meetingId?, member, template, variables })
// 1) checa clients.whatsapp_enabled; 2) member.phone && member.wa_opt_in;
// 3) sendTemplate(WHATSAPP_TEMPLATES[template], variables); 4) insert whatsapp_logs.
```

---

## 3. Fiação por fluxo (Forma 1)

> Ordem das variáveis = numeração `{{1}}..{{n}}` do corpo (ver `SPEC-whatsapp-templates.md`).

### 3.1 Aprovação de ata — template `ata_publicada` (PRONTO pra ligar primeiro)
- **Onde:** `send-minute-notification` (e/ou `send-ata-approval`), logo após montar o e-mail de cada aprovador.
- **Variáveis:** `{1}=meeting.title`, `{2}=data formatada`, `{3}=token` do mesmo `signToken({m,a,v,e,exp,k:'ata'})` que já vai no link do e-mail.
- **Link no template:** `https://app.boardplan.com.br/?ata={{3}}` → mesma página de aprovação sem login.
- **Para quem:** só aprovadores que são `Conselheiro` com `phone`+`wa_opt_in`.
- É o **melhor candidato ao primeiro teste real** porque o token/página já existem.

### 3.2 Cobrança de aprovação — template `aprovacao_pendente`
- **Onde:** botão "Cobrar aprovação" (staff) e/ou no cron `send-weekly-reminder`.
- **Variáveis:** `{1}=meeting.title`, `{2}=token` (`k:'ata'`, mesmo aprovador, novo `exp`).
- **Link:** `?ata={{2}}`.

### 3.3 Convocação — template `convocacao_reuniao`
- **Onde:** `send-invitation`, ao enviar a convocação (em paralelo ao e-mail + `.ics`).
- **Variáveis:** `{1}=clientName`, `{2}=title`, `{3}=data`, `{4}=hora`, `{5}=deep link token`.
- **⚠ Deep link `?reuniao={{5}}`:** confirmar se o App.tsx abre a reunião por esse parâmetro.
  - Se **sim**: `{5}` = id (ou token curto) da reunião.
  - Se **não**: implementar o deep link OU, interino, apontar `{5}` para algo que caia na home logada.
- Externos/Controller/Diretor: respeitar a mesma lógica de convocação reduzida (não mandar deep link de pauta que não é deles).

### 3.4 Lembrete 24h — template `lembrete_reuniao`
- **Onde:** **cron novo** (pg_cron diário) que varre reuniões `Agendada` com `date = amanhã`.
  - Protege com `CRON_SECRET` (comparação em tempo constante, `_shared/ctCompare.ts`), igual aos outros crons.
- **Variáveis:** `{1}=title`, `{2}=data`, `{3}=hora`, `{4}=tipo` (Híbrida/Presencial/Online), `{5}=deep link` (mesmo de 3.3).

### 3.5 Alerta de indicador — template `alerta_indicador`
- **Onde:** `_shared/triggers.ts` → `fireForReadingMeta` (reusado por `evaluate-triggers`/`reevaluate-triggers`),
  junto do e-mail de alerta que já dispara ao responsável/Administradores.
- **Variáveis:** `{1}=nome do responsável`, `{2}=indicador`, `{3}=status` ("fora da meta"/"em atenção"),
  `{4}=competência`, `{5}=deep link da ação` (`?acao=`).
- **⚠ Deep link `?acao={{5}}`:** confirmar/implementar (a ação fica em `meetings` container `type='Indicadores'`).

### 3.6 Votação de deliberação — **precisa construir** (não é só ligar)
Para fazer voto por WhatsApp na Forma 1, faltam 3 coisas:
1. **Página pública de voto** (`?voto=<token>`): mostra a deliberação + botões Favor/Contra/Abstenção.
2. **Edge Function pública** que recebe o voto e grava (valida `k:'vote'`, 1 voto por votante, idempotente, auditada). Modelar na `approve-ata-inapp`/no fluxo de aprovação por token.
3. **Template novo** `votacao_deliberacao` (ainda **não submetido**): corpo com `{1}=título da deliberação`,
   `{2}=reunião`, e link `?voto={{3}}` (`{3}=token` `signToken({k:'vote', m, d:delibId, v, e, exp})`).
- Observação: reunião com **várias deliberações** = **um WhatsApp por deliberação** (um token/voto cada).
- Enquanto 1–2 não existirem, votação por WhatsApp só como **link para a plataforma logada** (abre a aba Deliberações da reunião) — funciona, mas exige login.

---

## 4. UI / configuração (quando ligar)
- Toggle por cliente `clients.whatsapp_enabled` em "Contas de Clientes" (igual aos outros add-ons).
- No cadastro de membro: telefone + opt-in já existem (campos `phone`/`wa_opt_in`). Garantir que
  o opt-in seja consentimento explícito (LGPD) e registrar `wa_opt_in_at`.
- Preferência por fluxo (opcional, fase 2): deixar o staff escolher "notificar por e-mail / WhatsApp / ambos".

## 5. Segurança / conformidade
- WhatsApp **nunca carrega a ata em si** nem dados sensíveis no corpo — só título/data + **link tokenizado**.
- Token por pessoa, expira; a página sem login é a mesma já auditada. O WhatsApp é só transporte.
- Opt-out obrigatório (rodapé "Responda SAIR para parar de receber") → depende do webhook (§6).
- Logs: `whatsapp_logs` guarda tentativa/resultado; auditoria normal nos fluxos de origem.

## 6. Webhook de entrada (pré-requisito de opt-out e da Forma 2)
Criar `whatsapp-webhook` (Edge Function pública, valida assinatura da Twilio):
- **Status de entrega:** callbacks da Twilio (sent/delivered/read/failed) → atualiza `whatsapp_logs.status` por `wam_id`.
- **Opt-out:** mensagem "SAIR"/"PARAR"/"STOP" → acha o membro por `phone` → `wa_opt_in=false`.
- **(Forma 2, depois):** toque em botão de resposta rápida → identifica membro por `phone` →
  grava voto/aprovação na deliberação/ata alvo. Exige mapear a mensagem enviada ao membro+item
  (guardar referência no `whatsapp_logs` ou tabela de correlação).
- Deploy com `--no-verify-jwt` (público; valida assinatura no código), igual aos outros webhooks.

## 7. Ordem sugerida de execução (quando os templates aprovarem)
1. Provar entrega com `boardplan_teste` (botão "Enviar teste" na develop).
2. Ligar **3.1 (ata_publicada)** — menor esforço, token/página já existem. Validar ponta a ponta.
3. Criar `_shared/notifyWhatsapp.ts` (wrapper com gate+log) e refatorar 3.1 pra usá-lo.
4. Ligar 3.2, 3.3, 3.5 (reusam token/e-mail existentes; resolver deep links `?reuniao=`/`?acao=`).
5. Cron do lembrete (3.4).
6. Webhook de entrada (§6): opt-out + status.
7. Votação (3.6): página + handler + template novo; submeter `votacao_deliberacao`.
8. Forma 2 (botões dentro do WhatsApp) sobre o webhook.
9. Só então avaliar levar a base de WhatsApp pra `main`.

---

### Templates aprovados em uso (ContentSids em `_shared/whatsappTemplates.ts`)
`convocacao_reuniao` · `ata_publicada` · `aprovacao_pendente` · `alerta_indicador` · `lembrete_reuniao`
(falta `votacao_deliberacao` — criar/submeter na fase 7).
