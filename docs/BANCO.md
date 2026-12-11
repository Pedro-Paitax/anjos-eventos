# Banco de Dados — Anjos Eventos

## Banco principal

O banco de dados central do sistema é **PostgreSQL**, acessado via **Drizzle ORM** (`src/db/schema/*.ts`, migrations em `drizzle/`).

> **Atualização 2026-09-22 — corte de produção concluído.** O NocoDB deixou
> de ser a fonte de dados em produção (`docs/CHECKLIST_CORTE_PRODUCAO.md`).
> Produção roda com `DATA_SOURCE=oracle`, banco em PostgreSQL no Oracle
> Cloud. O NocoDB e o Postgres local ("ender") continuam ligados só como
> janela de observação/rollback (Fase C, em andamento) — não escrever
> nenhum código novo assumindo NocoDB como fonte de verdade. Em
> desenvolvimento local, o default de `DATA_SOURCE` continua `"nocodb"`
> (`src/lib/data-source.ts`) até que o Postgres local de dev tenha os
> mesmos dados carregados.
>
> Esta versão do documento foi reescrita a partir do schema Drizzle real
> (`src/db/schema/*.ts`, `drizzle/0000_hot_madame_hydra.sql`,
> `drizzle/0001_tabelas_faltantes.sql`, `database/init/01..06.sql`), não do
> NocoDB. A versão anterior (corrigida em 2026-09-08 contra o NocoDB) está
> obsoleta — o NocoDB é fonte legada, não a fonte de verdade do schema.
> Ver `docs/schema-fisico-detalhado.md` para o racional de design de cada
> tabela (por que cada tipo/constraint foi escolhido, lacunas resolvidas
> durante o desenho).

Antes de alterar estruturas ou operações relacionadas ao banco, o agente deve verificar o schema existente (código Drizzle + `information_schema` do Postgres real, quando houver acesso).

---

# Núcleo existente (`src/db/schema/nucleo-existente.ts`)

Tabelas que já existiam fisicamente no Postgres local (`database/init/01..06.sql`) antes da migração do catálogo — nunca estiveram no NocoDB. Migradas para o Oracle no corte de produção preservando a mesma estrutura.

## `empresas`

| Coluna | Tipo | Constraints |
|---|---|---|
| id | serial | PK |
| nome | text | NOT NULL, UNIQUE |
| created_at | timestamp | default now() |

## `usuarios`

| Coluna | Tipo | Constraints |
|---|---|---|
| id | serial | PK |
| nome | text | NOT NULL, UNIQUE |
| created_at | timestamp | default now() |

Autenticação sem senha — ver seção "Autenticação" abaixo.

## `eventos`

42 colunas (herdadas de `database/init/01-schema.sql` + `03-evento-detalhes.sql` + `04-evento-detalhes-empresa.sql` + `05-cardapio-categorias.sql` + `06-precificacao-cardapio.sql`).

| Coluna | Tipo | Constraints |
|---|---|---|
| id | serial | PK |
| empresa_id | integer | FK → `empresas.id`, NOT NULL |
| cliente | text | NOT NULL |
| data_evento | timestamp | NOT NULL |
| tipo_evento | text | — |
| num_convidados | integer | **só existe no espelho do Oracle, não no Postgres local** (dívida herdada, remoção planejada, ver nota no código) |
| status | text | NOT NULL, default `'orcado'`, CHECK IN (`orcado`, `confirmado`, `realizado`, `cancelado`) |
| valor | numeric(10,2) | — |
| observacoes | text | — |
| created_at / updated_at | timestamp | default now() |
| detalhes | jsonb | — |
| qtd_adultos, qtd_criancas_ate_5, qtd_criancas_5_a_10, qtd_fornecedores | integer | — |
| cardapio_carnes, cardapio_acompanhamentos, cardapio_saladas, cardapio_bebidas, cardapio_entrada, cardapio_sobremesa | text | — |
| preco_pessoa, preco_crianca_meia, valor_garcom, taxa_deslocamento | numeric(10,2) | — |
| qtd_garcons, qtd_churrasqueiros, qtd_copeiras, quantidade_copeira_sugerida | integer | — |
| custo_copeira_total, custo_assador_total | numeric(10,2) | uso interno (Margem Real) — nunca exibidos ao cliente |
| contato, telefone, endereco_evento | text | — |
| hora_chegada_equipe, hora_aperitivo, hora_almoco, hora_encerramento | time | — |
| prazo_pagamento | date | — |
| chave_pix | text | — |
| caminho_contrato | text | — |
| regiao_metropolitana_curitiba | boolean | controla `Taxa_Deslocamento` (R$250 vs R$0) |

