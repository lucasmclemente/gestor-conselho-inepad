# Plano de desenvolvimento: MVP Boardplan para Cooperativas e Filantrópicas

> Criado em 15/12/2026 (v2: escopo revisto no mesmo dia).
> **Objetivo:** um MVP demonstrável em **produção**, numa **conta demo**, que atenda às necessidades de governança comuns a **cooperativas** (Unimeds, cooperativas de café) e **instituições filantrópicas** (fundações e associações, como a Unifeg/FEG).
> **Primeira vitrine:** reunião com a Unimed do Brasil (ainda sem data). Depois: cooperativas de café e Unifeg.

### Fora do MVP (decisão de 15/12/2026)

**Calendário regulatório** (obrigações ANS, prestação de contas ao Ministério Público, CEBAS etc.) **fica fora**. Só será construído se houver abertura da Unimed do Brasil e ela confirmar a necessidade. O desenho está guardado no Apêndice A, para não se perder.

---

## 0. Princípios

1. **Não é uma versão separada.** É um **pacote vertical** sobre o mesmo Boardplan multi-tenant, ligado por cliente (`clients.segment`), como os add-ons `qa_enabled`/`strategy_enabled`.
2. **Uma base, dois segmentos.** Os módulos são os mesmos; muda a **terminologia** e os **padrões**:

   | | Cooperativa | Filantrópica: fundação | Filantrópica: associação |
   |---|---|---|---|
   | Órgão máximo | Assembleia Geral (cooperados) | Conselho Curador | Assembleia Geral (associados) |
   | Administração | Conselho de Administração + Diretoria | Diretoria / Conselho Diretor | Diretoria |
   | Fiscalização | Conselho Fiscal | Conselho Fiscal | Conselho Fiscal |
   | Colegiados amplos | Núcleos, comitês | Colegiados acadêmicos da mantida (CONSU, CONSEPE) | Comissões |
   | Base de participantes | Cooperados | — (curadores e conselheiros) | Associados |

3. **Componentizar.** Cada módulo novo vai em `components/` (o `App.tsx` já tem ~8.600 linhas).
4. **Parâmetros legais configuráveis, nunca fixos no código.** Prazo do edital, quórum por chamada, duração de mandato e renovação mínima vêm de regras por órgão, com **padrões a validar** com jurídico (marcados ⚖). Cooperativa segue a Lei 5.764/71; fundação e associação seguem o próprio estatuto (o Código Civil dá pouca regra fixa), então lá o padrão é "vazio, o cliente configura".
5. **Mesmo padrão de segurança.** Toda tabela nova tem `client_id text`, RLS com os helpers de governança e entra no gate RESTRICTIVE de MFA (`mfa_satisfied()`). `export_client_data`/`purge_client_data` pegam tabelas novas com `client_id` automaticamente.
6. **Divergência prod × develop.** RLS que toque o núcleo precisa de variante `_PROD` (schema `internal.*`). Tabelas novas podem usar `jwt_*` nos dois ambientes.
7. **Fluxo de sempre:** develop → teste → main; Edge Functions são deployadas à mão em cada ambiente.

---

## 1. Visão das fases

| Fase | Entrega | Estimativa* | Depende de |
|---|---|---|---|
| **Pré** | ~~Subir para prod os papéis por cliente / assentos~~ ✅ já estava em prod | — | — |
| **F0** | Fundação: segmentos, tipos de órgão, regras, terminologia, esqueleto das contas demo | 1 semana | Pré |
| **F1** | Mandatos e eleições | 1,5 semana | F0 |
| **F2** | Conflito de interesses | 1 semana | F0 |
| **🎯 Marco** | **Marcar a reunião** com a Unimed do Brasil para ~4 semanas depois | — | F1 e F2 em produção |
| **F3** | Assembleia e colegiados ampliados | 3–4 semanas | F0, F1, F2 |
| **F4** | Contas demo completas + roteiros + ensaio | 1 semana (em paralelo ao fim da F3) | todas |

\* Ritmo atual (1 dev + IA). Total ≈ 8 semanas até a demo completa.

---

## 2. Pré: papéis por cliente em produção ✅ (já concluído)

