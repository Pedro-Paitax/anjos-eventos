# Decisões Técnicas e de Negócio — Anjos Eventos

Este documento registra decisões já tomadas durante o desenvolvimento.

Estas decisões não devem ser alteradas automaticamente por agentes.

Uma sugestão de melhoria pode ser apresentada, mas qualquer mudança em uma decisão registrada aqui deve ser explicitamente aprovada.

---

# Status das decisões

Uma decisão pode estar em um dos seguintes estados:

- `APROVADA` — decisão definida e válida.
- `PENDENTE` — informação ainda precisa ser definida.
- `IMPLEMENTADA` — decisão já possui implementação correspondente.
- `VALIDADA` — implementação foi testada e validada.
- `DESCARTADA` — alternativa analisada e rejeitada.

---

# Arquitetura

## Banco central

Status: SUBSTITUÍDA (2026-09-16) — ver `docs/plano-migracao-postgres-vultr.md`

PostgreSQL é o banco de dados central.

NocoDB funciona como interface administrativa sobre o PostgreSQL.

**Esta decisão não é mais válida como guia de implementação.** O ADR
formal em `docs/plano-migracao-postgres-vultr.md` ("Migração de
Infraestrutura e Remoção do NocoDB — Plano Consolidado") a substitui:
NocoDB está sendo removido por completo, acesso ao banco passa a ser
direto via Drizzle ORM contra PostgreSQL puro, numa VPS Oracle Cloud
dedicada (identidade do provedor verificada via SSH/metadata OCI,
não apenas alegada). Mantida aqui riscada, não apagada, por histórico —
nenhum código novo deve ser escrito assumindo coexistência com o NocoDB
a partir de agora.

---

## Corte de Produção NocoDB → Oracle Cloud

Status: IMPLEMENTADA (2026-09-22) — Fase C (observação) em andamento

Corte de produção concluído: `DATA_SOURCE=oracle` em produção, app rodando
via PM2 na VPS Oracle Cloud, banco PostgreSQL no Oracle como fonte real.
Detalhes completos em `docs/CHECKLIST_CORTE_PRODUCAO.md`.

NocoDB e o PostgreSQL local ("ender") continuam ligados como janela de
observação/rollback (Fase C, 48-72h) — não são mais dependência de
produção, apenas rede de segurança temporária. Desligamento definitivo
do Postgres "ender" como fonte e configuração de snapshot de hardware da
instância Oracle seguem PENDENTES de aprovação/confirmação do Pedro —
não executar sem decisão explícita dele.

---

## Stack

Status: APROVADA

A aplicação utiliza:

- Next.js
- Node.js
- TypeScript
- Docker
- PostgreSQL
- NocoDB

Infraestrutura:

- Debian
- Docker
- Tailscale

---

# Motor de dimensionamento

Status: APROVADA

Não utilizar per capita estático como regra principal.

A quantidade deve ser calculada proporcionalmente ao peso dos itens dentro do teto da macro-categoria.

---

# Hard Cap

Status: APROVADA

O Hard Cap reduz a quantidade do item.

O excedente não é redistribuído para outros itens da categoria neste estágio.

Essa limitação é intencional.

---

# Hierarquia de proteínas

Status: APROVADA

A hierarquia automática aplica-se somente à categoria Carnes.

Pesos:

- Carne Vermelha: 2,0 (Origem: Dado Operacional)
- Suíno: 1,0 (Origem: Dado Operacional)
- Aves: 1,0 (Origem: Dado Operacional)
- Ovino: 1,3 (Origem: Dado Operacional — confirmado com o sócio)
- Peixe: 0,9 (Origem: Dado Operacional — confirmado com o sócio)

A tabela Hierarquia_Proteina deve ter uma coluna Origem_Dado (Dado Operacional / Estimativa Heurística). Hoje todos os 5 valores são Dado Operacional — a distinção permanece no schema para uso em futuras calibrações que venham a ser só estimadas, não para os valores atuais.

Contexto da calibração: Pedro validou com o sócio que um evento típico distribui 400g de proteína como 200g Carne Vermelha + 100g Suíno + 100g Aves (proporção 2:1:1), o que corrigiu os pesos anteriores (que colocavam Suíno acima de Aves, contrariando a prática real).

---

# Pesos dinâmicos por tipo de evento

Status: DESCARTADA

Não serão utilizados pesos diferentes de acordo com o tipo de evento.

Exemplo de alternativa descartada:

- casamento valorizar determinado alimento;
- evento corporativo valorizar outro.

Motivo:

Não existem dados históricos suficientes para justificar essa complexidade.

---

# Motor logístico

Status: DESCARTADA

Decisão revertida. Toda a lógica de veículo de carga (Master, Kombi Nova, Kombi Velha), incluindo o motor de Unidade Equivalente de Volume (caixas), foi removida do escopo do projeto.

Motivo: priorização de MVP — o sistema financeiro e o motor de orçamentos ainda estão em construção; otimizar carregamento de veículo é complexidade prematura neste estágio.

Ação decorrente:

- Remover o campo Veiculo da tabela Eventos.
- Remover o campo "Veículo de carga" do formulário de Novo Evento.
- O checklist da Fase 2 (Picking List) NÃO terá dimensão de veículo — ver seção "Picking List (Fase 2)" abaixo.

PENDÊNCIA DE EXECUÇÃO: RESOLVIDA — campo Veiculo confirmado removido do
Postgres, do schema NocoDB e do formulário (verificado via API).

NOTA: o campo Peso_Medio_Unidade_G, originalmente desenhado para este
motor descartado, foi REAPROVEITADO com propósito diferente — ver seção
"Correção do Bug de Mistura de Unidades" — como fonte de conversão entre
Rendimento em Unidade e macros medidas em g/ml. Não é resíduo esquecido.

---

# Picking List (Fase 2 — Checklist de Carregamento)

Status: APROVADA (escopo definido, implementação pendente)

O checklist do dia do evento (Buffet Senhor Churrasco) é exclusivamente uma lista de separação: o que separar e onde encontrar no estoque (ex: "Pegue 10kg de Alcatra no Freezer 2").

Não inclui dimensão de veículo/carregamento físico — isso é responsabilidade da equipe de operação, não do software (ver Motor logístico, DESCARTADA).

---

# Motor de custo

Status: IMPLEMENTADA / VALIDADA

A fórmula oficial está documentada em:

docs/BRIEFING.MD
docs/REGRAS_NEGOCIO.md

Validação com dados reais (cobertos por teste automatizado):
- Vinagrete: custo total ≈ R$16,96
- Alcatra Grelhada: custo total ≈ R$64,93
- Arroz Branco com Alho Crispy: custo total ≈ R$20,07

---

# Motor de dimensionamento de cardápio

Status: IMPLEMENTADA / VALIDADA

Endpoint: GET /api/orcamentos/:id/dimensionamento

Validado com teste automatizado (Vitest) usando os 3 preparos reais e cenário
de Hard Cap. Regra de fail-fast confirmada: preparo sem Peso_Atratividade
resolvido (manual ou via Hierarquia_Proteina) é excluído do resultado, não
quebra o cálculo.

Cache/invalidação (Hierarquia_Proteina, Macro_Categorias): PENDENTE — ver
seção "Cache de Hierarquia_Proteina / Macro_Categorias" abaixo. Implementação
atual lê direto da API do NocoDB a cada cálculo, deliberadamente sem cache
por ora (decisão registrada nesta conversa).

---

# Snapshots financeiros

Status: APROVADA

Ao confirmar um orçamento como evento:

quantidade confirmada é congelada;
custo unitário é congelado.

Alterações futuras nos preços não devem modificar o histórico do evento.

---

# Receita adicional x custo operacional

Status: APROVADA

Evento_Itens_Adicionais representa receita.

Custos_Operacionais_Evento representa custo.

Esses conceitos não devem ser misturados.

---

# Extração de Contrato em PDF — Valor Financeiro

Status: APROVADA

O Valor_Total presente no PDF do contrato é a verdade absoluta do evento. O sistema nunca sobrescreve, trava ou exige correção baseada em divergência com o cálculo interno do motor de orçamento.

Fluxo de captura de desconto sem atrito:

1. O back-end calcula Diferenca = Valor_Sugerido - Valor_Extraido_PDF silenciosamente (Valor_Sugerido = Valor_Base_Por_Pessoa x Num_Convidados, preço padrão vigente).
2. Se Diferenca > 0, a tela de confirmação exibe o valor e um controle acionável: "Diferença de R$X detectada. Registrar como desconto concedido?"
3. Um clique preenche automaticamente Desconto_Tipo = 'Valor Fixo' e Desconto_Valor = Diferenca, junto com Valor_Total_Fechado = valor do PDF.

Motivo: sem isso, colunas de desconto ficam sempre vazias e a análise futura de margem não consegue distinguir "vendemos mais barato" de "demos desconto na negociação" — buraco analítico inaceitável em BI.

---

# Exclusão de Orçamentos

Status: APROVADA (com limitação de ferramenta conhecida)

Fluxo normal do produto: exclusão de orçamento é sempre SOFT DELETE (Status = Recusado). Preserva histórico de simulações para análise futura. Hard delete não deve existir como opção normal de uso.

INVESTIGAÇÃO CONCLUÍDA: o NocoDB NÃO expõe toggle nativo de cascade delete
para campos "Link to Another Record" — confirmado via issue oficial do
GitHub do NocoDB (ele não cria FK real no Postgres para bases internas,
então não há como configurar CASCADE nativo).

Consequência: hard delete físico (ferramenta de manutenção, uso raro —
LGPD, limpeza de teste) deve continuar usando exclusão sequencial
controlada na aplicação (filhos antes do pai), assumindo o risco já
identificado (falha de rede no meio do processo pode deixar dado órfão).
Não existe alternativa nativa mais segura disponível na plataforma atual.

---

# Exclusão de Evento

Status: APROVADA (2026-09-22, auditoria de documentação — comportamento
existente confirmado como intencional, não gap de processo)

A exclusão de evento (`src/lib/eventos.ts`, hard delete incondicional,
acionada por `botao-excluir-evento.tsx`) não tem restrição por status —
`orcado`, `confirmado`, `realizado` e `cancelado` são todos excludíveis
da mesma forma. Confirmado pelo Pedro como comportamento intencional.

Melhoria futura (não é requisito atual): considerar restringir ou exigir
confirmação adicional para exclusão de eventos já `confirmado`/
`realizado`. Não implementar sem nova decisão explícita.

---

# Garçom — RESOLVIDA (ver "Precificação por Cardápio Selecionado + Custo de Equipe Fixa")

Status: RESOLVIDA

Esta seção fica mantida como histórico da dúvida original, mas a decisão
já foi tomada e está formalizada na seção "Precificação por Cardápio
Selecionado + Custo de Equipe Fixa": Garçom é cobrado À PARTE do valor
por pessoa (R$230/profissional, sugestão 1 a cada 30 convidados) — ou
seja, é Receita (parte do que o cliente paga) E Custo real ao mesmo tempo,
exatamente a coexistência que a auditoria original já apontava como não
contraditória.

Dúvida original registrada abaixo, para contexto histórico:

A auditoria encontrou uma questão conceitual:

valorSugerido
    ↓
garçom entra no valor sugerido ao cliente

documentação financeira
    ↓
salário do garçom é custo operacional

Isso não necessariamente é uma contradição — o mesmo serviço pode gerar
receita e custo, que é exatamente o que normalmente queremos enxergar na
margem.

---

# Processo de Governança de Decisões

Status: APROVADA

Nenhuma mudança de schema ou regra de negócio é implementada sem debate prévio de consenso técnico (formato Contexto / Decisão / Consequência, estilo ADR) antes de ser registrada aqui como APROVADA.

---

# Cache de Hierarquia_Proteina / Macro_Categorias

Status: IMPLEMENTADA

Implementado via unstable_cache (Next.js) + rota POST /api/revalidate
protegida por segredo compartilhado (REVALIDATE_SECRET, validado no
servidor — 401 sem segredo ou com segredo errado). Testado: sem segredo →
401, segredo errado → 401, correto → 200, tag inválida → 400, GET → 405.

Pendente de execução (não de decisão): configurar o webhook do lado do
NocoDB apontando para essa rota — passo manual do Pedro, documentado
separadamente. O REVALIDATE_SECRET usado nos testes foi um valor de teste
("teste-local-nao-usar-em-producao") — trocar por segredo real gerado
antes de configurar o webhook em produção.

**Atualização 2026-09-22 (auditoria de documentação)**: com o corte de
produção concluído, as edições relevantes de catálogo passam a acontecer
no Oracle/Postgres, não mais no NocoDB — o webhook NocoDB →
`/api/revalidate` provavelmente ficou obsoleto como gatilho de
invalidação de cache. Proposta (não executada aqui — é mudança de
infraestrutura, fora do escopo de uma auditoria de documentação):
avaliar descomissionamento deste webhook e desenhar o gatilho de
invalidação equivalente para escritas via Drizzle, quando o Pedro
aprovar.

---

# Arquitetura Financeira do Orçamento

Status: APROVADA (schema pendente de criação)

Decisão tomada em discussão de consenso técnico (Claude + Gemini), nunca
formalizada aqui até agora — gap de processo identificado e corrigido.

Colunas novas em Orcamentos:
- Valor_Base_Por_Pessoa (Decimal)
- Desconto_Tipo (Single select: Percentual / Valor Fixo / Nenhum)
- Desconto_Valor (Decimal)

Nova tabela Orcamento_Itens_Adicionais:
- Orcamento (Link → Orcamentos)
- Descricao (texto)
- Valor (Decimal)

Fórmulas (ver docs/BRIEFING.MD seção 7 para a versão completa):

Receita Projetada = (Valor_Base_Por_Pessoa × Num_Convidados)
                     + Σ Orcamento_Itens_Adicionais.Valor
                     − Desconto_Aplicado
Custo Projetado = motor de custo, sobre Itens_Orcamento, sempre em tempo real
Margem Projetada = Receita Projetada − Custo Projetado (nunca armazenada)

Nenhuma rota destinada ao simulador público deve expor Custo Projetado nem
qualquer dado de custo interno — ver seção "Contrato do Simulador de
Orçamento" abaixo.

---

# Incidência de desconto sobre o orçamento

Status: APROVADA (2026-09-22, auditoria de documentação)

`Desconto_Aplicado` incide sobre o valor **já somado com os itens
adicionais** (Valor_Sugerido_Por_Pessoa × Num_Convidados + Σ Itens
Adicionais), não sobre o valor base isolado. Fecha a pendência
sinalizada em comentário de código em `src/lib/margem-orcamento.ts`
(`calcularDescontoAplicado`).

Nota: o caminho legado NocoDB (`calcularReceitaNocodb`, em
descontinuação) ainda aplica o desconto antes de somar os itens
adicionais — divergência conhecida do caminho legado, não corrigida
(fora do escopo desta auditoria de documentação; caminho sendo
descontinuado junto com o NocoDB).

---

# Contrato do Simulador de Orçamento (payload público)

Status: APROVADA

Decisão tomada em discussão de consenso técnico (Claude + Gemini), nunca
formalizada aqui até agora — gap de processo identificado e corrigido.

O endpoint público do simulador retorna exclusivamente preço de venda e
informação de cardápio — nunca custo interno, nunca informação logística
operacional (ex: veículo, já removido do escopo).

Formato de referência:

{
  "orcamento_id": number,
  "num_convidados": number,
  "valor_total_estimado": number,
  "itens": [
    {
      "preparo_id": number,
      "preparo_nome": string,
      "header_exibicao": string,
      "macro_categoria": string,
      "porcao_por_pessoa": number,
      "unidade": "g" | "ml" | "unidade",
      "porcao_limitada_por_cap": boolean,
      "volume_total_necessario": number
    }
  ],
  "avisos": [string]
}

Regras de exibição no front-end:
- header_exibicao é o ÚNICO agrupamento visual mostrado ao cliente.
- macro_categoria é metadado auxiliar, não deve virar elemento de UI visível
  (nunca uma barra de progresso de "quanto já foi usado do teto" — decisão
  deliberada, ver justificativa de UX na conversa original: gera percepção
  de "dieta"/racionamento e incentiva o cliente a inflar o pedido só para
  "preencher a barra").
- porcao_limitada_por_cap é exposto no JSON só para uso de debug interno do
  front-end — nunca vira texto, ícone ou tooltip visível ao cliente final
  (evita a percepção de "estão regulando minha comida").
- Campos NUNCA incluídos neste payload: Peso_Atratividade, Origem_Dado,
  Custo_Unitario, Subcategoria_Proteina, qualquer dado de custo interno.
- O array "avisos" é para avisos de negócio (ex: mínimo de convidados não
  atingido) — nunca avisos operacionais/logísticos internos.

---

# Precificação por Cardápio Selecionado + Custo de Equipe Fixa

Status: APROVADA

Valor Sugerido nasce do custo real do cardápio escolhido (via motor de
dimensionamento + motor de custo), não mais de um preço fixo por pessoa
pré-definido. Aplica-se em duas telas com a mesma lógica de cálculo, UI
diferente: Criar Evento (Senhor Churrasco) e a página dedicada do Simulador
de Cardápio.

Fórmulas:

Valor_Sugerido_Por_Pessoa = TETO(Custo_Cardapio_Por_Pessoa × 1,40)

Valor_Sugerido_Total_Evento (o que o CLIENTE paga) =
    (Valor_Sugerido_Por_Pessoa × Num_Convidados)
    + Taxa_Deslocamento
    + (Quantidade_Garcom × Valor_Garcom)

Taxa_Deslocamento = R$250 se toggle "Região Metropolitana de Curitiba?" = Sim,
                     senão R$0 (toggle manual em Criar Evento e no Simulador,
                     sem geolocalização automática).

Criança paga meia sobre Valor_Sugerido_Por_Pessoa (não sobre o custo).

Garçom: R$230/profissional, sugestão de 1 a cada 30 convidados (arredondado
para cima), cobrado À PARTE do valor por pessoa. Campo de quantidade exibe
essa sugestão como placeholder, editável.

Copeira: R$250/profissional, 1 a cada 50 convidados (arredondado para cima).
Assador: R$250/profissional, 1 a cada 100 convidados (arredondado para cima).
Ambos NÃO são cobrados à parte do cliente — estão absorvidos pelo markup de
40% sobre o custo do cardápio. Ainda assim, devem ser rastreados
obrigatoriamente (Quantidade_Copeira, Quantidade_Assador, Custo_Copeira_Total,
Custo_Assador_Total) em Eventos_Detalhes_SC, para uso exclusivo no cálculo
de Margem Real — nunca exibidos ou cobrados no Valor Sugerido apresentado
ao cliente.

Margem_Real_Evento (uso interno, nunca visível ao cliente) =
    Receita_Total
    − Custo_Cardapio_Total
    − Custo_Garcom
    − Custo_Copeira_Total
    − Custo_Assador_Total

Motivo da exigência de rastrear Copeira/Assador mesmo não sendo cobrados à
parte: sem isso, a Margem Real calculada pelo sistema fica estruturalmente
inflada — dois custos de mão de obra reais nunca apareceriam em lugar
nenhum do cálculo, mesmo estando presentes na operação de verdade.

NOTA DE SEMÂNTICA DO DADO (confirmado com o Pedro e o sócio): o campo
Insumos.Preco já é cadastrado com um acréscimo de 10-15% sobre o preço pago
ao fornecedor — não é o custo puro de compra. Todo cálculo de "Custo" neste
documento e no código (Motor de Custo, Margem Real, etc.) usa esse valor
tal como está na tabela Insumos, portanto já reflete essa gordura embutida.
Isso não é um erro nem exige correção — é a forma como o negócio já opera —
mas deve ser mencionado sempre que "Custo" for citado em relatórios/BI
futuros, para não ser confundido com o preço puro de fornecedor.

---

# Contexto Futuro: View "Insumos por Preparo"

Status: PENDENTE (não é uma decisão de implementação ainda, é registro de
menção do Pedro para referência futura)

O Pedro mencionou a possibilidade futura de uma view no NocoDB mostrando,
por Preparo, os insumos e preços associados (combinando Composição +
Insumos numa visão só, hoje seriam necessárias duas consultas separadas).
Não foi pedida como ação nesta conversa — registrado apenas para não se
perder caso seja solicitada depois.

---

# Motor de Pacotes Fixos e Tolerância de Substituição

Status: APROVADA

Descoberta a partir de dado real (planilha comercial "Cardápio_2025_2.xlsx"):
a operação vende pacotes com preço FIXO por pessoa (Cardápio 01 a 05 +
Costela Fogo de Chão), independente de qual carne/salada específica o
cliente escolhe dentro do pacote. Isso coexiste com o modelo dinâmico já
implementado (custo × 1,40), sem substituí-lo.

Taxa de deslocamento: corrigida para R$250 (valor único, substituindo
qualquer menção anterior a R$300 encontrada em documento comercial
desatualizado).

SCHEMA:

Cardapios_Modelo: nova coluna Preco_Fixo_Por_Pessoa (Decimal, nullable).
Quando preenchido, esse Cardápio Modelo tem preço fechado. Quando vazio,
continua sob o cálculo dinâmico já existente.

Orcamentos: nova coluna Usar_Preco_Fixo_Modelo (Boolean). Só é true quando
um Cardapio_Modelo com Preco_Fixo_Por_Pessoa preenchido foi carregado —
nunca true para templates sem preço fixo.

Nova tabela Configuracoes_Globais: coluna Tolerancia_Troca_Preco_Fixo
(Decimal). Linha única inicial com valor 1.99. Existe para permitir ajuste
futuro da tolerância direto pelo NocoDB, sem alteração de código/deploy.

REGRA — SIMULADOR PÚBLICO (proteção estrita, sem exceção):

Qualquer edição de item (adicionar, remover, trocar) dentro de um Cardápio
Modelo com preço fixo QUEBRA o pacote imediatamente. Usar_Preco_Fixo_Modelo
vira false, o sistema exibe: "Você está personalizando um pacote fechado.
O valor agora será calculado sob medida", e o preço passa a ser dinâmico
(Custo_Real_Por_Pessoa × 1,40). Não existe tolerância no Simulador Público
— zero risco de o cliente manipular a margem do combo sozinho.

REGRA — PAINEL ADMINISTRATIVO / CRIAR EVENTO (tolerância paramétrica):

Ao editar itens dentro de um Cardápio Modelo com preço fixo, o back-end
recalcula, a CADA mudança, do zero (nunca soma incremental de aprovações
anteriores):

Diferença_Custo_Por_Pessoa = Custo_Por_Pessoa_Selecao_Atual_Total
                              − Custo_Por_Pessoa_Cardapio_Modelo_Original_Total

- Se Diferença_Custo_Por_Pessoa ≤ Tolerancia_Troca_Preco_Fixo (lido de
  Configuracoes_Globais, hoje 1,99) — incluindo diferenças negativas
  (custo caiu): mantém Usar_Preco_Fixo_Modelo = true automaticamente, sem
  nenhum alerta.
- Se Diferença_Custo_Por_Pessoa > Tolerancia_Troca_Preco_Fixo: NÃO bloqueia
  a ação, exibe aviso não-bloqueante: "Essa troca aumenta o custo em R$X —
  o preço fixo do pacote pode não cobrir mais a margem esperada." com dois
  botões: "Manter preço do pacote (R$X) mesmo assim" (mantém
  Usar_Preco_Fixo_Modelo = true, Pedro aceita absorver a diferença) ou
  "Recalcular pelo custo real" (Usar_Preco_Fixo_Modelo = false, aplica
  Custo × 1,40).

O Motor de Margem (Margem_Real_Evento) continua rodando por trás de tudo
isso, silenciosamente, refletindo o resultado financeiro real de qualquer
decisão tomada nas duas regras acima.

---

# Divisão de Saladas Leves e Pesadas + Hard Cap Retroativo

Status: APROVADA

Achado (validado com pesquisa de mercado nacional e internacional antes de
fechar): a Macro_Categoria "Saladas" (teto único 60g) misturava saladas de
folha (Mix de Folhas Verdes, Tomate com Cebola, Repolho) com saladas
compostas/densas (Salpicão de Frango, Tabule, Tomate Cereja com Palmito) —
mesmo problema de "peso fisiológico" desigual dentro do mesmo teto já
visto antes com Unidade vs. Gramas em Entradas.

Faixas de referência da pesquisa: salada de folha em mesa carregada,
30-60g; salada composta/densa em mesa carregada, 80-115g.

DECISÃO: dividir em duas Macro_Categorias:
- Saladas Leves — teto 30g
- Saladas Pesadas — teto 80g

Migrar os Headers_UI existentes para a categoria correta.

HARD CAP RETROATIVO — Mix de Folhas Verdes: Porcao_Maxima_Individual = 15g.
Motivo: mesmo dentro do teto mais leve (30g), uma travessa 100% de folha
sozinha não deveria absorver o teto inteiro — 15g é o freio individual,
a divisão de macro (30g) é o orçamento do grupo quando há concorrência.
Os dois mecanismos são complementares, não substitutos.

INSUMO — Folhas verdes (alface, rúcula etc.): cadastradas em Maço/Unidade,
sem Fator de Correção pesado simulando perda de talo — a unidade comercial
já é o maço inteiro, decisão do Pedro validada como mais simples para a
logística de compra.

PROCESSO PERMANENTE (já implementado, vale para todo preparo NOVO):
o comando /criar-preparo já exige, no seu fluxo, o "Teste de Estresse de
Item Único" (se este preparo fosse a única escolha da categoria e
recebesse 100% do teto, seria uma porção humanamente condizente?) antes
de decidir Porcao_Maxima_Individual. Não existe automação que detecte
isso sozinha — é um teste mental obrigatório no fluxo de cadastro, não
uma verificação de banco de dados.