Índices: `empresa_id`, `data_evento`, `status`.

**Campo `Veiculo` (motor logístico)**: removido — decisão DESCARTADA em `docs/DECISOES.md` ("Motor logístico"), confirmado ausente tanto no Postgres quanto no schema real.

## `contratos`

| Coluna | Tipo | Constraints |
|---|---|---|
| id | serial | PK |
| evento_id | integer | FK → `eventos.id`, ON DELETE CASCADE, NOT NULL |
| arquivo_pdf | text | NOT NULL |
| dados_extraidos_raw | jsonb | — |
| confirmado_por | text | — |
| confirmado_em | timestamp | — |
| created_at | timestamp | default now() |

Índice: `evento_id`.

---

# Catálogo e Orçamento (`src/db/schema/preparos.ts`, `insumos.ts`, `composicao.ts`, `cardapio-referencia.ts`, `orcamentos.ts`, `catalogo-complementar.ts`)

Migradas via `drizzle/0000_hot_madame_hydra.sql` (7 tabelas) + `drizzle/0001_tabelas_faltantes.sql` (6 tabelas). Espelham o antigo schema do NocoDB, com nomes/tipos revisados — ver `docs/schema-fisico-detalhado.md` para o racional completo de cada decisão de tipo/constraint.

## `preparos`

| Coluna | Tipo | Constraints |
|---|---|---|
| id | serial | PK |
| nome_preparo | text | NOT NULL |
| categoria | enum `categoria_preparo` (Bebidas, Carnes, Entrada, Guarnições, Massas, Molhos, Saladas, Sobremesa) | NOT NULL |
| rendimento | numeric(10,3) | NOT NULL |
| unidade_rendimento | enum `unidade_rendimento` (G, ML, Unidade) | NOT NULL |
| apresentacao_utensilio | text | nullable (texto livre — substitui o multi-select "Requisitos de Logística" do NocoDB) |
| tags | enum `restricao_alimentar` (Vegano, Vegetariano, Sem Gluten, Sem Lactose), array | nullable |
| modo_preparo | text | NOT NULL |
| tempo_preparo_minutos | integer | nullable |
| peso_atratividade | numeric(6,2) | nullable, **sem DEFAULT deliberadamente** — fail-fast se ausente (motor de dimensionamento) |
| subcategoria_proteina | enum (Carne Vermelha, Ovino, Suíno, Peixe, Aves) | nullable, só preenchido quando `categoria = Carnes` |
| porcao_maxima_individual | numeric(10,3) | nullable (Hard Cap) |
| peso_medio_unidade_g | numeric(10,3) | nullable no schema, **obrigatório por validação de aplicação** quando `unidade_rendimento = Unidade` dentro de macro em g/ml |

Categoria `Saladas` **não** foi dividida em Leves/Pesadas neste campo — só o agrupamento visual (`headers_ui` → `macro_categorias`) foi dividido, ver decisão "Divisão de Saladas Leves e Pesadas" em `docs/DECISOES.md`.

## `insumos`

| Coluna | Tipo | Constraints |
|---|---|---|
| id | serial | PK |
| nome | text | NOT NULL, UNIQUE |
| unidade | enum `unidade_insumo` (KG, Litro, Unidade, Maço) | NOT NULL |
| preco | numeric(10,4) | nullable (alguns insumos "grátis" têm preço vazio) — **já inclui margem interna de 10-15% sobre o custo de fornecedor**, não é preço bruto (ver `docs/DECISOES.md`) |
| fator_correcao | numeric(4,3) | nullable — vazio ou 0 → custo tratado como R$0 (evita divisão por zero, `src/lib/custo-preparo.ts`) |