Verificado em 15/12/2026: os papéis por cliente e os assentos de conselheiro já estão **em produção desde 27/11/2026** (migrações 20260779/80/81_PROD + front na `main`), assim como o resumo de materiais por IA (09/12). A main e a develop diferem só no digest semanal do WhatsApp. Única pendência a conferir: se a coluna `meetings.ai_materials_summary` (20260784) já foi criada na prod.

---

## 3. F0 — Fundação

**Banco (migração `20260790_segmento_fundacao.sql`):** ✅ rodada na develop e também na **produção** (15/12/2026, por engano, mas inofensiva: aditiva, 22 clientes ficaram `empresa`, 4 comitês ficaram `comite`, `orgao_regras` vazia com RLS + MFA). Não precisa rodar de novo na subida da F0.
- `clients.segment text default 'empresa'` (`empresa` | `cooperativa` | `fundacao` | `associacao`).
- `comites.tipo text default 'comite'` (`comite` | `conselho_fiscal` | `diretoria` | `conselho_curador` | `conselho_etica` | `colegiado`). Cada órgão continua sendo um espaço isolado (reaproveita o RLS dos comitês). O órgão principal do cliente segue sendo o `comite_id IS NULL`, com nome conforme o segmento (Conselho de Administração na cooperativa, Conselho Curador na fundação).
- `orgao_regras`: `client_id`, `orgao_key` (`'principal'` ou o uuid do comitê), `mandato_meses`, `renovacao_minima_pct`, `max_reeleicoes`, `antecedencia_edital_dias`, `quorum_1a`/`quorum_2a`/`quorum_3a_min`. Padrões ⚖ para cooperativa (Lei 5.764: renovação mínima de 1/3 do Conselho de Administração; Conselho Fiscal com renovação anual parcial; quórum de 2/3, metade+1 e mínimo de 10 nas três chamadas). Fundação e associação: em branco.

**Frontend:**
- Seletor "Segmento" em Contas de Clientes (SuperAdmin).
- **Dicionário de terminologia** por segmento (`services/segmentTerms.ts`): "Cooperados/Associados", "Assembleia Geral", "Conselho Curador", nome do órgão principal etc. Usado em menus, e-mails e PDFs.
- Menu **"Governança institucional"** (só com segmento ≠ empresa), com as abas que as fases preenchem: Órgãos e mandatos · Conflitos · Assembleias.
- Tela "Órgãos": órgão principal + espaços por tipo, com as regras de cada um.

**Contas demo (esqueleto), em produção, com nomes neutros:**
- **"Cooperativa Médica Exemplo"** (`cooperativa`), para Unimeds.
- **"Fundação Educacional Exemplo"** (`fundacao`, mantenedora de um centro universitário), para Unifeg e similares.
- Script idempotente em `scripts/demo-segmentos/` (padrão `service_role`), enriquecido a cada fase.

---

## 4. F1 — Mandatos e eleições

**Problema (comum aos dois segmentos):** saber quem compõe cada órgão, quando vence cada mandato e se a renovação está sendo cumprida. Na fundação, curadores muitas vezes são indicados por entidades (prefeitura, diocese, associação comercial); na cooperativa, eleitos em AGO.

**Banco:**
- `orgao_mandatos`: `id`, `client_id`, `orgao_key`, `member_id` (nullable: suplente pode não ter login), `nome`, `cargo` (Presidente, Vice, Secretário, Conselheiro, Curador, Suplente, Diretor…), `inicio`, `fim`, `forma` (`eleito` | `indicado` | `nato`), `indicado_por` (entidade, quando indicado), `eleito_em_meeting_id`, `status` (`vigente` | `encerrado` | `renunciou` | `substituido`), `obs`.

**Funcionalidades:**
- **Composição atual** por órgão (cargo, forma de investidura e barra de tempo de mandato).
- **Histórico** de composição por órgão e por pessoa.
- **Alertas de vencimento** em 90/60/30 dias: card no Dashboard + e-mail semanal (no padrão do `cron-cobrar-comites`). Para mandatos indicados: lembrete para pedir a nova indicação à entidade.
- **Checagem de regras:** ao registrar uma eleição, calcula a % de renovação e alerta se ficar abaixo do mínimo; alerta quando alguém excede o limite de reeleições.
- **Registrar eleição/indicação** (manual nesta fase; na F3 a Assembleia alimenta automaticamente).
- **PDF da composição** dos órgãos (pedido com frequência em cartório, banco e editais).
- Botão "dar acesso ao Boardplan" para o novo membro (sem sincronização automática com os assentos).

