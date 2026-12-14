# Templates do WhatsApp para submeter na Meta (Boardplan)

> **ATUALIZADO 26/11/2026 — migramos para a Twilio.** Os 5 templates abaixo foram
> criados e submetidos à aprovação via **Twilio Content API** pelo script
> `scripts/whatsapp/criar-templates.ps1` (categoria UTILITY, idioma `pt_BR`).
> Mudança de formato: em vez de **botão de URL dinâmica** (que na Twilio exige uma
> variável numerada à parte, confusa), usamos **texto puro com o link embutido**
> (domínio fixo `app.boardplan.com.br`, só o token/id é variável) — o WhatsApp
> torna o link clicável sozinho. Os ContentSid resultantes estão em
> `supabase/functions/_shared/whatsappTemplates.ts`.
>
> **ATUALIZADO 11/12/2026 — recriados após registrar o sender de produção.** Os de 26/11
> ficaram presos em "Received" (não existia WABA). Ao reenviar, a Meta REJEITOU: *"Variables
> can't be at the start or end of the template"* — o link terminava em `{{n}}`. Todos foram
> recriados (via Duplicate no Console) com acentos e a linha final fixa
> **"Mensagem automática do Boardplan."**. Os HX antigos ficaram inválidos.
>
> | Nome | ContentSid (vigente) |
> |---|---|
> | `convocacao_reuniao` | `HXa81bb57b2a0795589911f6f2f8289a98` |
> | `ata_publicada` | `HXde69454265cfb931c591bc8c964bac34` |
> | `aprovacao_pendente` | `HX48843a811553943c0d4777e8990f6ff4` |
> | `alerta_indicador` (Twilio: `aviso_indicador`) | `HX5a6fd68bb38f3900b09e22c0f3c64a9a` |
> | `lembrete_reuniao` | `HX12c0b6cf7aa5005f7ccb6623c44eb7e9` |
> | `boardplan_teste` (sem variáveis) | `HX8f8630a5921783ee8ba906e8146eac4e` |
>
> Corpos vigentes (o link fica numa linha, seguido de linha em branco e do rodapé fixo):
> - convocacao_reuniao: `Conselho {{1}}: reunião "{{2}}" em {{3}} às {{4}}. A pauta e a logística estão em: https://app.boardplan.com.br/?reuniao={{5}}`
> - ata_publicada: `A ata da reunião "{{1}}" ({{2}}) já está disponível. Revise e aprove em: https://app.boardplan.com.br/?ata={{3}}`
> - aprovacao_pendente: `Lembrete: sua aprovação da ata "{{1}}" está pendente. Aprove ou registre ressalvas em: https://app.boardplan.com.br/?ata={{2}}`
> - alerta_indicador: `Olá, {{1}}. O indicador "{{2}}" ficou {{3}} na competência {{4}}, conforme o lançamento registrado no Boardplan. A ação de acompanhamento foi aberta no Plano de Ação: https://app.boardplan.com.br/?acao={{5}}` (v2 11/12 — o v1 "Atenção, ..." foi reclassificado pela Meta como Marketing; tom transacional evita isso)
> - lembrete_reuniao: `Lembrete: a reunião "{{1}}" é amanhã, {{2}} às {{3}} ({{4}}). Detalhes: https://app.boardplan.com.br/?reuniao={{5}}`
>
> **Regra da Meta a lembrar:** nenhuma variável no início nem no fim do corpo.
>
> Status: Gerenciador do WhatsApp → Modelos de mensagem (ou Twilio → Messaging → Templates). Aprovação da Meta: minutos a 48h.

---

## (histórico) Formato original pensado para o Meta Cloud API

Onde: **WhatsApp Manager** → (sua WABA: `1028591876157922`) → **Modelos de mensagem** → **Criar modelo**.
Para cada um: **Categoria = Utilidade (Utility)**, **Idioma = Português (BR)**.
Cada template tem um **botão de URL dinâmica**: no criador, escolha **Botões → Visitar site → Dinâmico**, cole a URL base e defina um exemplo.

> ⚠️ Regras da Meta: variáveis `{{n}}` não podem ter quebra de linha, tab, nem ficar coladas em espaços duplos. Dê um **exemplo** para cada variável (a Meta exige na submissão). Nosso código (`_shared/whatsapp.ts`) já sanitiza os valores no envio.

Rodapé opcional (recomendado p/ LGPD/opt-out), igual em todos: `Responda SAIR para parar de receber.`

---

## 1. `convocacao_reuniao`
**Corpo:**
```
Conselho {{1}}: reunião "{{2}}" em {{3}} às {{4}}. A pauta e a logística estão no link abaixo.
```
- Exemplos: {{1}}=`INEPAD` · {{2}}=`Reunião Ordinária` · {{3}}=`15/12/2026` · {{4}}=`14h00`
- **Botão URL (dinâmico):** texto `Ver convocação` · URL base `https://app.boardplan.com.br/?reuniao={{1}}` · exemplo do `{{1}}` = `abc123`

## 2. `ata_publicada`
**Corpo:**
```
A ata da reunião "{{1}}" ({{2}}) já está disponível. Toque para revisar e aprovar.
```
- Exemplos: {{1}}=`Reunião Ordinária` · {{2}}=`15/12/2026`
- **Botão URL (dinâmico):** texto `Abrir ata` · URL base `https://app.boardplan.com.br/?ata={{1}}` · exemplo = `tok_abc123`

## 3. `aprovacao_pendente`  (cobrança de aprovação)
**Corpo:**
```
Lembrete: sua aprovação da ata "{{1}}" está pendente. Toque para aprovar ou registrar ressalvas.
```
- Exemplos: {{1}}=`Reunião Ordinária`
- **Botão URL (dinâmico):** texto `Aprovar ata` · URL base `https://app.boardplan.com.br/?ata={{1}}` · exemplo = `tok_abc123`

## 4. `alerta_indicador`
**Corpo:**
```
Atenção, {{1}}: o indicador "{{2}}" ficou {{3}} na competência {{4}}. Veja a ação no plano.
```
- Exemplos: {{1}}=`João` · {{2}}=`Inadimplência` · {{3}}=`fora da meta` · {{4}}=`11/2026`
- **Botão URL (dinâmico):** texto `Ver plano` · URL base `https://app.boardplan.com.br/?acao={{1}}` · exemplo = `acao_123`

## 5. `lembrete_reuniao`  (24h antes)
**Corpo:**
```
Lembrete: a reunião "{{1}}" é amanhã, {{2}} às {{3}} ({{4}}).
```
- Exemplos: {{1}}=`Reunião Ordinária` · {{2}}=`16/12/2026` · {{3}}=`14h00` · {{4}}=`Híbrida`
- **Botão URL (dinâmico):** texto `Ver detalhes` · URL base `https://app.boardplan.com.br/?reuniao={{1}}` · exemplo = `abc123`

---

### Observações
- A URL base tem que ser **exatamente** `https://app.boardplan.com.br/?<param>={{1}}` — o nosso envio só preenche o sufixo `{{1}}` (o id/token).
- Depois de aprovados, os nomes dos templates (`convocacao_reuniao`, etc.) são usados nos hooks (convocação/ata/indicadores).
- O `hello_world` (que usamos no botão "Enviar teste") é um template padrão da Meta, já aprovado — não precisa submeter.