"Preço Corrigido" não é coluna física — calculado em runtime em `src/lib/custo-preparo.ts`, deliberadamente (evita duas fontes de verdade divergentes).

## `composicao`

| Coluna | Tipo | Constraints |
|---|---|---|
| id | serial | PK |
| quantidade | numeric(10,4) | NOT NULL — mesma unidade comercial do Insumo referenciado, nunca convertida |
| insumo_id | integer | FK → `insumos.id`, NOT NULL, sem regra de ON DELETE explícita (efeito prático = RESTRICT) |
| preparo_id | integer | FK → `preparos.id`, ON DELETE CASCADE, NOT NULL |

## `macro_categorias`

| Coluna | Tipo | Constraints |
|---|---|---|
| id | serial | PK |
| nome_macro | text | NOT NULL, UNIQUE |
| capacidade_teto | numeric(8,2) | NOT NULL |
| unidade | enum `unidade_macro` (g, ml) | NOT NULL |

## `headers_ui`

| Coluna | Tipo | Constraints |
|---|---|---|
| id | serial | PK |
| nome_exibicao | text | NOT NULL, UNIQUE |
| macro_categoria_id | integer | FK → `macro_categorias.id`, NOT NULL |

## `header_preparo` (junção N:N nativa)

| Coluna | Tipo | Constraints |
|---|---|---|
| header_ui_id | integer | FK → `headers_ui.id`, ON DELETE CASCADE |
| preparo_id | integer | FK → `preparos.id`, ON DELETE CASCADE |

PK composta (`header_ui_id`, `preparo_id`). No NocoDB essa relação era gerenciada internamente (tabela `nc_*`); aqui é uma tabela de junção própria.

## `orcamentos`

| Coluna | Tipo | Constraints |
|---|---|---|
| id | serial | PK |
| evento_id | integer | FK → `eventos.id`, nullable (só preenchido quando o orçamento vira evento) |
| empresa_id | integer | FK → `empresas.id`, NOT NULL |
| cliente_nome | text | nullable |
| num_convidados | integer | NOT NULL |
| status | enum `status_orcamento` (Simulação, Enviado, Aceito, Recusado) | NOT NULL |
| desconto_tipo | enum `desconto_tipo` (Percentual, Valor Fixo, Nenhum) | nullable |
| desconto_valor | numeric(10,2) | nullable |
| usar_preco_fixo_modelo | boolean | NOT NULL, default `false` — só `true` quando um Cardápio Modelo com preço fixo foi carregado |
| criado_em / atualizado_em | timestamp | NOT NULL, default now() (atualizado pela aplicação, sem trigger de banco) |

`Valor_Base_Por_Pessoa` **não existe** — removido deliberadamente (decisão "Arquitetura Financeira do Orçamento" / Lacuna 1, `docs/DECISOES.md`). `Valor_Sugerido_Por_Pessoa` nunca é persistido, sempre calculado em tempo real.

## `itens_orcamento`

| Coluna | Tipo | Constraints |
|---|---|---|
| id | serial | PK |
| orcamento_id | integer | FK → `orcamentos.id`, NOT NULL, sem regra de ON DELETE explícita (comportamento padrão NO ACTION) |
| preparo_id | integer | FK → `preparos.id`, ON DELETE RESTRICT, NOT NULL |

Não armazena quantidade, porção nem Header_UI — tudo resolvido dinamicamente a cada cálculo.

## `itens_evento_confirmados`

Definição mínima — tabela fora do escopo original do desenho detalhado, existe para suportar o ON DELETE RESTRICT de `preparos` e o histórico de eventos confirmados.

| Coluna | Tipo | Constraints |
|---|---|---|
| id | serial | PK |
| evento_id | integer | FK → `eventos.id`, NOT NULL |
| preparo_id | integer | FK → `preparos.id`, ON DELETE RESTRICT, NOT NULL |
| orcamento_origem_id | integer | FK → `orcamentos.id`, nullable |
| quantidade_confirmada | numeric(10,4) | NOT NULL |
| custo_unitario_snapshot | numeric(10,4) | NOT NULL |