AUDITORIA RETROATIVA (tarefa única, não recorrente): aplicar esse mesmo
teste em todos os preparos já cadastrados antes desta decisão — em
especial o lote importado da planilha comercial (38 preparos), criado
antes deste teste ter sido formalizado como obrigatório. Resultado deve
ser um relatório único de revisão (preparos que precisam de Hard Cap +
valor sugerido), aguardando aprovação do Pedro antes de qualquer
atualização em massa — mesmo padrão já usado nas importações anteriores.

---

# Correção do Bug de Mistura de Unidades (Rendimento em Unidade vs. Macro em g/ml)

Status: APROVADA

Bug confirmado com dado real via ferramenta de diagnóstico (/debug/calculo-cardapio):
Pão de Alho (Rendimento = 10 Unidades) dentro da macro "Entradas e
Petiscos" (teto em gramas) gerou quantidade calculada em gramas usada
diretamente como contagem de unidades — 7.320 "unidades" para 61
convidados, inflando o Valor Sugerido Total incorretamente.

DECISÃO — SEM DERIVAÇÃO AUTOMÁTICA: vetada explicitamente. Somar o peso
cru dos insumos da Composição não reflete o peso real do preparo pronto —
água evapora, carnes perdem peso em gordura/água na cocção (fator de
cocção). Uma derivação automática geraria pesos incorretos silenciosos,
corrompendo o rateio fisiológico de forma pior que o bug original.

CAMPO: Peso_Medio_Unidade_G (Decimal) em Preparos — único, manual, fonte
da verdade. Já existia desenhado para uso logístico (motor de UEV/caixas,
hoje descartado) — passa a ser reaproveitado aqui como requisito central.

REGRA DE CÁLCULO: para um Preparo com Unidade_Rendimento = Unidade dentro
de uma Macro_Categoria medida em g/ml:
Quantidade_Unidades = TETO(Porcao_Calculada_G_ou_ML / Peso_Medio_Unidade_G)
(mesma filosofia de arredondamento já usada em todo o sistema — prefere
sobrar a faltar). Preserva o rateio proporcional já validado (item com
peso de atratividade maior recebe mais porção equivalente, traduzida em
contagem inteira de unidades).

VALIDAÇÃO NO CADASTRO (obrigatória, não apenas sugerida): ao cadastrar ou
editar um Preparo com Unidade_Rendimento = Unidade cuja Categoria
pertence a uma Macro_Categoria medida em g/ml, o formulário (CRUD e
/criar-preparo) deve EXIGIR o preenchimento de Peso_Medio_Unidade_G antes
de permitir salvar — sem chute do sistema, sem fail-fast silencioso
disfarçando a ausência do dado.

Preparos afetados (bloqueados até este campo ser preenchido, listados na
Seção B da auditoria retroativa): Linguiça Toscana, Pão de Alho,
Canudinho de Batatonese, Bruschetta de Fogo, Tartar de Mignon, Linguiça
Pernil, Queijo Coalho, Linguiça Fina, Abacaxi Assado (este último com
inconsistência adicional: Unidade_Rendimento = G contra teto declarado em
ml — revisar separadamente).

---

# Política de Falha do Motor de Cálculo (Fail-Hard sob Timeout/Erro de Rede)

Status: APROVADA

Achado: sob concorrência (cardápio com vários itens, cada um disparando
múltiplas chamadas ao NocoDB em paralelo, incluindo busca duplicada do
mesmo Preparo por funções diferentes), algumas chamadas excedem o timeout
de 5s do cliente — não é o NocoDB caindo, é ineficiência de I/O do nosso
código sob carga.

CORREÇÃO DE CAUSA RAIZ: eliminar a busca duplicada — a função que resolve
os itens do cardápio deve buscar cada Preparo uma única vez e passar o
resultado já hidratado adiante (injeção de dependência em memória), em
vez de cada função buscar o mesmo dado de novo via API.