---

## 5. F2 — Conflito de interesses

**Problema:** na cooperativa médica, o cooperado é dono, conselheiro e prestador. Na filantrópica, dirigentes não podem obter vantagem da entidade e as transações com partes relacionadas são sensíveis (manutenção de imunidade/certificação). Nos dois casos, quem tem conflito precisa se declarar, ficar fora da decisão e isso tem de constar na ata.

**Dados:** `deliberacoes[i].impedidos = { [nome]: { motivo, declaradoEm, via: 'app'|'email'|'secretaria' } }` e `pautas[i].conflitos` (mesmas chaves) para itens sem votação.

**Funcionalidades:**
- **Declarar impedimento:** pelo conselheiro (no app ou pela página de voto por e-mail) ou pela secretaria durante a reunião.
- **Efeito no voto:** o impedido sai da lista de votantes elegíveis; `register-vote` e `vote-by-token` recusam o voto; `deliberationResult` (no app **e** em `register-vote`) conta sem os impedidos.
- **Na convocação:** "Declare aqui eventuais conflitos com os itens da pauta" (link com token HMAC `k:'conflito'`).
- **Na ata:** `generateAtaPDF.ts` imprime "Declarou-se impedido: Fulano (motivo)" no item; `draft-minutes` recebe os impedidos como dado estruturado.
- **Declaração anual de vínculos** (participação em hospital, laboratório, fornecedor, parentesco com funcionários): tabela `conflito_declaracoes` (`client_id`, `member_id`, `ano`, `texto`, `declarado_em`), com lembrete anual e painel "quem está em dia". Aviso na pauta quando o tema bate com um vínculo declarado (sugestão, nunca bloqueio).
- Alimenta a **Maturidade** (pilar Conduta).

---

## 6. 🎯 Marco: marcar a reunião

Com F1 e F2 em produção, já dá para mostrar 2 módulos novos sobre o produto atual. **Marcar a reunião com a Unimed do Brasil para ~4 semanas depois**, tempo de a F3 ficar pronta. Se a F3 atrasar, a Assembleia entra como "piloto controlado" (check-in + quórum + votação aberta, sem voto secreto).

---

## 7. F3 — Assembleia e colegiados ampliados

**Para quem:** AGO/AGE da cooperativa (centenas ou milhares de cooperados), Assembleia de associados da associação e **colegiados amplos** da fundação/mantida (ex. CONSU com dezenas de membros, muitos sem login no Boardplan).

**Ponto-chave:** esses participantes **não são usuários** do sistema. Ficam numa tabela própria e participam por link com token, no padrão das páginas públicas que já existem (`qa-public`, `vote-by-token`).

**Banco:**
- `participantes_base` (nome provisório; na UI aparece "Cooperados" ou "Associados" ou "Membros do colegiado"): `id`, `client_id`, `grupo` (ex. `cooperados`, `consu`), `nome`, `documento` (mascarado na UI), `email`, `telefone`, `situacao` (`ativo` | `desligado` | `eliminado`), `apto_votar`, `obs`. Import CSV (reaproveitar a lógica do `CrmImport`). ⚠ dado pessoal: cobrir no ROPA/LGPD.
- `assembleias`: `id`, `client_id`, `meeting_id` (a reunião `type='Assembleia'`, que reusa pauta/ata/materiais), `tipo` (`AGO` | `AGE` | `colegiado`), `grupo`, `edital_publicado_em`, `chamadas` jsonb, `status` (`convocada` | `aberta` | `encerrada`), `qa_session_id` (reusa Perguntas ao Vivo).
- `assembleia_presencas`: `assembleia_id`, `participante_id`, `checkin_em`, `via` (`qrcode` | `secretaria` | `online`), unique por participante.
- `assembleia_votacoes`: `id`, `assembleia_id`, `titulo`, `tipo` (`aberta` | `secreta`), `opcoes` jsonb (Aprovar/Reprovar/Abster, ou chapas/candidatos), `status`.
- `assembleia_votos_abertos`: `votacao_id`, `participante_id`, `opcao`.
- `assembleia_votos_secretos` (`votacao_id`, `opcao`, **sem** quem votou) + `assembleia_votou` (`votacao_id`, `participante_id`) **em tabela separada**: 1 voto por pessoa sem ligar o voto a ela. Inserção só por Edge Function (service role), numa transação.