Redesenho completo desta tabela segue pendente (marcado explicitamente no código como definição mínima).

## `hierarquia_proteina`

| Coluna | Tipo | Constraints |
|---|---|---|
| id | serial | PK |
| subcategoria | enum (Carne Vermelha, Ovino, Suíno, Peixe, Aves) | NOT NULL |
| peso_padrao | numeric(6,2) | NOT NULL |
| origem_dado | enum `origem_dado` (Dado Operacional, Estimativa Heurística) | NOT NULL |

Pesos vigentes: ver `docs/DECISOES.md`, seção "Hierarquia de proteínas" — fonte de verdade sobre os valores. `docs/REGRAS_NEGOCIO.md` reflete os mesmos valores.

## `configuracoes_globais`

Linha única (id=1) hoje.

| Coluna | Tipo | Constraints |
|---|---|---|
| id | serial | PK |
| tolerancia_troca_preco_fixo | numeric(10,2) | NOT NULL — hoje 1,99, ajustável sem deploy |

## `cardapios_modelo`

| Coluna | Tipo | Constraints |
|---|---|---|
| id | serial | PK |
| nome | text | NOT NULL |
| descricao | text | nullable |
| preco_fixo_por_pessoa | numeric(10,2) | nullable — nulo = cardápio sob cálculo dinâmico (custo × 1,40) |

## `cardapio_modelo_itens`

| Coluna | Tipo | Constraints |
|---|---|---|
| id | serial | PK |
| cardapio_modelo_id | integer | FK → `cardapios_modelo.id`, ON DELETE CASCADE, NOT NULL |
| preparo_id | integer | FK → `preparos.id`, NOT NULL |

## `orcamento_itens_adicionais`

| Coluna | Tipo | Constraints |
|---|---|---|
| id | serial | PK |
| descricao | text | NOT NULL |
| valor | numeric(10,2) | NOT NULL |
| orcamento_id | integer | FK → `orcamentos.id`, NOT NULL, sem regra de ON DELETE explícita |

Representa receita adicional cobrada do cliente — ver `docs/REGRAS_NEGOCIO.md`.

---

# Prospecção comercial (`src/db/schema/prospeccao.ts`)

> Migração `drizzle/0008_prospeccao.sql` — aplicada em produção em
> 2026-10-28. Só aditiva: 5 tabelas novas, 11 índices e 13 FKs entre elas e
> para `usuarios`. Uso e regras: `docs/PROSPECCAO.md`.

Domínios em `text` + `CHECK` (listas em `src/lib/prospeccao-opcoes.ts`).

| Tabela | Conteúdo |
|---|---|
| `leads` | estabelecimento: identificação, contatos públicos (telefone com DDI, Instagram sem @), resumo comercial, `status`, `nao_contatar` + motivo, próxima ação, responsável (`usuarios`), `nome_normalizado` e `dominio` (deduplicação) |
| `lead_evidencias` | fonte, URL, data da consulta, tipo, `natureza` (fato/inferência), `campo` do cadastro sustentado, fato, trecho, confiança, verificação |
| `lead_qualificacoes` | uma linha por avaliação (vigente = mais recente): `dimensoes` jsonb, pontuação, máximo possível, completude, prioridade, provisória, confiança |
| `lead_mensagens` | versão por lead, canal, objetivo, assunto, conteúdo, estado, `evidencia_ids` + `fatos_usados` (cópia), gerador/modelo, quem criou/editou/aprovou/enviou e quando |
| `lead_interacoes` | envio confirmado, resposta, reunião, proposta, conversão, sem interesse, não contatar, reativação, nota — com usuário e data |

Sem DELETE pela aplicação: o histórico comercial é preservado.

`lead_mensagens.gerador`: `modelo_local`, `manual`, `anthropic` (0008) e `gemini`
— este pela `drizzle/0009_lead_mensagens_gerador_gemini.sql`, aplicada em
produção em 2026-10-28 (troca o CHECK, ver `docs/DECISOES.md`).