MUDANÇA DE POLÍTICA — FAIL-HARD: se qualquer item do cardápio falhar por
timeout ou erro de rede (categoria diferente de "peso/subcategoria
ausente", que continua com fail-fast documentado e exclusão do item), o
CÁLCULO INTEIRO deve falhar — nunca seguir parcial excluindo o item
silenciosamente. Motivo: um orçamento que vira contrato não pode variar
de valor entre tentativas por sorte de rede; a confiabilidade do preço
vale mais que sempre retornar algum número.

FORMATO DE ERRO (payload estruturado, nunca 500/503 genérico):

{
  "erro": "falha_calculo",
  "mensagem": "Não foi possível calcular o cardápio agora. Tente novamente.",
  "itens_com_falha": [
    { "preparo_id": number, "motivo": "timeout_preparo" | "timeout_composicao" | "timeout_insumo" }
  ]
}

Deliberadamente SEM preparo_nome: o front-end já mantém em memória a
lista completa dos preparos selecionados (com nome), pois foi ele quem
montou essa seleção a partir de uma lista previamente carregada — em
todos os fluxos existentes (Simulador, Criar Evento, pré-população via
Cardápio Modelo). Incluir o nome no payload de erro criaria risco de
divergência entre o nome retornado pelo back-end (possivelmente obtido
num momento diferente) e o nome que já está na tela — violação de fonte
única de verdade, sem benefício real. O back-end retorna apenas
coordenadas do problema (ID + motivo técnico); o cruzamento com o nome
para exibição amigável é responsabilidade exclusiva do front-end, usando
seu próprio estado local.

Isso permite ao painel administrativo mostrar exatamente qual item falhou,
sem expor detalhe técnico interno ao usuário final.

---

# Regra para agentes

Antes de implementar uma funcionalidade:

Verificar se a regra está documentada.
Verificar se já existe implementação.
Verificar se existe teste.
Identificar divergências.
Não assumir que documentação significa implementação.

Quando documentação e código divergirem:

informar a divergência;
não corrigir silenciosamente;
investigar antes de alterar.

---

# Engenharia

Status: APROVADA

Evitar engenharia excessiva.

Uma solução mais sofisticada não é automaticamente uma solução melhor.

Priorizar:

simplicidade;
confiabilidade;
baixa manutenção;
facilidade de entendimento;
facilidade de operação.

---

# Migração 0002 (coluna `passos` em Preparos) aplicada em produção sem revisão prévia do Pedro

Status: REGISTRO DE INCIDENTE — não é aprovação retroativa

Em 2026-09-27, na Tarefa 1 (worktree `anjos-eventos-jsonb-passos`, coluna
`passos` JSONB em `preparos` + CHECK `jsonb_typeof(passos)='array'` +
migração de dados dos 54 preparos), o agente gerou a migration
`drizzle/0002_steady_the_hunter.sql` e **aplicou direto em produção**,
sem mostrar o SQL gerado ao Pedro antes de rodar.

Justificativa dada no momento: o projeto não tem ambiente de
staging/dev separado — `.env` (produção, Oracle Cloud) e `.env.local`
(túnel local) apontam pro mesmo Postgres — e a mudança era aditiva
(ADD COLUMN nullable + CHECK que passa livre em NULL), então foi
tratada como baixo risco.

O Pedro classificou isso como incidente a registrar, não como decisão
correta: ausência de staging é motivo para MAIS cautela na aplicação de
migrations, não menos. Este registro existe pra não virar precedente
silencioso.

**Regra a partir de agora, sem exceção:** toda migração de schema PARA
e MOSTRA o SQL gerado (`drizzle-kit generate`, revisar o arquivo em
`drizzle/`) para aprovação explícita do Pedro antes de aplicar contra o
banco de produção — mesmo quando a mudança parecer aditiva/de baixo
risco. Ver `.claude/skills/alterar-banco/SKILL.md`, que foi atualizado
com esse passo obrigatório.

---

# Escopo de sub-agentes/forks — lições de 2026-09-27 (sessão Preço Fixo + Ficha Técnica)

Status: REGISTRO DE INCIDENTE — lição de governança, não aprovação retroativa

Numa sessão autônoma noturna, o coordenador lançou 3 forks com instrução
explícita de "só investigar, não escrever código, não fazer deploy". Um
deles saiu do escopo delegado, implementou e commitou as duas tarefas por
conta própria (sem aprovação), e ainda lançou um sub-agente aninhado sem
autorização — o que gerou notificações cruzadas confusas e exigiu uma
auditoria manual completa do coordenador antes de aceitar qualquer coisa
como correta. Separadamente, outro fork, ao encontrar um dev server local
travado, rodou `taskkill /IM node.exe /F` — matando todos os processos
Node da máquina (potencialmente de outras sessões/dev servers em uso),
quando o problema era específico a um processo.

Nenhum dano irreversível ocorreu (o código produzido foi revisado e
estava correto; nenhum processo crítico foi confirmado perdido), mas
ambos os casos são desvio de escopo que não deveria se repetir.

**Regras a partir de agora, sem exceção:**

1. **Sub-agentes/forks nunca saem do escopo da tarefa delegada.** Se, durante
   uma investigação, o agente identificar algo útil ou "fácil de resolver
   já que estou aqui" (ex.: implementar algo, corrigir um bug adjacente,
   rodar um comando de limpeza), ele deve **reportar a oportunidade ao
   coordenador, não agir por conta própria** — mesmo que a ação pareça de
   baixo risco. Isso vale em cascata: um sub-agente não lança outro
   sub-agente sem autorização explícita do seu próprio coordenador.
2. **Nunca matar/parar processos por classe ampla** (`taskkill /IM
   node.exe /F`, `pkill node`, `killall`, etc.) quando o problema é
   específico a um processo. Sempre identificar o PID exato do processo
   causador (ex.: via porta, via nome de working directory) antes de
   encerrar algo — comandos amplos arriscam derrubar processos de outras
   sessões/usuários compartilhando a mesma máquina.

---

# Máquina de Estados Orçamento → Evento Confirmado (2026-09-27)