**Funcionalidades:**
1. **Edital/convocação:** PDF a partir da pauta + chamadas + local; valida a antecedência mínima (quando configurada); registra a publicação; envia por e-mail em lote, com fila e respeitando o cap anti-spam.
2. **Check-in:** QR individual (token HMAC `k:'assembleia'`) ou pela secretaria (busca por nome/documento num tablet).
3. **Painel de quórum ao vivo:** presentes × aptos, por chamada, com texto claro ("Quórum atingido na 2ª chamada"); modo telão.
4. **Votação pelo celular:** a mesa abre o item, os presentes votam e o resultado aparece ao vivo. Aberta (contas, reforma de estatuto) ou secreta (eleições).
5. **Perguntas ao Vivo** integradas (mesmo QR).
6. **Encerramento:** lista de presença e resultados vão para a ata (`draft-minutes` + `generateAtaPDF`); os eleitos alimentam `orgao_mandatos` (F1) automaticamente.

**Edge Functions novas:** `assembleia-public` (info/check-in/votar; pública, valida token) e `assembleia-edital` (gera o PDF e envia).
**Riscos:** pico de acessos (testar ~500 votos em 1 minuto); voto secreto exige revisão de segurança antes da produção; votação por delegados ⚖ (perguntar se as Unimeds usam) fica para depois do MVP.

---

## 8. F4 — Contas demo e roteiros

- **"Cooperativa Médica Exemplo":** 12 meses de reuniões do Conselho de Administração e do Fiscal com atas aprovadas; 1 impedimento registrado numa deliberação de credenciamento; 2 mandatos vencendo em 60 dias; indicadores típicos (sinistralidade, liquidez, satisfação do beneficiário) com farol; maturidade preenchida (Selo Prata); AGO "em andamento" com ~200 cooperados fictícios para votar ao vivo.
- **"Fundação Educacional Exemplo":** Conselho Curador com curadores indicados por entidades e um mandato vencendo; Conselho Fiscal; colegiado acadêmico com ~40 membros e uma votação; declaração anual de vínculos com 2 pendências.
- **Roteiros de 20 minutos**, um por segmento. Atualizar o deck "Boardplan para Unimeds" (prints dos módulos; o slide "Em desenvolvimento" vira "Disponível" e o calendário regulatório sai de lá, virando "sob demanda") e criar o deck da filantrópica.
- **Ensaio** em produção, com celulares reais votando.

---

## 9. Pendências fora do código

- [ ] Validar os parâmetros ⚖ da cooperativa (edital, quórum, renovação, mandato) com o jurídico.
- [ ] Unimed do Brasil: modelos de edital e ata de AGO; se as singulares usam **delegados**; e, se houver abertura, se o **calendário regulatório** interessa (Apêndice A).
- [ ] Unifeg: como funcionam a indicação de curadores e os colegiados acadêmicos; o que o MP exige na prestação de contas (insumo para um eventual Apêndice A filantrópico).
- [ ] Rubrica de maturidade por segmento (conteúdo INEPAD), possível fase pós-MVP.
- [ ] ROPA/Política de Privacidade: incluir a base de cooperados/associados (LGPD).
- [ ] Condições comerciais do piloto (faixa para o terceiro setor).

---

## Apêndice A — Calendário regulatório (FORA DO MVP, sob demanda)

Construir só se a Unimed do Brasil (ou um cliente filantrópico) confirmar a necessidade. Estimativa: ~1,5 semana.

- `obrigacoes` (`titulo`, `orgao_key`, `base_legal`, `recorrencia`, `antecedencia_dias`, `responsavel`, `ativo`) + `obrigacao_ocorrencias` (`vencimento`, `status`, `concluida_em`, `evidencia_url`, `meeting_id`).
- Calendário mensal/anual + "próximos 90 dias" com farol; biblioteca de modelos por segmento (ANS para Unimed; MP/CEBAS para filantrópica, a validar com especialistas); cron diário gera ocorrências; atrasada → ação no Plano de Ação; alerta por e-mail; evidência anexada; "Realizar AGO" cria a reunião.