### Envio automático (migração `0010`, APLICADA — conferido no banco em 2026-11-05; envio segue desligado)

> Conferência de 2026-11-05 (SELECT no Oracle): as duas tabelas existem, com 0 linhas
> (`prospeccao_envio_config` sem a linha única, `prospeccao_fila_envio` vazia), ou seja, o
> envio automático nunca foi ligado. A data exata da aplicação não está registrada.

`drizzle/0010_prospeccao_envio_automatico.sql`: só `CREATE TABLE`, FKs e índices.

| Tabela | Conteúdo |
|---|---|
| `prospeccao_envio_config` | linha única (`id = 1`, CHECK): `ativo` (padrão `false`), `limite_diario` (CHECK 1–10), `nome_remetente`, `mensagem_modelo_id` → `lead_mensagens` (a mensagem do Gemini validada por uma pessoa), `ligado_por` → `usuarios`, `ligado_em`. CHECK: ligado exige mensagem-modelo e remetente. Sem a linha = desligado |
| `prospeccao_fila_envio` | um item por abordagem: `lead_id` (CASCADE), `estado` (`pendente`, `enviando`, `enviada`, `falhou`, `cancelada`, `conferir`), `tentativas`, `motivo` (curto, sem dado pessoal), `mensagem_id`, `enfileirado_por`, datas. Índice único parcial: um lead só tem um item em `pendente`/`enviando`/`conferir` |

`lead_mensagens.enviada_por` nulo + `gerador = 'gemini'` + `estado = 'enviada'` = enviada pelo envio automático.

---

# Versões de preparo (`src/db/schema/preparo-variacoes.ts`)

> Migração `drizzle/0012_preparo_variacoes.sql` — **APLICADA** (conferido no banco em
> 2026-11-05: tabela `preparo_variacoes` existe, com 28 linhas; a data exata da aplicação não
> está registrada). Só aditiva.

## `preparo_variacoes`

| Coluna | Tipo | Constraints |
|---|---|---|
| preparo_id | integer | PK, FK → `preparos.id`, ON DELETE CASCADE (a versão) |
| base_preparo_id | integer | FK → `preparos.id`, ON DELETE CASCADE, NOT NULL; índice |
| created_at | timestamptz | default now() |

CHECK: `preparo_id <> base_preparo_id`. Um nível só (versão de versão não existe) e o base não pode ser versão: checado na aplicação (`src/lib/preparos-variacoes.ts`, sob `pg_advisory_xact_lock`).

Só agrupamento de tela ("Fraldinha" → "com Chimichurri"): nenhum cálculo de custo, porção, preço, orçamento, ficha técnica ou lista de compras lê esta tabela. Cada versão continua sendo um preparo completo. Apagar o base ou a versão apaga só o vínculo.

---

# Fornecedores e histórico de preços (`src/db/schema/fornecedores.ts`, `precos.ts`)

> Migração `drizzle/0011_precos_fornecedores.sql` — SQL aprovado pelo Pedro em 2026-11-02; aplicar com `scripts/aplicar-migracao-0011.sh` antes do deploy.
> Só aditiva. Regras e motivos: `docs/DECISOES.md`, "Fornecedores e histórico de preços dos insumos".
> Domínios em `text` + `CHECK` (listas em `src/lib/precos-opcoes.ts`).

| Tabela | Conteúdo |
|---|---|
| `fornecedores` | `nome` (UNIQUE), `telefone` (dígitos com DDI), `observacoes`, `ativo` (padrão `true`) |
| `cotacoes` | um documento de preços: `fornecedor_id`, `data_cotacao`, `origem` (`pdf_ia`, `planilha`, `manual`), `arquivo_nome`, `status` (`rascunho`, `aprovada`, `descartada`), quem registrou/aprovou e quando |
| `historico_precos` | um preço observado: `insumo_id` (nulo = item ainda não ligado), `fornecedor_id`, `cotacao_id` (CASCADE; nulo = registro avulso), `nome_no_fornecedor`, `unidade_fornecedor`, `preco` numeric(10,4) **bruto, sem a margem interna**, `fonte` (`cotacao_pdf`, `nota_fiscal`, `pesquisa_web`, `ceasa`, `manual`), `observado_em` (date), `url_fonte`, `registrado_por` |