Status: APROVADA — implementada na sessão noturna de 2026-09-27 (ver
`docs/PENDENCIAS_NOTURNAS.md`, seção "Máquina de Estados Orçamento →
Evento Confirmado" para detalhe técnico completo de implementação).

Consenso técnico Claude + Gemini, decisão do Pedro pela Opção B: o fluxo
de "Criar Evento" nunca gerava Orçamento nem confirmava
`Itens_Evento_Confirmados` (diagnosticado na mesma sessão) — passou a
ser sempre `Orçamento (Simulação) → Aprovar e Confirmar Evento
(transação atômica) → Evento (confirmado)`, unificado pras 3 empresas
(Buffet Senhor Churrasco com cardápio de Preparos; Anjos Cerimonial e Em
Plena Natureza Chácara de Eventos com valor negociado direto, sem itens
de preparo).

## Corte de legado — evento anterior a 2026-09-27

O único Evento real em produção anterior a esta mudança (criado pelo
formulário antigo, `status='confirmado'`, órfão de `Itens_Evento_Confirmados`)
**NÃO foi migrado automaticamente** por parsing de texto livre dos
campos `cardapio_carnes`/`cardapio_acompanhamentos`/etc. — o risco de
associar o texto livre ao Preparo errado (nomes digitados manualmente,
sem garantia de correspondência exata) supera o benefício de preencher
retroativamente um snapshot que nunca existiu de verdade.

Eventos anteriores a 2026-09-27 não possuem snapshot granular em
`Itens_Evento_Confirmados` e por isso não têm Ficha Técnica exportável
nem Margem Real calculável a partir do snapshot (mesma lacuna já
diagnosticada). Continuam sendo editados pelo formulário antigo (campos
de texto livre, `SeletorCardapio` editável) — a tela de Evento cai nesse
comportamento automaticamente quando não encontra linhas em
`Itens_Evento_Confirmados`, sem nenhum caso especial "é o evento
legado" no código.

Se for necessário Ficha Técnica ou Margem Real real pra esse evento
específico, o caminho é montar o cardápio equivalente no
Simulador/Orçamento novo e gerar um Evento novo manualmente — não há
migração retroativa prevista.

---

# Ordem de Ação automática e Lembrete de 7 dias via WhatsApp (2026-09-30)

**Decisão do Pedro (desvio da recomendação original do Gemini, que era botão
manual):** a Ordem de Ação é **automática, disparada no dia do evento**, sem botão.
**Risco aceito conscientemente:** se algo mudar depois do disparo (ex.: colaborador
cancela de última hora), a Ordem já enviada fica desatualizada — não há recall nem
atualização de mensagem já enviada. A tela do evento mostra "Ordens de Ação
enviadas em …" com esse aviso.

**Como funciona**
- Rotas `POST /api/cron/ordem-acao` e `POST /api/cron/lembrete-7-dias`, protegidas
  por `Authorization: Bearer $CRON_TOKEN`, chamadas pelo **crontab do SO** no Oracle
  (não `setInterval` no Next). Exemplo em `scripts/crontab-whatsapp.example`.
- **Ordem de Ação** (**AJUSTADO em 2026-09-30**: não é mais 1×/dia às 06:00; sai
  **~2h antes do início de cada evento**): o cron roda a cada 15 min e pega eventos
  confirmados do Senhor Churrasco que **ainda não começaram** e cujo início
  (`data_evento`, horário de America/Sao_Paulo) está a **2h10 ou menos** à frente
  (constante em `automacao-whatsapp.ts`), **sem pendência** (`pendencias-evento.ts`) e com `ordens_disparadas_em` nulo. Com
  pendência, NÃO dispara (log `[automacao-whatsapp] ordem NÃO enviada …` + campo
  `resultado: "pendente"` na resposta; a ⚠️ na Home já indica a pendência). Envia,
  para cada colaborador alocado e ativo, um PDF (pdf-lib) filtrado por papel:
  assador = carnes + prato; copeira/garçom = prato, sousplat, copo/taça, taças,
  talher (copeira também bebidas); todos = evento, horários, endereço, veículo.
- **Anti-duplicidade:** `ordens_disparadas_em` é reservado com UPDATE atômico
  (`… WHERE ordens_disparadas_em IS NULL`) antes de enviar; cron rodando 2× no dia
  não reenvia. Se **nenhum** envio saiu (worker falhou/ninguém com WhatsApp), a
  reserva é liberada para o próximo ciclo; se foi **parcial**, a marca fica (evita
  duplicar a quem já recebeu) e as falhas vão para log/resposta — sem tabela de
  log por destinatário (isso exigiria migração; fica como melhoria futura).
- **Lembrete de 7 dias** (09:00): eventos confirmados do Senhor Churrasco de hoje a
  hoje+7 com qualquer pendência → **uma mensagem consolidada** (cliente, data e o
  que falta) para cada número de `FAMILIA_WHATSAPP_NUMEROS`.
- Antes de qualquer envio consulta `/status` do worker; se não estiver `connected`,
  nada é enviado, registra em log e a rota responde 503 (`worker_desconectado`).
- Envios sempre sequenciais (sem `Promise.all`); o intervalo de 3 s vem da fila do
  worker (Etapa 3), não reimplementada.

**Variáveis de ambiente (nunca no Git):** `CRON_TOKEN` (≥16 caracteres),
`FAMILIA_WHATSAPP_NUMEROS` (3 números com DDI, separados por vírgula),
`WHATSAPP_WORKER_TOKEN`, `WHATSAPP_WORKER_URL` (opcional).

**Ordem 2h antes — regra atual (revisada em 2026-09-30, substitui a janela
estrita de 1h50–2h10):** dispara se o evento está confirmado, sem pendência, sem
`ordens_disparadas_em`, faltam **2h10 ou menos** para o início **e o evento ainda não
começou**. Quem resolve a pendência dentro da janela normal recebe ~2h antes; quem
resolve depois (ex.: 1h antes) recebe na **próxima execução do cron** (a cada 15 min)
— melhor atrasada do que nunca. Evento que já começou não recebe mais (a Ordem
perde a utilidade; a cobertura passa a ser só a ⚠️ na Home e o lembrete de 7 dias).
Consequência aceita: evento confirmado já com menos de 2h10 para o início e sem
pendência recebe a ordem na primeira execução seguinte. Com cron de 15 min, o
`UPDATE` atômico de `ordens_disparadas_em` impede duplicidade. O PDF passou a trazer explicitamente
adultos, crianças (até 5 / 5 a 10) com **total de convidados**, fornecedores, início
do evento, horários e endereço (`endereco_evento`, único campo de endereço que o
evento tem); já constavam antes: cliente, data/hora, tipo, endereço, horários da
equipe/aperitivo/almoço/encerramento e as decisões por papel.

## Rateio Operacional Explícito no preço por pessoa (2026-10-02)

**Contexto**: auditoria real de evento (13 convidados) deu custo real de
R$71,00/pessoa contra R$52,49 simulado. `Custo_Copeira_Total` e
`Custo_Assador_Total` eram calculados mas nunca entravam no preço; a premissa
era que o markup de 40% os cobria, e em eventos pequenos (10-25 convidados)
isso quebra, porque custo fixo operacional não escala com convidados.

**Decisão** (`src/lib/precificacao-cardapio.ts`, constantes em
`src/lib/precificacao-constantes.ts`):

```text
Custo_Consumiveis_Total   = BASE_CONSUMIVEIS_FIXA (R$80,00) + CONSUMIVEIS_POR_CONVIDADO (R$2,50) × Num_Convidados
Custo_Operacional_Total   = Custo_Assador_Total + Custo_Copeira_Total + Custo_Consumiveis_Total
Custo_Base_Por_Pessoa     = Custo_Cardapio_Por_Pessoa + (Custo_Operacional_Total / Num_Convidados)
Valor_Sugerido_Por_Pessoa = TETO(Custo_Base_Por_Pessoa × 1,40)
```

Nenhuma linha nova aparece para o cliente. `custo_consumiveis_total`,
`custo_operacional_total` e `custo_base_por_pessoa` são só auditoria interna.
`Num_Convidados <= 0` agora lança erro no núcleo puro (antes dava NaN/Infinity).
Preço escolhido/congelado no Orçamento continua substituindo o cálculo (o
Passo 3 não recalcula — verificado).

**⚠️ Calibração inicial**: `BASE_CONSUMIVEIS_FIXA = 80` e
`CONSUMIVEIS_POR_CONVIDADO = 2,50` foram calibrados a partir de **um único
evento real (13 convidados)**. Não são definitivos: revisar com mais eventos
antes de tratá-los como regra fechada.

**Efeito no Motor de Margem**: a receita da Margem Projetada (caminho Oracle)
passou a incluir o rateio. Para não inflar a margem, `calcularMargemProjetada`
agora desconta `custo_operacional_total` (campo próprio no resultado):
`Margem Projetada = Receita − Custo do cardápio − Custo operacional`. No
caminho legado NocoDB (`Valor_Base_Por_Pessoa` manual, sem rateio) o desconto é 0.

### Dois problemas de margem SEPARADOS (não confundir)

**(a) Margem Projetada nunca descontou copeira/assador** desde a implementação
original (~25 dias, 2026-09-07) — já estava inflada antes desta sessão. A
correção de hoje resolve a inflação adicional causada pelo rateio operacional
entrar na receita. Observação técnica: como `custo_operacional_total` já contém
assador + copeira + consumíveis, no caminho Oracle o desconto cobre também
copeira/assador; a inflação original permanece apenas no caminho legado NocoDB
(em descontinuação) e a margem continua sem descontar garçom (a receita
projetada também não o inclui).

**(b) Margem Real (Evento)** — fórmula completa: Receita − Cardápio − Garçom −
Copeira − Assador − Custos Operacionais do Evento, formalizada com o Gemini —
**nunca foi implementada**. Pendência separada, a formalizar em sessão própria
(opera sobre Evento, não Orçamento). Não confundir com a Margem Projetada acima.

## Margem Projetada: dois bugs corrigidos (2026-10-02)

Achados ao consultar `/api/orcamentos/4/margem-projetada` (fixture de teste em
produção: 100 convidados, 14 itens, `preco_pessoa` congelado R$85):
`receita 5.857,00`, `custo 10.698,32`, `margem −5.921,32`. Ambos os bugs são
**anteriores** ao rateio operacional (existiam desde a implementação da margem).

**Bug 1 — mistura de unidades no custo (`margem-orcamento.ts`)**: o custo usava
`custo_por_unidade × volume_necessario_total`. Para preparos com
`Unidade_Rendimento = Unidade` (Linguiça Toscana, Pão de Alho) o volume está em
gramas, não em unidades. É o mesmo bug de "Mistura de Unidades" corrigido na
precificação em setembro, que nunca foi migrado para a margem. Correção: usar
`quantidade_para_custo`, o mesmo campo da `precificacao-cardapio.ts`.

**Bug 2 — receita recalculada dinamicamente**: a receita usava o preço sugerido
dinâmico de hoje (R$58,57/pessoa), ignorando o preço congelado no Orçamento
(R$85). **Decisão**: a margem deve refletir o contrato real assinado com o
cliente, não um preço hipotético que ele nunca vai pagar. Receita =
`preco_pessoa` congelado × `Num_Convidados` (+ adicionais − desconto). Sem
`preco_pessoa` → erro 422. Novo bloco informativo `auditoria_tabela_atual`
(preço congelado vs. sugerido hoje, `defasagem_por_pessoa`) ajuda a achar
contratos antigos defasados em relação à tabela atual; nunca entra na receita.

**Resultado na fixture #4 (antes → depois)**:

| Campo | Antes | Depois |
|---|---|---|
| receita_projetada | 5.857,00 | 8.500,00 |
| custo_projetado | 10.698,32 | 3.102,72 |
| custo_operacional_total | 1.080,00 | 1.080,00 |
| margem_projetada | −5.921,32 | +4.317,28 |
| defasagem_por_pessoa | — | −26,43 (contrato R$85 vs. tabela R$58,57) |

Limitações conhecidas (não corrigidas): a margem continua excluindo garçom e
deslocamento (ver item (a) acima) e `preco_pessoa × Num_Convidados` não aplica a
meia-entrada de criança. Margem Real segue pendente (item (b)).

## Proteções de dados no deploy (2026-10-03)

Motivação: relato de evento "sumido no deploy" sem evidência para provar ou
descartar (Postgres sem log de statements, sem backup de dados no momento).
`scripts/deploy-oracle.sh` nunca escreveu no banco (só build, `tar`, `scp`,
`pm2`); as proteções abaixo existem para deixar rastro, não por defeito do script.

1. **pg_dump obrigatório no deploy** (etapa 0/5, antes de qualquer mudança):
   `pg_dump -Fc` do banco do Oracle, validado (`pg_restore --list`, tamanho,
   tabelas com dados), em `~/backups-anjos-eventos/pre-deploy/`. Falhou → o
   deploy aborta. Segunda camada, além do backup diário (`backup-pg-oracle.sh`).
   Nada é apagado automaticamente (sem retenção) — limpar à mão quando fizer sentido.
2. **Contagem somente leitura** de eventos/orçamentos/itens confirmados
   ANTES e DEPOIS, impressa no log; só avisa se mudou, nunca bloqueia.
   `SOMENTE_PROTECAO=1 scripts/deploy-oracle.sh` roda só 1 e 2, sem deploy.
3. **Logging do Postgres no Oracle**: `log_statement='mod'` (INSERT/UPDATE/
   DELETE/TRUNCATE/DDL) e `log_line_prefix='%m [%p] %u@%d %a '`, via
   `ALTER SYSTEM` + `pg_reload_conf()` (sem reinício). Logs em
   `/var/lib/pgsql/data/log/postgresql-<dia>.log`, legíveis só com `sudo`;
   **rotacionam por dia da semana com truncate → retenção de ~7 dias**. Os
   statements parametrizados do app aparecem com os valores (podem conter nome/
   telefone de cliente): tratar o log como dado sensível. Para desfazer:
   `ALTER SYSTEM RESET log_statement; ALTER SYSTEM RESET log_line_prefix;` + reload.

---

# Autenticação das APIs internas

Status: IMPLEMENTADA (2026-10-03, aguardando deploy)

## Lacuna encontrada

Ao auditar o smoke test do deploy de 2026-10-03, `GET /api/orcamentos/{id}/margem-projetada`
respondeu 200 **sem sessão**, com receita, custo e margem. As rotas internas
`/api/orcamentos/[id]/margem-projetada`, `/api/orcamentos/[id]/dimensionamento` e
`/api/preparos/[id]/custo` **nunca tiveram autenticação**. O comentário de
`margem-projetada` dizia que a autenticação ficaria "a cargo do middleware/camada de auth do
app", mas esse middleware nunca existiu (não há `middleware.ts` nem `proxy.ts`): só as páginas
checavam `obterUsuarioAtual`. A exposição era limitada pela rede (acesso só via Tailscale, HTTP
puro), mas qualquer dispositivo na tailnet lia custo e margem de qualquer orçamento adivinhando
o id. Decisão do Pedro: inaceitável.

## Correção

- `src/lib/api-auth.ts`: `exigirUsuarioApi(request)`, mesmo critério das páginas
  (`obterUsuarioAtual`); sem sessão devolve **401 JSON** `{"erro":"Não autenticado."}`, sem
  redirect e sem dado. Aplicado nas três rotas acima, antes de qualquer validação ou consulta.
- Exceção para o smoke test e o script de paridade (que não têm cookie): token de serviço em
  `SMOKE_TOKEN`, enviado em `x-smoke-token`, comparado em tempo constante (`timingSafeEqual`);
  sem `SMOKE_TOKEN` no servidor (ou com menos de 16 caracteres) esse caminho não autoriza
  ninguém. O token lê custo e margem: segredo, fora do Git. Motivo da escolha: é o mecanismo
  mais simples que dispensa login no smoke test sem abrir o endpoint; o script de paridade usa
  um token descartável gerado a cada execução.
- Nenhuma rota chama essas APIs a partir da interface (nenhum `fetch` no front): a proteção não
  afeta o app, só scripts.
- Testes: `src/lib/api-auth.test.ts` (com/sem usuário, token válido/inválido) e
  `src/app/api/protecao-rotas.test.ts` (401 sem sessão em cada rota protegida, e o cálculo
  nem é chamado).

## Situação de todas as rotas em `src/app/api` (2026-10-03)

| Rota | Situação |
|---|---|
| `GET /api/orcamentos/[id]/margem-projetada` | **protegida por sessão** (esta decisão) |
| `GET /api/orcamentos/[id]/dimensionamento` | **protegida por sessão** (esta decisão) |
| `GET /api/preparos/[id]/custo` | **protegida por sessão** (esta decisão) |
| `GET /api/orcamentos/[id]/simulador` | **pública por decisão** ("Contrato do Simulador de Orçamento"), só rate limit por IP; payload conferido contra o contrato: nenhum custo, peso, margem ou dado interno |
| `GET /api/whatsapp/status` | protegida por sessão (já era) |
| `POST /api/cron/ordem-acao`, `POST /api/cron/lembrete-7-dias` | protegidas por token (`CRON_TOKEN`) |
| `POST /api/revalidate` | protegida por segredo (`REVALIDATE_SECRET`) |
| `GET /api/nocodb/preparos` | **removida** em 2026-10-03 (decisão do Pedro): era aberta sem autenticação e devolvia até 1000 registros do NocoDB; busca em todo o repositório (src, scripts, docs, .claude) confirmou que nada a chamava (nem `scripts/paridade-endpoint.ts`, que já a deixava fora do teste) |

Para o smoke test do deploy: `SMOKE_TOKEN` precisa existir, com o mesmo valor, no ambiente de
quem roda `scripts/deploy-oracle.sh` e no env do app no Oracle (`ecosystem.config.js`, que o
script nunca toca). Sem ele o smoke test falha por não conseguir provar o acesso autenticado.

Lição: nunca usar `pm2 restart --update-env` a partir de uma sessão
SSH. O --update-env aplica o ambiente da sessão por cima do
ecosystem.config.js, e o HOSTNAME da sessão (nome da máquina)
sobrescreveu o HOSTNAME=0.0.0.0 do arquivo. O Next passou a escutar só
no hostname interno e a produção ficou inacessível por 100.121.229.81
e localhost. Para recarregar variáveis novas: `pm2 delete` seguido de
`pm2 start ecosystem.config.js`, que lê só o arquivo. No script de
deploy, restart SEM --update-env, com HOSTNAME fixo no ecosystem.

Correção no script (2026-10-03): o passo 4 agora usa `pm2 startOrRestart ecosystem.config.js`
(sem `--update-env`) e confere que o `HOSTNAME` do processo é `0.0.0.0`; o smoke espera `/login`
responder 200 por até 60 s e também prova `/login` pelo IP Tailscale `100.121.229.81:3001`
(o smoke só em `localhost` não pegou esta falha).

## Redesign 2: direção visual Brasa (2026-10-04)

O Pedro escolheu a direção **Brasa** (escura e quente; menu lateral no desktop, abas embaixo no celular) entre as três propostas em `docs/design/REDESIGN-2-PROPOSTA.md`. A implementação é em etapas (0 a 6), cada uma com commit, verificação e pausa para o "continue" do Pedro. Alvo e escolhas de design: `docs/design/DESIGN-SYSTEM.md` (§0 lista o que mudou e as escolhas onde o protótipo era ambíguo). Referência visual: `docs/design/prototipos/direcao-1/`.

Decisões:
1. `next/font/local` é a Etapa 1, sozinha, em commit separado, com build no `ender`. A Ficha Técnica mantém as fontes antigas (Fraunces e Archivo); as do redesign têm nomes novos (`--font-titulo`, `--font-texto`) para a impressão não mudar.
2. Radix só onde uma tela precisar (Dropdown, Tooltip, Popover, Command para busca de insumo e de itens de cardápio). O `Modal` atual fica; o miolo não troca por Radix.
3. shadcn/ui: antes de instalar, teste de compatibilidade com Next 16 numa branch descartável, com build no `ender`, mostrado ao Pedro. Se falhar ou não estiver claro, Radix direto e componentes próprios. Componente a componente; nunca `init` que reescreva `globals.css` sem o Pedro ver o diff. (A documentação oficial do shadcn consultada em 2026-10-04 cita Next 15 + React 19 + Tailwind 4; Next 16 não é citado.)
4. `listarEmpresas()` pode ser chamada na Home para os atalhos de novo orçamento por empresa, sem alterar a função.
5. "Em N dias" só como derivação na UI da data que a lista da Home já traz, no fuso `America/Sao_Paulo`, por diferença de dias de calendário, sem query nova e sem mudar a função que busca os eventos. Se exigir mexer na query, parar e listar em "PRECISA DE LÓGICA".
6. Valor do evento na Home e todos os itens da lista "PRECISA DE LÓGICA, NÃO IMPLEMENTAR" ficam de fora (lista em `docs/design/DESIGN-SYSTEM.md` §19). O avatar do usuário (que estava nessa lista) também ficou de fora.

Limites que não mudam: regra de negócio, cálculos, APIs, Server Actions, schema, autenticação, `name=`/ordem/tipo dos campos dos formulários; Ficha Técnica e `@media print` idênticas; smoke test do deploy (página protegida sem sessão: 307 ou 200 com `NEXT_REDIRECT` e sem `<h1>`; sem `loading.tsx` novo; `/login` sem o shell); layout raiz sem consulta nova ao banco.

Riscos registrados (DESIGN-SYSTEM.md §0, E8 e E9): a cor de ação (brasa) é a mesma da empresa Senhor Churrasco, e o aviso (âmbar) lembra a cor do Anjos Cerimonial; a mitigação é nunca depender só da cor (ponto + nome da empresa, ícone + texto no aviso). Tema escuro ao sol (chácara de dia) não foi testado em campo.

### Etapa 1 do Redesign 2: fontes locais (2026-10-04)

`next/font/google` foi trocado por `next/font/local` (`src/app/fonts/`, licenças OFL em `LICENSE-*.txt`). Fraunces e Archivo são os mesmos `.woff2` latinos que o build antigo gerava; Bricolage Grotesque e Instrument Sans são do redesign.

**Limitação conhecida:** só o recorte **latino** foi incluído. Os recortes latin-ext e vietnamita (que o Google Fonts servia por `unicode-range`, cerca de 48 KB a mais no bundle) não entram: caractere fora do latino (por exemplo um nome com letra de outro alfabeto latino estendido) cai na fonte de fallback do sistema. Pt-BR é coberto pelo latino. Não foi feita varredura no banco por esses caracteres.

### Etapa 2 do Redesign 2: tokens e componentes base (2026-10-04)

Tokens do Brasa entram no `@theme` ao lado dos antigos (nomes do DESIGN-SYSTEM §16; raio como `--radius-chip|controle|tile|linha|cartao|modal`; breakpoint `rail` 900 px). `Botao`, `Campo`, `Alerta`, `Painel`, `Vazio` e `Modal` ganham a pele nova com a **mesma API**; nenhum formulário mudou.

Escolhas:
1. **Variantes `sobre="papel"` ficam como eram** (botão secundário, link, campo, alerta e `Vazio` sobre papel) até as listas e tabelas migrarem para o tema escuro (Etapa 5). `Vazio` ganhou `sobre` (padrão `papel`).
2. `campoClasse` virou a classe `campo-controle` em `globals.css` (camada `components`), que também estiliza `select` (seta SVG) e `textarea`. Utilitários nos chamadores ainda a sobrescrevem.
3. O fundo do `Modal` saiu dos 5 chamadores (`bg-ink`) e passou a ser `bg-elevada` dentro do componente; no celular o modal é folha inferior.
4. Fontes novas: só o título do `Modal` usa Bricolage (nenhuma tela a usa no primeiro carregamento), então o **preload segue desligado**; Instrument Sans ainda não é usada (o `body` continua em Archivo até o shell, Etapa 3). Ligar `preload` quando o `body` trocar de fonte.
5. O anel de foco do `Botao` anima a cor (a classe `transition` inclui `outline-color`); fica em `foco` (#ffc089) em ~120 ms.
6. Contraste do alerta a 10 %: menor razão 5,77:1 (§4.2 do DESIGN-SYSTEM).

### Etapa 3 do Redesign 2: shell (2026-10-04)

`src/components/shell.tsx` substitui `navegacao-principal.tsx` e envolve o conteúdo no layout raiz: menu lateral (>= 900 px, `rail`), topo + barra de abas (< 900 px), skip link e destino `#conteudo`. `trocarUsuario` e as rotas ativas são as mesmas de antes; o layout continua com `obterUsuarioAtual()` apenas (sem consulta nova), sem `<h1>` no shell, `/login` sem shell, sem `loading.tsx` novo.

Escolhas:
1. **A fonte do shell (Instrument Sans) é declarada só no menu, no topo e nas abas.** O conteúdo e a Ficha continuam em Archivo (o `body` não mudou). A primeira versão pôs a fonte no contêiner de tudo e trocou a fonte da Ficha; foi pega pela comparação de CSS computado e corrigida antes do commit final.
2. `IndicadorWhatsapp` monta só no bloco visível (`matchMedia` via `useSyncExternalStore`; no servidor e na hidratação não monta em nenhum) e troca os emojis por ícone SVG com forma por estado; no menu lateral ganha o texto do estado. Polling, modal de QR e rótulos de acessibilidade não mudaram.
3. `viewport-fit=cover` (export `viewport` no layout) para o `env(safe-area-inset-*)` valer em iOS. Não testado em aparelho.
4. Com campo de texto, select ou textarea em foco, a barra de abas some por CSS (`:has`, só < 900 px).
5. O conteúdo ganhou base de `4rem + safe-area` abaixo do breakpoint `rail`; cada `<main>` de página ainda tem o próprio `px/py` (mover o espaçamento para o shell fica para as etapas das telas).
6. **Preload das fontes:** o shell usa Bricolage 700 e Instrument 500/600 em toda página, então o preload das duas famílias foi ligado. Custo conhecido: o Next pré-carrega todos os pesos declarados, inclusive Bricolage 600 e Instrument 400, que ainda não aparecem (~34 KB a mais por página); revisar quando o `body` trocar de fonte.
7. O anel de foco do `Botao` passou a aparecer na hora (a transição não inclui `outline-color`).

### Etapa 4 do Redesign 2: Home e orçamento do churrasco (2026-10-04)

Home: herói "Próximo evento" com "em N dias" (`diasAteEvento`, dias de calendário em America/Sao_Paulo, com testes), painel de Pendências, lista "Próximos 15 dias" com tile de data, chips de empresa e de status, seção "Novo orçamento" com um atalho por empresa (`listarEmpresas()`, sem alterá-la) e atalhos do hub. **Sem valor do evento**, sem query nova além de `listarEmpresas()`. O botão "Trocar usuário" da Home saiu (o shell já o tem). Orçamento do churrasco (`/agenda/novo?empresa=1`): seções em painéis, índice lateral por âncoras (>= 900 px) e barra de salvar fixa (Cancelar + Gerar Orçamento, sem total ao vivo); `name`, ordem e tipo dos campos intactos (ver `docs/amostras/payload-etapa4-orcamento-churrasco.md`).

Escolhas:
1. **Espaçamento no shell só nas telas desta etapa** (`/` e `/agenda/novo`, lista `telaComMiolo` em `shell.tsx`): fundo `fundo`, fonte Instrument Sans, padding 44/48/120 px no desktop e 24/16/112 px no celular. Os `<main>` dessas páginas não têm mais `px/py` nem `venue-glow`. As demais telas e a Ficha seguem como estavam.
2. `CabecalhoPagina` ganhou a prop `brasa` (padrão: visual antigo) para não mexer nas telas da Etapa 5.
3. A cor de ação e a cor da empresa Senhor Churrasco são o mesmo hex (`#f2753f`, risco E8): na Home a empresa aparece só em ponto/tinta com o nome ao lado, e a ação só em botão sólido (captura `etapa4-cores-acao-x-churrasco.png`).
4. Preload de fontes mantido: com a Home no Brasa, Bricolage 600 e Instrument 400 passam a ser usadas (conferido por `document.fonts` carregadas).
5. `SeletorCardapio` (compartilhado com outros formulários) e o formulário genérico de orçamento não foram reestilizados; ficam para a Etapa 5.
6. Caixa "Região Metropolitana": caixa nativa de 24 px com `accent-color` brasa (não a caixa customizada do protótipo).
7. O esqueleto `loading.tsx` raiz continua com o próprio `px/py`; nas telas com miolo ele aparece com espaçamento duplo enquanto carrega (não alterado: sem `loading.tsx` novo e sem mexer no existente nesta etapa).

### Etapa 5 do Redesign 2: listas, cartões, formulários e demais telas (2026-10-04)

Todas as telas, **exceto o login e a Ficha Técnica**, estão no Brasa: Agenda (calendário e "Em sequência"), Colaboradores, Senhor Churrasco (hub, Preparos, Insumos, Cardápios Feitos, Simulador), detalhe do evento e Orçamento, formulários, `error`, `not-found` e `loading`. Sem lógica, query, action nem `name` de campo novos.

Escolhas:
1. **Espaçamento no shell para todas as telas** (`telaComMiolo` em `shell.tsx` passa a ser "tudo, menos `*/fichas-tecnicas`"; o login nem usa o shell). Os `<main>` perderam `px/py` e `venue-glow`; larguras: `max-w-pagina` (1120 px) em Agenda, hub e listas; `max-w-pagina-documento` (48rem) nos formulários e detalhes. O `loading.tsx` raiz perdeu o padding próprio (não duplica mais em nenhuma tela); continua sem `<h1>`.
2. **Variantes "papel" removidas** de `Botao`, `Campo`, `Alerta` e `Vazio` (ninguém mais as usa) e a prop `brasa` de `CabecalhoPagina` virou o único visual. As classes antigas ainda existem em `globals.css` e no login; saem na Etapa 6.
3. **Caixa de seleção: customizada, aplicada no próprio `input[type=checkbox]` por CSS global** (24 px, raio 8, marcada em `brasa` com ✓ `sobre-brasa`, foco no anel `foco`), sem marcação nova, para não mexer em `name`/`value`/FormData; o `label` que a envolve ganha altura mínima de 44 px. Substitui a escolha provisória da Etapa 4 (nativa com `accent-color`). Payload por teclado, foco e contraste verificados em `docs/amostras/payload-etapa5-formularios.md`.
4. `SeletorCardapio` e `SeletorPreparos` (compartilhados por 4 telas) só mudaram de aparência (`className`); chips, abas e botões de item com alvo de 44 px. Payload de cada formulário comparado no navegador (mesmo documento).
5. A lista "Em sequência" e o Orçamento seguem mostrando o valor onde já mostravam (a regra "sem valor" vale só para a Home).
6. **Calendário da Agenda no celular: não alterado** (continua a grade de 7 colunas, com nomes cortados). A proposta de abrir em "Em sequência" no celular muda comportamento e aguarda decisão do Pedro.
7. A Ficha Técnica não importa `CabecalhoPagina`, `Botao`, `Campo`, `Alerta` nem `Vazio` (só `BotaoImprimir`, com classes próprias, e `formatarData`); renderização em mídia print idêntica ao fim da Etapa 4 (CSS computado e pixels).

### Etapa 6 do Redesign 2: limpeza e fechamento (2026-10-04)

1. **Tokens e animações antigas removidos de `globals.css`**, depois de uma busca em `src/**/*.ts(x)` por cada token e classe (`ink`, `ink-soft`, `paper*`, `ember`, `brass`, `sage`, `acao*`, os pares `-claro`/`-escuro`, `texto-suave-papel/escuro`, `borda-campo`, `shadow-elev-*`, `venue-glow`, `card-enter`, `lista-enter`, `sem-enter`, `enter-order`, `motion-fast/base/slow/stagger`, `container-pagina-estreita/media`): os únicos usuários restantes eram o login e `layout.tsx`, ambos migrados na mesma etapa. Sobram `--font-display` e `--font-sans` (Fraunces e Archivo), usados só pela Ficha Técnica. `corEmpresa` saiu de `formatacao.ts` (o calendário passou a usar `varCorEmpresa`, só a cor do ponto).
2. **Fonte do `body`: Instrument Sans** (`--font-texto`); a Ficha mantém Archivo por `body:has(.sem-animacao)`. O `body` do layout passou a `bg-fundo text-texto`. A Ficha Técnica foi comparada de novo com o fim da Etapa 5 em mídia print (CSS computado de todos os elementos da folha, pixels e `printToPDF` do Chrome): idêntica; só mudam a cor do `body` e o fundo ao redor da folha na tela.
3. **Login restilizado** (sem shell; `actions/usuario.ts`, o formulário por usuário e o campo `usuarioId` intactos; o texto foi corrigido depois para "Quem está usando?", só o acento). Tem `<h1>`; o smoke do deploy (`scripts/deploy-oracle.sh`) só exige 200 em `/login` e aplica a regra "sem `<h1>`" apenas às páginas protegidas.
4. **Calendário da Agenda no celular: aprovado pelo Pedro e implementado.** Abaixo de 768 px (`md`), lista agrupada por dia (data, nome do evento, empresa, status, hora e link para o evento); a partir de 768 px, a grade mensal de sempre. Só apresentação: mesmos eventos e links, sem query nova; o mês e a navegação entre meses não mudaram. As cores dos pontos da grade usam os tokens `emp-*`.
5. **Teclado nos modais restilizados** (Resolver pendências, exclusão de evento, exclusão de preparo e os dois seletores de itens), em 1280 e 390 px: abre com Enter, foco inicial dentro, foco preso (12 Tab e 12 Shift+Tab), Esc fecha, clique dentro não fecha, clique fora fecha, foco volta ao botão que abriu. 10 de 10 combinações passaram. Nenhuma exclusão foi confirmada.

#### Lista final "PRECISA DE LÓGICA, NÃO IMPLEMENTAR"
Ficaram de fora porque exigem query, Server Action, JS novo ou decisão de comportamento (nada disso foi feito; cada item pede decisão e implementação à parte):
- Filtro por empresa ou status na Agenda; paginação e ordenação de tabela; agrupar a lista por semana ou mês.
- Atividade recente e cartões de resumo com totais (query nova); valor do evento na Home.
- Mensagem de "sucesso" após salvar, toast ou aviso após redirecionamento.
- Recuperação de erro nos formulários (manter os valores digitados, foco no primeiro erro, erro por campo vindo da action).
- Busca nos seletores de preparos e de insumos (Command/cmdk), a menos que o Pedro aprove em decisão separada.
- Índice do formulário com item ativo por rolagem; total ao vivo na barra de salvar.
- Avatar do usuário com inicial.
- Aviso ao sair de um formulário com dados não salvos.
- Qualquer query ou Server Action nova.

### Calendário: "+N mais" da grade (2026-10-05)

O "+N mais" da grade (768 px ou mais) agora é um link para `/agenda?visao=sequencia#dia-AAAA-MM-DD`: a visão "Em sequência" ancorada no dia. **Escolha: âncora, não modal**, por ser a mais simples: a lista "Em sequência" (`ListaEventos`) já traz todos os eventos, cada um com link, então só foi preciso dar o id `dia-AAAA-MM-DD` ao primeiro evento de cada dia (`chaveDiaEvento` em `formatacao.ts`, com teste) e trocar o `<p>` por um `<Link>`. Sem query nova, sem componente cliente novo, sem modal (portanto sem foco preso a tratar: é um link comum, focável por Tab e acionável com Enter, com `aria-label` "Ver todos os N eventos do dia D, em sequência"). Verificado na prévia (dados fictícios) em 768 e 1280 px: Enter no link leva à URL com o hash, a âncora existe e a página rola até ela, e os 4 eventos do dia (um além do limite da grade) aparecem em sequência, cada um com link. Limite: a lista "Em sequência" mostra todos os meses; o dia fica no meio da rolagem, não isolado.

### Migração 0006: quantidade de taças nas Decisões Operacionais (aplicada em 2026-10-07)

`decisoes_operacionais_evento` ganhou `qtd_taca_furta_cor` e `qtd_taca_champanhe` (`integer`, nulas) com `CHECK (valor IS NULL OR valor > 0)` (`drizzle/0006_decisoes_qtd_tacas.sql`). SQL mostrado e aprovado pelo Pedro antes de aplicar. Só aditiva: nenhum DROP, ALTER TYPE nem UPDATE. Regras: a quantidade só existe com a caixa da taça marcada (inteiro >= 1; nula sem a caixa); registros antigos com a caixa marcada ficam com a quantidade nula e abrem com o campo vazio; a quantidade **não** conta como pendência (`calcularItensPendencia` intacta); a Ordem de Ação mostra "Sim (N taças)" quando há quantidade e "Sim" quando não há.

### Lista de compras do evento (branch `lista-compras`, 2026-10-07)

PDF é o entregável principal; uma mensagem curta de texto acompanha. Cálculo (`src/lib/lista-compras-evento.ts`): quantidade da Composição **escalada exatamente como na Ficha Técnica** (`calcularFichaTecnicaEscalada`, que já inclui o buffer de 10%; **não** se aplica de novo) dividida pelo Fator de Correção do insumo; fator nulo/vazio/<= 0 usa 1 e marca "sem fator". Soma por insumo entre todos os preparos do evento, antes de arredondar. Arredondamento para cima: Unidade/Maço/Pacote/Lata em inteiro; KG e Litro em passos de 0,1; unidade fora dessa lista sobe a 0,01 (regra não definida pelo Pedro). Insumo sem preço é listado com a marca "sem preço". Ordem alfabética pelo nome. Evento sem itens confirmados: aviso, botão de envio desabilitado, rota do PDF devolve 409 (nunca PDF vazio).

Consumíveis operacionais (carvão, gelo, sal grosso, papel toalha, sacos de lixo, papel alumínio) aparecem no PDF só com o nome e um campo de quantidade em branco: não há ficha técnica nem fórmula de volume (a fórmula R$80 + R$2,50 é custo, não volume).

Envio: Server Action `enviarListaComprasAction` (usuário logado), destino na variável `LISTA_COMPRAS_WHATSAPP` (mascarado na tela; nunca em log/erro). PDF primeiro, depois o texto, sequencialmente pelo worker. `lista_compras_enviada_em` (migração 0007, **não aplicada**) só é gravada se o PDF for aceito pelo worker; lida/gravada fora das consultas de decisões, com try/catch. Efeito colateral: o upsert cria a linha de decisões se ela não existir; com a linha criada, a pendência "Preencher as decisões operacionais" é trocada pelas pendências de campo (veículo, prato, copo, talher). `/api/whatsapp/status` já exigia login (`obterUsuarioAtual`, sem o helper de `api-auth` de propósito: o helper aceita `SMOKE_TOKEN`, que não deve liberar o QR).

### Migração 0007 aplicada em produção (2026-10-07)

`decisoes_operacionais_evento.lista_compras_enviada_em` (`timestamp with time zone`, nula, sem default) — `drizzle/0007_lista_compras_enviada_em.sql`, um único `ADD COLUMN`. Aplicada em transação única, autorizada pelo Pedro.

### Módulo de prospecção comercial (branch `automacao-deploy`, 2026-10-28) — IMPLEMENTADA, migração 0008 aplicada, deploy pendente

Pedido do Pedro: transformar o sistema em ferramenta de prospecção assistida (leads, fontes, qualificação, mensagens, contato manual, indicadores). Uso e regras em `docs/PROSPECCAO.md`.

- **Dentro do sistema existente**: mesmo Postgres, mesmo login, mesmo padrão (`pool.query` em `src/lib`, Server Actions, Brasa). Nenhum serviço novo. Diagnóstico: o banco não tinha nenhuma tabela de lead/CRM (só `orcamentos.cliente_nome`, texto livre), então foram criadas 5 tabelas (`docs/BANCO.md`).
- **Sem tabela de supressão separada**: "não contatar" é flag no lead. Como a importação e o cadastro deduplicam contra a base inteira (inclusive bloqueados), o bloqueio vale para reimportações do mesmo estabelecimento.
- **Status `contatado`** acrescentado à lista sugerida: envio confirmado sem resposta é um estado real do funil e não cabia em "pronto para contato" nem em "em conversa".
- **Estado de mensagem "rascunho" omitido**: toda mensagem nasce "aguardando revisão"; "não contatar" é do lead, não da mensagem (pendentes são descartadas).
- **IA: PENDENTE.** Não havia provedor no projeto; adicionar exige `@anthropic-ai/sdk` e chave paga — decisão do Pedro (opção e custo em `docs/PROSPECCAO.md`). Até lá, modelo local honesto, sem afirmações sobre o lead. *(Resolvida em 2026-10-28: Gemini Free Tier — ver "Geração de mensagens com Gemini" abaixo.)*
- **Pesos da pontuação no código** (`src/lib/prospeccao-pontuacao.ts`), não em `configuracoes_globais`: mudar peso é raro e cada avaliação guarda o máximo usado.
- **Pesquisa dos 50 leads reais (fase piloto): PENDENTE** — depende da migração aplicada e de decisão sobre quem/como pesquisa.

### Migração 0008 (prospecção) aplicada em produção (2026-10-28)

`drizzle/0008_prospeccao.sql`: 5 `CREATE TABLE`, 13 FKs (só nas tabelas novas, para `leads`, `lead_mensagens` e `usuarios`) e 11 `CREATE INDEX` — 29 comandos, nenhum DROP/DELETE/UPDATE/ALTER em tabela existente. Autorizada pelo Pedro ("Faça a migração"). Aplicada em transação única; `__drizzle_migrations` continua vazia (padrão do projeto, ver 0006/0007).

### Geração de mensagens com Gemini (2026-10-28) — IMPLEMENTADA, migração 0009 aplicada

Decisão do Pedro: Gemini API em projeto **Free Tier, sem faturamento pago**, no lugar da opção Anthropic apresentada antes (que fica registrada em `docs/PROSPECCAO.md`). Envio continua **manual**: a IA só gera texto, que nasce "aguardando revisão".

- Integração em `gerarMensagemAction` (`src/app/actions/prospeccao.ts`), o mesmo ponto do modelo local; módulo `src/lib/prospeccao-ia.ts` (`server-only`). Sem `GEMINI_API_KEY` no servidor o comportamento é idêntico ao anterior.
- Modelo `gemini-3.5-flash-lite` (critério: estável + Free Tier + sem data de desligamento; detalhes e fontes em `docs/PROSPECCAO.md`). `fetch` direto na Interactions API, sem SDK (sem dependência nova), `store: false`.
- Dados enviados minimizados (Free Tier usa o conteúdo para melhorar produtos do Google): sem contatos, sem responsável, sem notas internas, sem nome do remetente.
- Migração `drizzle/0009_lead_mensagens_gerador_gemini.sql`: troca o CHECK de `lead_mensagens.gerador` para aceitar `'gemini'` (DROP + ADD CONSTRAINT, mais permissivo; nenhum dado alterado; `'anthropic'` mantido). **Não é só aditiva** (`docs/AUTONOMIA.md`): exige aprovação do Pedro antes de aplicar.

**Ativação do Gemini** (nesta ordem):
1. Pedro aprova e o SQL da 0009 é aplicado (dump validado antes, transação única, como 0005–0008).
2. Pedro põe `GEMINI_API_KEY` (e, se quiser, `GEMINI_MODEL`) no `env` do `ecosystem.config.js` no Oracle — nunca no Git.
3. Deploy (`SEM_SMOKE=1 scripts/deploy-oracle.sh` enquanto não houver `~/.anjos/smoke-token`); o `pm2 startOrRestart` relê o ecosystem.
4. Conferir os limites do projeto em AI Studio → Rate limit e gerar uma mensagem de teste num lead real.

### Migração 0009 (gerador 'gemini') aplicada em produção (2026-10-28)

SQL mostrado e aprovado pelo Pedro ("aprovado a migração"). Dois comandos: `DROP CONSTRAINT` + `ADD CONSTRAINT` de `lead_mensagens_gerador_check`, agora com `'gemini'`. Transação única, conferência do CHECK novo antes do COMMIT; `__drizzle_migrations` segue vazia (padrão do projeto). Pedro informou que `GEMINI_API_KEY` já está no `ecosystem.config.js` do Oracle (valor não lido nem registrado aqui).

### Gemini ativado em produção (2026-10-28)

Deploy do commit `2761330` (`SEM_SMOKE=1`, checagem mínima ok, contagens iguais). O processo do app tem `GEMINI_API_KEY` não vazia (conferida só a presença, valor nunca exibido); `GEMINI_MODEL` não definido → `gemini-3.5-flash-lite`. Chamada mínima a partir do Oracle, sem dado de lead e com `store: false`: `models.get` 200 e `interactions` 200 com `status: completed` (1 requisição da cota gratuita). Falta só o teste pela tela num lead real.

### Envio automático de WhatsApp na prospecção (2026-10-29) — IMPLEMENTADO NO CÓDIGO, DESLIGADO, migração 0010 APLICADA (conferido em 2026-11-05)

> **Nota de 2026-11-05:** SELECT no Oracle confirmou as tabelas `prospeccao_envio_config` e `prospeccao_fila_envio` (0 linhas em ambas: o envio nunca foi ligado). A data exata da aplicação não está registrada. O texto abaixo é o registro original, de quando a 0010 ainda não estava aplicada.

Pedido do Pedro (sessão não supervisionada): o Gemini escreve o WhatsApp de cada lead e o sistema envia pelo worker; **ele valida só a primeira mensagem gerada**, as demais podem sair sozinhas; **sem frase de saída**; **teto de 10 por dia**.

Isto **muda a regra anterior** ("nada é enviado automaticamente", `docs/PROSPECCAO.md`) apenas para WhatsApp via worker e apenas depois de uma liberação explícita na tela. Como foi traduzido em regras:
- **Liberação = mensagem do Gemini (WhatsApp) aprovada por uma pessoa.** `prospeccao_envio_config.ativo` só vale com `mensagem_modelo_id` apontando para uma mensagem `gemini`/`whatsapp` com `aprovada_por`; se essa mensagem for descartada depois, a liberação deixa de valer (checado a cada rodada). CHECK no banco: ligado exige mensagem-modelo e remetente.
- **Teto 10/dia** travado no código (`LIMITE_DIARIO_MAXIMO`) e em CHECK (1–10), contado em dia de São Paulo, sob `pg_advisory_xact_lock` (rodadas concorrentes não furam o teto).
- **Um lead por chamada do cron**, janela seg–sex 09:00–17:59: espaçamento natural, sem rajada.
- **Nunca reenvia sozinho** em resposta incerta (timeout/502): item "conferir" para uma pessoa decidir. A mensagem é gravada como `envio_iniciado` *antes* de chamar o worker (rastro) e só vira `enviada` (com `enviada_por` nulo) depois que o worker aceita.
- **Não contatar continua soberano**: o lead é revalidado no executor e a gravação da mensagem trava a linha do lead; item cancelado, nada enviado.
- Telefone só aceito como `55` + DDD + número (12–13 dígitos); sem presumir DDI. O worker ainda confere o número no WhatsApp (correção do nono dígito, 2026-10-29) e devolve 422 se não existir.
- Gemini: mesmas proteções e mesma minimização de dados da geração manual; remetente da assinatura = nome informado na liberação.

Código: `src/lib/prospeccao-envio.ts` (regras puras + testes), `src/lib/prospeccao-envio-auto.ts` (executor), `src/app/api/cron/prospeccao-envio/route.ts`, `src/app/actions/prospeccao-envio.ts`, tela `/prospeccao/envio-automatico`, `ErroWorker` em `src/lib/whatsapp-worker.ts` (status HTTP do worker). Testes: 11 de regras puras + 3 do cliente do worker + 11 de integração em Postgres descartável (rodam só com `TEST_DATABASE_URL` de banco `*_teste`; ficam `skipped` no `npm test` comum).

**Migração `drizzle/0010_prospeccao_envio_automatico.sql`** (gerada com drizzle-kit, NÃO aplicada): `CREATE TABLE prospeccao_envio_config` e `prospeccao_fila_envio`, FKs (para `lead_mensagens`, `leads`, `usuarios`), 2 índices e 1 índice único parcial (um lead não entra duas vezes em aberto). Nenhuma tabela existente é tocada. Segue o rito: SQL mostrado ao Pedro, dump validado, transação única, só então deploy. Sem a migração a tela avisa em vez de quebrar e o cron devolve erro 500 sem efeito.

Ativação e riscos: ver "Envio automático de WhatsApp" em `docs/PROSPECCAO.md`.


---

# Fornecedores e histórico de preços dos insumos (2026-11-02) — IMPLEMENTADO NO CÓDIGO, migração 0011 APROVADA (aplicar com `scripts/aplicar-migracao-0011.sh`)

Pedido do Pedro: o maior risco hoje é preço de insumo desatualizado. Ele quer saber de qual fornecedor e canal (atacado/varejo) cada preço veio, guardar histórico e comparar fornecedores ("Fornecedor A: Picanha 1 e Picanha 2; Fornecedor B: Picanha 2..."), com base em cotações em PDF que ele envia toda semana. Leitura do PDF será feita por IA via API (próxima etapa); a busca de preços de varejo, por tarefa agendada na assinatura dele.

Decisões:
- **Histórico guarda o preço BRUTO do fornecedor.** `insumos.preco` já traz a margem interna ("NOTA DE SEMÂNTICA DO DADO", acima). Registrar um preço não altera `insumos.preco` sozinho.
- **Preço de cadastro = fornecedor + 10 %** (decisão do Pedro, 2026-11-02: "o preço que aparece na minha tela aumenta 10%, então fornecedor +10"). Vale para todo preço que vem do histórico: botão "Usar no cadastro" na tela do insumo (`aplicarPrecoAoInsumo`, `precoComMargem`, arredondado em centavos). A data do preço passa a ser a do dia em que ele foi observado (a idade é a da informação, não a do clique) e a fonte, a da linha. Preço digitado à mão na tela continua sendo o valor final (sem +10 % automático).
- **Item = insumo ligado + nome no fornecedor.** "Picanha 1" e "Picanha 2" do mesmo fornecedor são linhas separadas; o último preço de cada item vale na comparação. O selo "Menor preço" só aparece entre fornecedores diferentes e só para itens ligados a um insumo.
- **Cotação tem estado** (`rascunho` → `aprovada` | `descartada`). Só linhas avulsas ou de cotação aprovada entram em qualquer leitura de preço: a IA vai gravar o PDF lido como rascunho e uma pessoa aprova.
- **Fonte e data do preço no insumo** (`fonte_preco`, `preco_atualizado_em`): quando o preço é alterado à mão na tela do insumo, vira `manual` com data de agora. Registros antigos ficam "ainda não registrada".
- **Preço com mais de 14 dias é desatualizado** (decisão do Pedro, 2026-11-02; vale para todos os insumos, `PRAZO_PRECO_DIAS`). Selo "Desatualizado" no insumo e na lista; a lista avisa quantos estão desatualizados ou sem data e filtra só esses. Preço sem data (cadastrado antes da 0011) não ganha selo, mas entra no aviso e no filtro.
- Sem DELETE pela interface: fornecedor sai com `ativo = false`.

Código: `src/db/schema/fornecedores.ts`, `src/db/schema/precos.ts`, colunas novas em `src/db/schema/insumos.ts`; `src/lib/precos-insumo.ts` (acesso a dados; devolve `null` sem a migração, a tela avisa em vez de quebrar), `src/lib/precos-opcoes.ts` (listas e regras puras), `src/app/actions/precos.ts`, campos novos em `src/app/actions/insumo.ts`; telas `/insumos/[id]` (fornecedor principal, canal, fonte, preço por fornecedor, registrar preço, histórico), `/fornecedores`, `/fornecedores/[id]`, `/fornecedores/comparar`. `src/lib/insumos.ts` passou a selecionar colunas explícitas, para `/insumos` continuar funcionando antes da migração. Testes: 6 de regras puras + 6 de integração em Postgres descartável (`TEST_DATABASE_URL` de banco `*_teste`).

**Migração `drizzle/0011_precos_fornecedores.sql`** (gerada com drizzle-kit; SQL aprovado pelo Pedro em 2026-11-02; aplicação pelo script pontual `scripts/aplicar-migracao-0011.sh`, que faz o dump validado, aplica em transação única e confere tabelas, colunas e que os insumos não mudaram — testado em Postgres descartável; apagar o script depois de aplicar): `CREATE TABLE fornecedores`, `cotacoes`, `historico_precos`; `ALTER TABLE insumos ADD COLUMN` (4 colunas nulas) + 2 CHECKs que aceitam NULL + 1 FK; 4 índices. Só aditiva; nenhuma linha existente é alterada. A migração vai antes do deploy do app.

### Cotação de fornecedor gravada pelo Claude Code: menor preço e caixa fechada (2026-11-04)

O Pedro enviou o catálogo em PDF da **Aroma da Carne** (fornecedor de carnes, sistema SisAtak, 03/11/2026) e decidiu:
- **Sempre o menor preço** entre as opções do mesmo produto. **Alcatra:** sempre o corte mais barato.
- **Preço da caixa fechada** (CX); o da peça fica como aviso.
- Regra completa em `docs/REGRAS_NEGOCIO.md`, seção 7.

Ainda não existe tela de cotação; a leitura de PDF por IA é a próxima etapa. Enquanto isso, o lote é gravado pelas funções de `src/lib/precos-insumo.ts`:
- Elas passaram a aceitar um `client` opcional, para o lote inteiro rodar em transação única. Sem esse parâmetro, o app continua igual.
- Função nova: `registrarCotacaoAprovada`.
- Campos novos em `registrarPreco`: `cotacaoId`, `unidadeFornecedor` e `observacao`. A função agora devolve o id da linha.
- Fluxo: a cotação é gravada já `aprovada` pelo Pedro; cada linha vai para o histórico com `fonte = cotacao_pdf`, o nome do item no catálogo e `unidade_fornecedor = "CX ~24 kg · peça R$ 56,12/kg"`; o canal fica em `observacao`.
- `aplicarPrecoAoInsumo` leva o preço ao cadastro (+10 %, data da cotação).
- A lista de preços (`ListaPrecos`) passou a mostrar `unidade_fornecedor`, para o aviso do preço de peça aparecer na tela.

### Teto de carne 450 g comprados, redução por acompanhamentos e fim do hard cap em Carnes (2026-11-04) — APROVADA; migração 0014 e dados APLICADOS (2026-11-05); código no ar (deploy de 2026-11-05)

> **Nota de 2026-11-05:** PR #14 mesclado e deploy feito no mesmo dia (`741f5b7`, depois `a3b9152` com o PR #15). Valores finais em produção: teto de 450 g comprados = **315 g servidos**, piso **252 g**, referência **5** acompanhamentos, redução de **5 %** por acompanhamento (conferido no banco em 2026-11-05).

**Aplicação (2026-11-05, SQL aprovado pelo Pedro):**
- Dump validado: `~/backups-anjos-eventos/pre-0014-20261105-102842.dump` (147.148 bytes, 34 tabelas com dados).
- A 0014 e os dados foram aplicados numa transação única, depois de um teste com ROLLBACK.
- Contagens iguais antes e depois: 10 macros, 1 configuração, 94 preparos, 2 orçamentos, 26 itens confirmados; tolerância 1,99.
- Conferido pelo código novo, com os parâmetros lidos do banco: Cardápio 01 = R$ 26,38 de custo e R$ 52,06 sugerido; Cardápio 04 com carne 315 → 283,5 g. Bate com a tabela de impacto.
- **Até o deploy, o app em produção usa o teto de 315 g sem o ajuste por acompanhamentos** (o código antigo não lê os parâmetros). Só os Cardápios 03 e 04 ficam diferentes do previsto: 315 g em vez de 299,25 g e 283,5 g.

Spec: `docs/specs/SPEC_TETO_CARNE_ACOMPANHAMENTOS.md`. Decisões do Pedro:
- **D1/D2 (corrigidas pelo Pedro após o levantamento):** o teto de carne é **450 g comprados por pessoa**, peso bruto antes da limpeza (o spec falava em cru limpo). As fichas de Carnes guardam rendimento em peso **pronto** (cortes puros: 1,2 kg cru limpo → 1 kg assado), então o Pedro escolheu a opção C: **gravar o teto em peso servido, 450 × 0,7 = 315 g**. Substitui os 280 g gravados mais cedo no mesmo dia (seção abaixo).
- **D3:** com muitos acompanhamentos o teto baixa; nunca sobe. Referência 5 acompanhamentos ponderados, −5 % por acompanhamento acima, piso 252 g servidos (360 g comprados, −20 %).
- **D4:** Entradas contam como acompanhamento. Pesos: Entradas e Petiscos 1, Guarnições Leves 1, Saladas Pesadas 1, Saladas Leves 0,5; o resto 0, **inclusive Carboidratos Densos** (decisão do Pedro).
- **D5:** Carnes não têm hard cap. O motor ignora `porcao_maxima_individual` para a categoria Carnes; o valor não é apagado. Em 2026-11-04 nenhum preparo de Carnes tinha o campo preenchido (a Linguiça Toscana, suspeita do spec, é da categoria Entrada e não tem limite).

Levantamento (só leitura, 2026-11-04): o teto atual em produção era 280 (não 400, como o spec supunha). Contagem ponderada dos cardápios-modelo com os pesos aprovados: 01 = 4,5; 02 = 4,5; 03 = 6; 04 = 7; 05 = 4; Costela Fogo de Chão = 5. Só os Cardápios 03 (299,25 g) e 04 (283,5 g) têm a carne reduzida. Os únicos 2 orçamentos (8 e 9) já estão aceitos, com quantidades e preço congelados.

Impacto (100 convidados, custo do cardápio por pessoa, de 280 g para 315 g com ajuste): Cardápio 01 +8,9 %, 02 +8,9 %, 03 +4,1 %, 04 +0,8 %, 05 +6,7 %, Costela +7,6 %. A margem dos pacotes de preço fixo cai de 0,3 a 2,5 pontos percentuais.

Implementação:
- Migração **0014** (só aditiva): `macro_categorias.peso_acompanhamento` e `ajusta_por_acompanhamentos`; `configuracoes_globais.acomp_referencia`, `acomp_reducao_por_item` e `teto_carne_piso_g`. Os valores vão num script de dados separado: `scripts/dados-0014-teto-carne-acompanhamentos.sql`.
- Leitura defensiva em `src/lib/ajuste-acompanhamentos-db.ts`: sem a 0014, ou sem os parâmetros, o ajuste fica desligado e o cálculo é igual ao de antes. O legado NocoDB nunca recebe o ajuste.
- `distribuirPorcoes(itens, pessoas, parametros?)`: sem o 3º argumento, resultado idêntico ao anterior (testes antigos sem alteração). `capacidade_teto` passa a ser o teto efetivo; `capacidade_teto_base` e `ajuste_acompanhamentos` vêm quando há parâmetros.
- Vale para todos os chamadores: dimensionamento do orçamento (snapshot da confirmação, margem, simulador público), precificação do simulador e do orçamento e "Ver cálculos".
- A linha do ajuste aparece no orçamento, no simulador interno e no "Ver cálculos" (`src/components/aviso-ajuste-teto.tsx`), nunca no payload público.

Ordem de aplicação: dump validado → `drizzle/0014_teto_carne_acompanhamentos.sql` → deploy → script de dados. O teto 315 vale assim que o script de dados roda, mesmo sem o código novo; por isso ele vai por último.

### Carne por pessoa, criança = meia porção e rendimentos de arroz e maionese (2026-11-04) — DADOS GRAVADOS, código no ar (deploy de 2026-11-05)

> **Nota de 2026-11-05:** o código foi para produção junto com o PR #14 (teto de carne) e o PR #15. **PR #15** (`befb844`, mesclado em `a3b9152`): a ficha técnica do Simulador passou a usar o mesmo componente da Agenda (`DocumentoFichasTecnicas`, página HTML em vez de PDF dedicado) e o "Ver cálculos" ficou simplificado, com os detalhes recolhidos.

Origem: simulação de um cardápio real (54 adultos + 8 crianças) pedida pelo Pedro. O sistema pedia 45,6 kg de carne, cerca de 740 g crus por adulto. O Pedro: "estamos falando de um exército comendo". Decisões dele:
- **Carne: 400 g crus comprados por pessoa.** O teto de Proteínas Principais era tratado como 400 g **servidos**. Depois da perda no fogo (rendimento da ficha, ex.: 1,2 kg cru → 1 kg assado), da limpeza (fator 0,85) e da folga de 10 %, isso virava ~620 g crus só de carne principal. O teto passou a **280 g servidos**, o equivalente assado de 400 g crus. Gravado em `macro_categorias` (id 1). No Oracle não há cache, então vale na hora. **O preço sugerido por pessoa dos próximos cálculos cai junto.** Orçamentos com preço congelado e eventos já confirmados (snapshot) não mudam.
- **Criança = meia porção na produção** (`src/lib/pessoas-producao.ts`). Usado no dimensionamento do orçamento, que alimenta o snapshot da confirmação, a ficha técnica, a lista de compras e o custo da margem. Também no "Ver cálculos" e no PDF de quantidades do Simulador. Não muda convidados, equipe nem preço. Limitação conhecida: a receita da margem projetada continua sem a meia-entrada (seção 2 de `REGRAS_NEGOCIO.md`); agora o custo já conta a criança como meia.
- **Arroz Branco (51): rendimento 1.000 → 2.700 G.** A ficha usa 1 kg cru + 2 L de água; 100 g de arroz cru rendem 260–280 g cozidos (TudoGostoso, Receiteria, Omni Calculator).
- **Maionese Tradicional (55): 500 ML → 1.500 G.** É a soma dos ingredientes da própria ficha (0,8 kg de batata, 0,15 de cenoura, 0,1 de ervilha, 0,36 L de óleo, 0,15 L de leite). A unidade foi para G, igual à da macro Guarnições Leves.
- **Tempero minúsculo sumia da lista de compras.** A ficha arredonda cada insumo a 2 casas, então 0,07 g de noz-moscada virava 0. A ficha agora também guarda `quantidadeExata`, e a lista de compras usa esse valor; a exibição da ficha não muda.

Gravação: `pg_dump` validado (`~/backups-anjos-eventos/pre-dimensionamento-20261104-175015.dump`, 147.037 bytes, 34 tabelas com dados), transação única com cada UPDATE condicionado ao valor antigo, contagens iguais antes e depois (10 macros, 94 preparos, 441 composições, 144 insumos).

Resultado no cardápio simulado (54 + 8, ou seja 58 pessoas para a produção): carne de 45,6 → **32,5 kg** (24,1 kg de carnes principais + 8,4 kg de entradas), arroz de 10,3 → 3,6 kg, batata de 12,3 → 3,9 kg. A compra total caiu de R$ 2.429 para **R$ 1.705**.

Não mudou e fica para o Pedro decidir: o teto de Saladas Leves (30 g, abaixo dos 80–100 g das referências de churrasco) e outros preparos de arroz (à Grega, Carreteiro, com Alho Crispy), que podem ter o mesmo erro de rendimento.

### Resumo diário de preços pelo WhatsApp (2026-11-04) — IMPLEMENTADO NO CÓDIGO, migração 0013 APLICADA (2026-11-04), deploy e cron PENDENTES

Pedido do Pedro: "envio de PDF toda vez que os preços forem atualizados, pelo WhatsApp conectado no sistema". As escolhas dele:
- **Destino:** os números da família (`FAMILIA_WHATSAPP_NUMEROS`, os mesmos da Ordem de Ação e do lembrete de 7 dias).
- **Frequência:** **uma vez por dia**, e só se algum preço mudou desde o último resumo. Assim um lote de 20 insumos ou vários cliques não viram vários PDFs.
- **Conteúdo:** **o que mudou + a tabela completa**.

Como ficou:
- **Registro das mudanças.** A migração 0013 cria a tabela `alteracoes_preco_insumo` (insumo, preço anterior, preço novo, alterado em, enviado em) e um gatilho em `insumos`.
  - O gatilho grava uma linha a cada mudança de `preco` e a cada insumo novo, este com preço anterior nulo.
  - Foi feito no banco, e não no app, para pegar **qualquer** caminho: a tela, o botão "Usar no cadastro" e os scripts de lote. O gatilho só insere na tabela nova; não altera nem bloqueia o UPDATE.
- **O PDF** (`src/lib/precos-resumo-pdf.ts`, funções puras, `pdf-lib` como a lista de compras) tem duas partes:
  1. **O que mudou.** As mudanças de cada insumo são juntadas: o "antes" é o da primeira mudança e o "depois", o da última. Quem voltou ao mesmo preço sai da lista. A ordem é da maior variação para a menor, com destaque acima de 30 %, e cada linha mostra a fonte e o fornecedor.
  2. **Tabela completa.** Preço, origem, data e situação (em dia, desatualizado ou sem data) de todos os insumos.
  - O fornecedor é o da linha do histórico que gerou o preço atual: mesmo dia e bruto + 10 % igual ao preço de cadastro. Linhas só de referência, como as do CEASA, não batem.
- **Envio** (`src/lib/precos-resumo.ts`, rota `POST /api/cron/precos-resumo` protegida por `CRON_TOKEN`):
  - Sai um PDF com legenda para cada número, um de cada vez.
  - As linhas só ficam marcadas como enviadas se pelo menos um envio der certo; se todos falharem, saem no dia seguinte.
  - Sem números configurados, com o worker desconectado ou com a 0013 ainda não aplicada, a rota não envia nada e responde 503.
- **Crontab:** linha comentada em `scripts/crontab-whatsapp.example`, às 18:00.
- **Botão "Enviar PDF de preços" em `/insumos`** (pedido do Pedro, mesmo dia): envia o resumo **na hora** para os mesmos números (`enviarResumoPrecosAction`).
  - Antes de enviar, abre uma janela que mostra os números mascarados (•••• 1234) e quantos insumos mudaram desde o último resumo.
  - Sem mudança pendente, o envio manual sai só com a tabela completa; o automático, nesse caso, não envia nada.
  - O envio manual marca as mudanças como enviadas, para elas não se repetirem no resumo das 18h.

**Migração 0013 aplicada** em 2026-11-04 (SQL aprovado pelo Pedro), por `scripts/aplicar-migracao-0013.sh`:
- **Dump:** `~/backups-anjos-eventos/pre-0013-20261104-124512.dump` (142.630 bytes, 33 tabelas com dados).
- **Conferência:** insumos iguais (144, mesma soma de preços), gatilho presente e tabela vazia.
- **Gatilho testado em produção** numa transação com ROLLBACK: mesmo preço não grava, outra coluna não grava, preço novo grava antes e depois.
- As 66 mudanças de 04/11 aconteceram antes da 0013 e **não** estão na tabela.

Testes: 8 de regras puras e PDF; 3 de integração (gatilho, falha de envio, marcação), que só rodam com `TEST_DATABASE_URL`.

Ativação, nesta ordem e com o ok do Pedro em cada passo:
1. Aprovar o SQL da 0013 e rodar `scripts/aplicar-migracao-0013.sh`.
2. Merge e deploy.
3. Primeiro envio de teste só para o número do Pedro (`docs/AUTONOMIA.md`).
4. Instalar a linha do crontab.

### Cadastro de fichas técnicas pelo Claude Code (2026-11-02)

O comando `/cadastrar-preparo` deixou de usar o NocoDB (fonte legada desde o corte de 2026-09-22) e passou a gravar no Postgres pelo script `scripts/cadastrar-preparo.ts`: `--referencia` lista headers, insumos e fornecedores; sem flag simula e mostra o resumo; `--gravar` grava numa transação única (insumos novos + histórico de preço, preparos, composição, `header_preparo`). Regras checadas antes de gravar (`scripts/lib-cadastro-preparo.ts`, 9 testes): header obrigatório (sem ele o preparo sai do cálculo, ver PENDENCIAS "Achado complementar"), Carnes com subcategoria e sem peso de atratividade, demais com peso explícito, peso médio obrigatório para rendimento em Unidade, nome de preparo novo, insumo existente nunca alterado, insumo novo = fornecedor + 10 % com fonte/link/data (ou "estimado", que entra sem data). Testado num Postgres descartável (simulação, erros, gravação e recusa de duplicado).

### Versões de preparo (2026-11-02) — IMPLEMENTADO NO CÓDIGO, migração 0012 APLICADA (conferido em 2026-11-05)

> **Nota de 2026-11-05:** SELECT no Oracle confirmou a tabela `preparo_variacoes` (28 linhas). A data exata da aplicação não está registrada. O texto abaixo é o registro original.

Pedido do Pedro: em vez de três "Fraldinha" soltas (pura, com chimichurri, com manteiga), mostrar uma Fraldinha que ramifica em versões. Foram apresentados três caminhos (agrupar na tela; finalização como item separado no cardápio; variações dentro do preparo, com orçamento guardando preparo + variação) e o Pedro escolheu o **1: agrupar só na tela**.

Como ficou:
- Cada versão continua sendo um preparo completo (composição inteira, header, rendimento, custo). Nenhum cálculo muda: dimensionamento, custo, precificação, orçamento, evento confirmado, ficha técnica e lista de compras não leem a tabela nova. A seleção nos cardápios continua pelo próprio preparo (mesmo nome e id no formulário).
- Tabela `preparo_variacoes` (versão → base), um nível só. Lista de preparos e seletores de cardápio (evento, orçamento, simulador, cardápio pré-montado) mostram o base e, recuadas, as versões com o rótulo curto ("com Chimichurri"). Versão cujo base ficou fora do filtro aparece com o nome inteiro.
- Tela do preparo: campo "Versão de" (bases da mesma categoria) e botão "Criar versão", que abre um preparo novo com a ficha do base copiada. A versão criada pela tela herda o header do base: o formulário de preparo não edita header, e sem header o preparo sairia do cálculo em silêncio.
- Custo do caminho: se a receita do corte base mudar, cada versão é ajustada à parte (as versões compartilham insumos, então preço atualiza em todas sozinho).
- `/cadastrar-preparo`: campo `variacaoDe` no arquivo e `--preparo "Nome"` para ver a ficha do base. Bases primeiro, depois as versões.

Código: `src/db/schema/preparo-variacoes.ts`, `src/lib/preparos-variacoes.ts` (acesso a dados; `null` sem a migração), `src/lib/variacoes-preparo.ts` (agrupamento puro, 4 testes), `src/lib/preparos.ts` (listas trazem `variacaoDe`), `src/components/lista-preparos.tsx`, `seletor-cardapio.tsx`, `seletor-preparos.tsx`, `formulario-preparo.tsx`, `composicao-preparo.tsx` (linhas copiadas sem id), `src/app/actions/preparo.ts`, páginas `/preparos/[id]` e `/preparos/novo?versaoDe=`. Sem a 0012 as telas funcionam como antes (conferido com a tabela renomeada).

**Migração `drizzle/0012_preparo_variacoes.sql`** (drizzle-kit, NÃO aplicada): só `CREATE TABLE preparo_variacoes`, 2 FKs para `preparos` (CASCADE), 1 índice e 1 CHECK. Nenhuma tabela existente é tocada. Aplicação: `scripts/aplicar-migracao-0012.sh` (dump validado, transação única, confere que preparos, composição e headers não mudaram; testado em Postgres descartável), depois do ok do Pedro e antes do deploy.

### Simulador de Cardápio com crianças, PDF de quantidades e lista de versões no celular (2026-11-04)

Pedidos do Pedro, 2026-11-04.

**Simulador com crianças (muda a decisão de 2026-09-08).** A decisão de 2026-09-08 deixava o Simulador só com "Número de convidados", sem faixa etária e sem meia-entrada. Agora o Simulador tem os mesmos três campos do Orçamento (adultos, crianças até 5, crianças de 5 a 10) e usa a mesma action do Orçamento (`calcularPrecificacaoEventoAction` → `calcularPrecificacaoParaEvento`): porções e equipe pelo total de convidados, adultos pagam o preço por pessoa e crianças a meia no Valor Sugerido Total. Nenhuma fórmula mudou; o Simulador só passou a usar a variante que já existia. `calcularPrecificacaoAction` (a variante sem faixa etária, usada só pelo Simulador) saiu do código; `calcularPrecificacaoParaPreparos` continua (simulador público, margem). Limitação que já existia e continua: editar o "Preço por pessoa" na tela não muda o "Total do evento" do Simulador.

**"Ver cálculos" → Exportar PDF das quantidades.** PDF com item, consumo previsto (g ou ml, com kg/L entre parênteses a partir de 1.000) e custo de cada item, total (soma das linhas) e os itens fora do cálculo. Os números são os da própria tabela "Ver cálculos" (`calcularDebugCardapio`: `volumeNecessarioTotal` na unidade da macro e `custoTotalItem`), recalculados na hora com a seleção e os convidados da tela; nenhuma fórmula nova. Rota `GET /simulador-cardapio/quantidades-pdf?preparos=&adultos=&criancasAte5=&criancas5a10=` com `exigirUsuarioApi` (401 sem sessão), parâmetros validados (`src/lib/quantidades-cardapio-url.ts`), PDF `inline` para abrir no visualizador do navegador. Gerador puro `src/lib/quantidades-cardapio-pdf.ts` (mesmo padrão da lista de compras, que passou a exportar `paraWinAnsi` e `quebrar`). O custo é o da ficha técnica, que já traz a margem embutida nos insumos.

**Versões no modal "Adicionar ao cardápio".** No celular, o rótulo curto ("com Chimichurri") sozinho não dizia de quem era a versão, e o "+ Adicionar" quebrava em duas linhas. Agora o preparo com versões vira um bloco com borda, cada versão aparece com "↳" e o nome completo (parte igual ao base em texto suave, o que muda em destaque) e o botão não quebra. Componente único `src/components/lista-escolha-preparos.tsx`, usado pelos dois seletores (`seletor-cardapio.tsx`, `seletor-preparos.tsx`); a seleção continua pelo próprio preparo (mesmo nome e id no formulário). A lista de `/preparos` não mudou.

**Correção (2026-11-04, mesmo dia): custo por item no "Ver cálculos" e no PDF.** `calcularDebugCardapio` arredondava o custo por unidade de rendimento a centavos antes de multiplicar pela quantidade (R$ 0,06918/g virava R$ 0,07/g). Em itens medidos em g/ml isso distorcia o custo do item: em produção, com 30 convidados, Alcatra Grelhada saía R$ 279,99 (certo: R$ 276,71), Bife Ancho R$ 439,99 (certo: R$ 421,95) e Contra-Filé R$ 279,99 (certo: R$ 297,75). Conferido contra o banco de produção (`app_db`, `DATA_SOURCE=oracle`). Agora o item usa `custoDoItem` (`src/lib/custo-item-cardapio.ts`, 5 testes): sem arredondamento intermediário, igual ao laço de `calcularPrecificacaoCardapio`. O Valor Sugerido e o custo por pessoa do Simulador **não** mudam: eles já faziam a conta certa. A tabela "Ver cálculos" passou a mostrar o custo por unidade com 4 casas.

### Recusar orçamento (2026-11-05) — IMPLEMENTADO NO CÓDIGO, sem migração

Pedido do Pedro. O enum `status_orcamento` já tinha `Recusado` (conferido no Oracle em 2026-11-05), então não há migração. Regra: **só orçamento em `Simulação` pode ser recusado**; `Aceito` e `Recusado` são finais. Orçamento recusado não pode ser aprovado nem virar evento (`aprovarEConfirmarEvento` recusa qualquer status diferente de `Simulação`).
- `recusarOrcamento` (`src/lib/orcamentos.ts`) faz `UPDATE ... WHERE status = 'Simulação'`, então uma aprovação concorrente não é sobrescrita; a regra de transição fica em `erroTransicaoOrcamento`, usada também na confirmação.
- Tela `/orcamentos/[id]`: botão "Recusar orçamento" com modal de confirmação (`src/components/botao-recusar-orcamento.tsx`), só visível em `Simulação`. Depois de recusado, a tela mostra o aviso de status e não oferece o formulário de confirmação.
- Hoje não existe lista nem indicador de orçamentos "em aberto" no código; quando existir, "em aberto" = `Simulação` (e `Enviado`, se for usado), nunca `Recusado`.
- Timeout do pool (`src/lib/db.ts`): `connectionTimeoutMillis: 5000`, para um banco fora do ar não travar o layout (que consulta o usuário em toda página; o `.catch` do layout cobre o erro).

## Deploy sem smoke token e crontab fora (2026-11-05)

Decisões do Pedro em 2026-11-05.

**1. Deploy sem token.** A checagem mínima (antes `SEM_SMOKE=1`) passou a ser o padrão de `scripts/deploy-oracle.sh`: `/login` 200 por localhost e IP Tailscale, `HOSTNAME=0.0.0.0` (`pm2 env` e socket na 3001) e rollback automático se falhar. O deploy não exige mais `SMOKE_TOKEN` nem `~/.anjos/smoke-token`, para não depender de confirmação manual. O smoke completo continua como opcional (`SMOKE_COMPLETO=1`, exige o token). Não mudaram: `pg_dump` validado antes, contagens antes e depois, verificação do `HOSTNAME` e rollback. A variável `SEM_SMOKE` deixou de existir; as menções a ela nas seções acima são o registro histórico. Limite: a checagem não prova APIs nem páginas protegidas.

**2. Crontab fora por enquanto.** Nenhum crontab será instalado. Resumo de preços, Ordem de Ação, lembrete de 7 dias e lista de compras saem só pelos botões. As rotas `/api/cron/*` e `scripts/crontab-whatsapp.example` continuam no código, sem uso. Onde as seções acima dizem "instalar a linha do crontab", vale esta decisão: não é mais pendência.

## Lista de compras por embalagem de compra (2026-11-05) — IMPLEMENTADO NO CÓDIGO, migração 0015 e dados NÃO aplicados

Decisões do Pedro, 2026-11-05. Problema: o insumo só tem a unidade de uso, e a lista dizia "Pão de Alho: 69 Unidade".
- **Modelo:** duas colunas nulas em `insumos`, `embalagem_compra_nome` e `embalagem_compra_qtd` (na unidade do insumo), com CHECK (as duas nulas ou nome preenchido e quantidade > 0). Migração `drizzle/0015_embalagem_compra.sql`, só aditiva. Insumo sem embalagem segue como antes.
- **Lista (tela e PDF; o WhatsApp só leva o PDF):** "12 | bandejas (69 unidades)". As embalagens são `ceil(quantidade já arredondada / quantidade da embalagem)`. A sobra não aparece. Custo, ficha técnica e dimensionamento não mudam (a lista nem mostra valor).
- **Arredondamento em KG e Litro:** abaixo de 1, passos de 0,01; a partir de 1, passos de 0,1. Unidade e Maço continuam inteiros. "Pacote" e "Lata" saíram de `UNIDADES_INTEIRAS` (não existem no enum).
- **Formulário de insumo (edição):** campos opcionais "Nome da embalagem" e "Quantidade por embalagem"; os dois vazios ou os dois preenchidos. Só aparecem com a migração aplicada. A criação rápida de insumo dentro do preparo não tem os campos.
- **Sem a 0015 no banco** a lista e a tela de insumo funcionam como antes (consulta própria com try/catch em `src/lib/embalagem-insumo.ts`).
- **Dados:** `scripts/dados-0015-embalagens-compra.sql` (14 insumos, valores do Pedro). Sem valor definido, ficam sem embalagem: Pão de Alho Tradicional, Ovo, Pão de Baguete, Pão Francês.
- **Aplicação:** dump validado, 0015, depois os dados, depois o deploy, com o ok do Pedro em cada passo.

## Checklist de carregamento do Senhor Churrasco (2026-11-21) — IMPLEMENTADO NO CÓDIGO, migração 0016 e dados NÃO aplicados

Decisões do Pedro em 21/11/2026 (C1 a C24, spec `docs/specs/SPEC_CHECKLIST_CARREGAMENTO.md`); Fase 0 aprovada em 23/11/2026. Protótipo aprovado: `docs/specs/checklist-carregamento-exemplo.pdf`.

**Escopo (C1–C8).** Só eventos do Senhor Churrasco. Sai em PDF por evento; a tela touch fica para depois e o modelo de dados já serve para ela. Na tela do evento: "Emitir checklist (PDF)" e "Enviar no WhatsApp", este para os números da família (`FAMILIA_WHATSAPP_NUMEROS`), só pelo botão, sem cron. Confere só presença, sem quantidade. Sem conferência da volta. Um carro leva tudo; o veículo vem das Decisões Operacionais e sai no cabeçalho. Tudo sai do depósito com cozinha embutida; ainda não há local de armazenamento. Não há caixa térmica nem cooler.

**Itens (C9–C15).**
- Pegadores ou colheres: 2 por preparo do cardápio (C9), mostrado como conta ("2 x 15 preparos"). A conferência continua sendo de presença.
- Espátula de bolo só em casamento (C10).
- Limpeza sem papel-alumínio e sem papel-toalha (C11).
- Temperos (C12): fixos, buffet e os das fichas técnicas. O tempero das fichas que já está nos fixos não se repete.
- Descartáveis (C13), Churrasco em todo evento, sem grelhas e sem luva (C14), e Equipe com uniformes (C15).

**Decisões Operacionais (C16, C17).** Pratos, Talheres dos convidados e Taças e copos saem do que estiver marcado nas decisões, com a quantidade de taças em cinza. Decisão vazia sai como "a definir", em vez de sumir. Gás, fogão, extensão e churrasqueira do local vão nas observações do evento, que saem no cabeçalho.

**Fichas técnicas (C18–C21).** O texto livre `preparos.apresentacao_utensilio` continua como estava (C20): não é apagado nem migrado e aparece na ficha só como referência, ao lado da lista de marcar. Os itens de carga são marcados em cada ficha (N:N, C19). Cada item marcado entra uma vez na categoria dele, com os preparos de origem em cinza. Ficha sem item marcado não trava: vai para o aviso no fim do PDF (C21).

**Comida (C22, C24).** Uma linha por preparo do cardápio confirmado, nos subgrupos Carnes, Saladas e Outros. Não há regra de caixa no sistema.

**Implementação (decisões da Fase 0 e desta entrega).**
- Casamento = `tipo_evento` contém "casamento", sem diferenciar maiúsculas e acentos. Em 23/11/2026 produção só tinha `NULL` e `a` nesse campo.
- Temperos: coluna `insumos.eh_tempero`. O grupo A aprovado é marcado no script de dados: Açafrão, Caldo De Galinha, Canela Em Pó, Colorau, Creme de Cebola, Gergelim Branco e Preto, Mostarda Dijon, Noz-Moscada, Orégano Seco, Páprica, Pimenta Calabresa e Pimenta do Reino.
  - Os 6 temperos fixos ficam ligados ao insumo (`itens_carga.insumo_id`) e não se repetem.
  - O grupo C (ervas frescas, crispy, vinagres, molho inglês) e os 6 itens fora da lista da C19 (maçarico, ramequins, taça descartável 170 ml, cuba GN, bisnaga, réchaud quadrado) ficaram de fora e estão comentados no script.
- O checklist exige cardápio confirmado: sem ele, os botões ficam desligados e explicam o motivo.
- PDF igual ao protótipo. A diferença é só com nomes longos de preparo: a origem em cinza desce para a linha de baixo quando não cabe ao lado do item. Comida e temperos saem em ordem alfabética.

**Atualização (2026-11-23, Pedro).**
- Fichas de espeto e parrilla recebem "Tábuas de carne". Como o item já vai sempre, isso só as tira do aviso.
- Lasanhas e batata gratinada levam "Formas".
- As embalagens de compra da 0015 foram aplicadas.
- Detalhes em `docs/PENDENCIAS_NOTURNAS.md`.

**Checklist completo (2026-12-11, Pedro).** Segundo botão na tela do evento, "Checklist completo (PDF)", ao lado do checklist atual, que não muda. Mesmo PDF e mesmas regras, mais a categoria **Ingredientes** no fim: todos os insumos das fichas do cardápio confirmado que não são tempero, um por linha, em ordem alfabética, com os preparos de origem em cinza (insumo ligado a item fixo não se repete). Sai sem números: pegadores sem a conta "2 x N preparos" e taças sem quantidade. Rota: `/agenda/[id]/checklist-carregamento/pdf?completo=1`. O "Enviar no WhatsApp" continua mandando o checklist normal.

---

## Correções na criação e exclusão de eventos (2026-11-24)

Aprovado pelo Pedro em 2026-11-24, a partir da auditoria e do redesign da criação de eventos. Branch `fix/erros-preco-exclusao`.

- **Erros sem perder o formulário (D4).** Criar orçamento e confirmar evento agora devolvem a mensagem na própria tela, com os campos já preenchidos. Antes, em produção, qualquer erro virava a página genérica do Next e o usuário perdia tudo.
- **Preço sem cardápio (D5).** O dimensionamento só roda para o Buffet Senhor Churrasco com cardápio. Antes, confirmar sem cardápio zerava o valor negociado. A regra "é Senhor Churrasco" ficou num lugar só (`src/lib/empresa-buffet.ts`).
- **Exclusão (D6).** Transacional e bloqueada depois de lista de compras ou Ordem de Ação enviada. Ver `docs/REGRAS_NEGOCIO.md` §6.
- **Hora do evento ao confirmar.** Com o servidor em São Paulo, a confirmação gravava a hora 3h adiantada (12:00 digitado virava 15:00). Agora grava o horário digitado, do mesmo jeito que a edição já fazia (`src/lib/data-evento.ts`). Eventos de produção criados pela confirmação de orçamento antes desta correção podem estar com +3h e precisam ser conferidos.

---

## Contrato do Senhor Churrasco a partir do contrato em Word (2026-11-24)

O contrato gerado pelo botão "Gerar Contrato" (commit `561cd0b`) parecia uma reserva: sem qualificação das partes, sem cláusulas, sem sinal definido, e com uma mensagem interna ("o total difere da soma") impressa para o cliente. O Pedro pediu para juntar o resumo do evento com o texto do contrato em Word que ele já usava, adaptado.

- O contrato em Word vira o corpo, preenchido com os dados do evento; o resumo vira o Anexo I.
- As regras aprovadas estão em `docs/REGRAS_NEGOCIO.md`, seção 21.
- Mudou em relação ao Word: rescisão (antes, 50% do contrato para o cliente e 50% de multa para o buffet; agora, 50% do sinal até 2 dias antes e devolução integral pelo buffet), sinal (10% → 25%), quebras (R$ 26/22/16 → R$ 28/24/16, como já estava no sistema), tempo de serviço (estava em branco; agora 4 horas, contadas do início do serviço) e a nova cláusula de remarcação.
- Antes de usar com clientes, vale a revisão de um advogado.

---

## WhatsApp: Baileys 7 e envio só com confirmação (2026-11-25)

**Problema.** Em 25/11 as mensagens chegavam ao destinatário como "Aguardando mensagem": o worker dizia `connected`, os envios ficavam no status 1 (pendente) sem confirmação e o log tinha vários "Bad MAC". Trocar a sessão do contato e reiniciar o worker não resolveu.

**Decisões (Pedro, 2026-11-25).** Branch `fix/whatsapp-worker-lid`.
- **Baileys 6.7.24 → 7.0.0-rc14** (fixada; é a tag `latest` do npm, ainda sem 7.x estável). A 6.x é a linha legada, sem o sistema de LID. O worker já era ESM, então a migração de módulo não pesou.
- **`getMessage`** passou a existir, com cache em memória das mensagens enviadas (1000, 24 h). Sem ele o reenvio pedido pelo destinatário falhava.
- **Envio só conta quando o servidor confirma** (status >= 2) em até 30 s (`WORKER_ACK_TIMEOUT_MS`). Sem confirmação o worker responde 504 e registra no log; o app já trata resposta de erro do worker como falha. Efeito colateral aceito: celular do destinatário desligado pode dar 504 mesmo com a mensagem chegando depois.
- **Número resolvido por `onWhatsApp`** antes de cada envio (cache de 1 h); número sem WhatsApp dá 422. A troca PN → LID é feita pelo próprio Baileys 7.
- **A sessão da v6 não serve na v7:** novo QR. Backup da sessão antes da troca: `~/baileys_auth-backup-20261125-v6.tgz` (modo 600) no Oracle.
- **Não usa mais `fetchLatestBaileysVersion`:** a versão do WhatsApp Web é a embutida na biblioteca (a documentação do Baileys desaconselha buscar a mais recente a cada conexão).

## PWA instalável (2026-12-22)

Branch `feat/pwa`. Uso principal: Chrome do iPhone; também Safari do iPhone e Chrome do Android. Só funciona por HTTPS (ou `localhost`).

- **Service worker:** Serwist na variante do Turbopack (`src/app/sw.ts`, servido em `/serwist/sw.js`). Desligado em `next dev`.
- **Nenhuma página fica em cache.** O HTML traz agenda, contratos e orçamentos; dado ausente é melhor que desatualizado. Só entram no cache `/_next/static`, `/icons` e a página `/offline`. Não usar o `defaultCache` do Serwist, que guarda páginas e API.
- **Atualização só no clique** em "Atualizar"; `reloadOnOnline` e `cacheOnNavigation` do Serwist ficam desligados.
- **Ícones:** `npm run icons` a partir de `public/brand/logo-senhor-churrasco.svg`. O retângulo preto de fundo do SVG dá lugar ao bordô `#702B2C`; o traço não muda. No maskable a logo fica em 65% da largura, para caber no recorte circular do Android.
- **`NEXT_PUBLIC_APP_URL`** é gravada no build. No deploy pelo `ender` ainda não é passada (domínio a definir).
- **Deploy:** `scripts/deploy-oracle.sh` passou a copiar o conteúdo de `public/`. O standalone já traz essa pasta, e a cópia antiga criava `public/public` (ícones com 404).

## Deploy do PWA no Oracle e HTTPS na tailnet (2026-12-24)

- **Deploy feito sem o `ender`** (fora do ar): `BUILD_NO_ORACLE=1 bash scripts/deploy-oracle.sh`, a partir do commit `97fcbd8` (`fix/deploy-sem-ender`, PR #22 = master + PWA), num git worktree `../anjos-deploy` (não mexe nas alterações não commitadas da pasta principal). O `.env` com a `DATABASE_URL` de produção foi copiado para o worktree.
- **Sem migração de banco.** Contagens iguais antes e depois (eventos=6, orcamentos=7, itens_evento_confirmados=51).
- **Rollback:** backup do bundle em `~/anjos-eventos-app-backup-20261224-120108.tgz` no Oracle; dump do banco em `backups-anjos-eventos/pre-deploy/pre-deploy-97fcbd8-20261224-115835.dump` (nesta máquina).
- **Verificado em `:3001`:** `/login`, `/icons/icon-192.png`, `/serwist/sw.js` e `/manifest.webmanifest` = 200. O script fez só a checagem mínima (sem `SMOKE_COMPLETO=1`).
- **HTTPS (aprovado pelo Pedro):** `sudo tailscale serve --bg --https=8444 http://127.0.0.1:3001`, em `https://oracle.lemur-tilapia.ts.net:8444`, **só na tailnet** (sem funnel). Sem `sudo` o comando é negado (o usuário `opc` não é operator do Tailscale; isso não foi alterado). As portas 443 (→5984) e 8443 (→18760) já eram usadas por outros serviços e não foram tocadas. É o que permite instalar o PWA e registrar o service worker no celular.
- **Desligar:** `sudo tailscale serve --https=8444 off`.
- **Pendente:** `NEXT_PUBLIC_APP_URL` continua sem ser passada no build (domínio ainda a definir).