Colunas novas em `insumos` (todas nulas): `fornecedor_principal_id` → `fornecedores`, `canal` (`atacado`/`varejo`), `fonte_preco` (mesma lista de `historico_precos.fonte`), `preco_atualizado_em`. Lidas e gravadas só por `src/lib/precos-insumo.ts`.

Leituras de preço só consideram linhas avulsas ou de cotação `aprovada`.

---

# Checklist de carregamento (`src/db/schema/itens-carga.ts`, `insumos.ts`)

> Migração `drizzle/0016_checklist_carregamento.sql` — **APLICADA em 2026-11-23** junto com a 0015
> (mesma transação), e os dados logo depois (62 itens, 6 temperos fixos ligados, 13 `eh_tempero`).
> SQL e dados aprovados pelo Pedro em 2026-11-23. Dump antes:
> `~/backups-anjos-eventos/pre-0015-0016-20261123-151915.dump`. Só aditiva: 2 tabelas novas e 1 coluna com default em
> `insumos`. Dados iniciais em `scripts/dados-0016-checklist-carregamento.sql` (também não aplicado,
> roda depois da 0016). Spec: `docs/specs/SPEC_CHECKLIST_CARREGAMENTO.md`; decisões em
> `docs/DECISOES.md`, "Checklist de carregamento do Senhor Churrasco". Lidas e gravadas só por
> `src/lib/checklist-carregamento-dados.ts`, com try/catch: sem a migração, a tela do evento e a
> ficha abrem normalmente e o checklist explica que falta a migração.

## `itens_carga` (cadastro de itens; o Pedro acrescenta itens sem mexer no código)

| Coluna | Tipo | Constraints |
|---|---|---|
| id | serial | PK |
| nome | text | NOT NULL, UNIQUE |
| categoria | text | NOT NULL, CHECK em Talheres de serviço, Churrasco, Limpeza, Temperos, Louças e servir, Bebidas, Equipamentos, Descartáveis, Equipe |
| subgrupo | text | nullable ("Fixos", "Buffet", "Sempre") |
| sempre | boolean | NOT NULL, default false — vai em todo evento |
| marcavel_ficha | boolean | NOT NULL, default false — aparece na lista de marcar da ficha |
| regra | text | nullable, CHECK em `so_casamento`, `dois_por_preparo` |
| insumo_id | integer | FK → `insumos.id`, ON DELETE SET NULL — tempero fixo ligado ao insumo (não repete o do cardápio) |
| ordem | integer | NOT NULL, default 0 — ordem dentro da categoria |
| ativo | boolean | NOT NULL, default true |

Local de armazenamento (seção 7 do spec, planejado): entra depois só com `ALTER TABLE itens_carga ADD COLUMN local text`.

## `preparo_itens_carga` (N:N ficha ↔ item de carga)

| Coluna | Tipo | Constraints |
|---|---|---|
| preparo_id | integer | PK (com item_carga_id), FK → `preparos.id`, ON DELETE CASCADE |
| item_carga_id | integer | PK, FK → `itens_carga.id` (NO ACTION); índice |

Coluna nova em `insumos`: `eh_tempero` boolean NOT NULL default false — os temperos das fichas do cardápio entram no checklist.

---

# Regras de ON DELETE (resumo)

| Tabela filha | FK | Regra |
|---|---|---|
| `contratos.evento_id` | → `eventos` | CASCADE |
| `composicao.preparo_id` | → `preparos` | CASCADE |
| `composicao.insumo_id` | → `insumos` | NO ACTION (efeito = RESTRICT) |
| `header_preparo.*` | → `headers_ui` / `preparos` | CASCADE (ambos os lados) |
| `itens_orcamento.preparo_id` | → `preparos` | RESTRICT |
| `itens_orcamento.orcamento_id` | → `orcamentos` | NO ACTION (não formalizado — candidato a CASCADE, ver `docs/schema-fisico-detalhado.md` Lacuna 5) |
| `itens_evento_confirmados.preparo_id` | → `preparos` | RESTRICT |
| `cardapio_modelo_itens.cardapio_modelo_id` | → `cardapios_modelo` | CASCADE |
| `orcamento_itens_adicionais.orcamento_id` | → `orcamentos` | NO ACTION (não formalizado) |
| `eventos.empresa_id` | → `empresas` | NO ACTION |
| `lead_evidencias` / `lead_qualificacoes` / `lead_mensagens` / `lead_interacoes` `.lead_id` | → `leads` | CASCADE (a aplicação não apaga leads) |
| `lead_interacoes.mensagem_id` | → `lead_mensagens` | NO ACTION |
| colunas de usuário da prospecção (`*_por`, `usuario_id`, `responsavel_usuario_id`) | → `usuarios` | NO ACTION |
| `historico_precos.cotacao_id` | → `cotacoes` | CASCADE (a aplicação não apaga cotações) |
| `preparo_variacoes.preparo_id` / `.base_preparo_id` | → `preparos` | CASCADE (só o vínculo some) |
| `historico_precos.insumo_id` / `.fornecedor_id`, `cotacoes.fornecedor_id`, `insumos.fornecedor_principal_id` | → `insumos` / `fornecedores` | NO ACTION |

`eventos` (hard delete via `src/lib/eventos.ts`, `DELETE FROM eventos`) hoje não tem restrição por status — ver `docs/REGRAS_NEGOCIO.md` seção 3.

---

# Autenticação

Não há senha. `usuarios` só armazena `id`/`nome`. Login é seleção de nome (`/login`), grava cookie `usuario_atual` httpOnly, `secure: false` (deliberado — app roda HTTP puro sobre Tailscale, `src/lib/usuario-atual.ts`). Sem middleware global; cada Server Action decide via `obterUsuarioAtual()`.

---

# Histórico / snapshots

Ao confirmar um orçamento como evento, `itens_evento_confirmados` congela `quantidade_confirmada` e `custo_unitario_snapshot`. Esses valores não devem ser recalculados retroativamente por alterações futuras nos preços.

## API de integração (migração `0017`, NÃO aplicada em produção — 2026-12-11)

Tabelas novas, sem alterar as existentes. Detalhes em `docs/api-integracao/README.md`.

| Tabela | Conteúdo |
|---|---|
| `integracao_tokens` | `nome`, `sistema` (ex.: `muse`), `prefixo` (público, único), `hash_segredo` (SHA-256; o token em claro nunca é gravado), `escopos text[]` (CHECK: ao menos 1), `expira_em`, `revogado_em`, `ultimo_uso_em`, `substituido_por` (rotação) |
| `integracao_idempotencia` | resposta de POST por (`token_id`, `chave`) — UNIQUE; `operacao`, `hash_corpo`, `status_http`, `resposta` (text, nulo enquanto processa). FK `token_id` ON DELETE CASCADE. Limpeza após 30 dias |
| `integracao_auditoria` | uma linha por requisição: `token_id` (nulo se não autenticou; ON DELETE SET NULL), `metodo`, `rota`, `operation_id`, `status_http`, `ip`, `idempotency_key`, `recurso_tipo`/`recurso_id`, `detalhe jsonb` (corpo dos POST e motivo de recusa), `duracao_ms`. Índices em `criado_em` e `token_id` |

---

# Regra de segurança

Antes de criar tabela, remover tabela, alterar coluna, alterar relacionamento, alterar tipo de campo ou alterar constraint:

- consultar o schema Drizzle (`src/db/schema/*.ts`) e as migrations em `drizzle/`;
- gerar migration via `drizzle-kit` (nunca DDL manual direto no Postgres de produção sem migration correspondente versionada);
- verificar o banco real via `information_schema` quando houver acesso.

Nunca assumir que a documentação está mais atualizada que o schema Drizzle/banco real sem verificar.
