import { ESCOPOS } from "./escopos";
import { LIMITES } from "./limites";
import { DESCRICAO_REGRA_DISPONIBILIDADE } from "./disponibilidade";

/**
 * Especificação OpenAPI 3.1 da API de integração (fonte única: servida em
 * GET /api/integracao/v1/openapi.json e exportada para docs/api-integracao/).
 * operationIds são contrato: não renomear sem versão nova da API (/v2).
 * Todos os exemplos são fictícios.
 */
export const URL_BASE_PADRAO = "https://api.techstartsummit.com.br/api/integracao/v1";

const ref = (nome: string) => ({ $ref: `#/components/schemas/${nome}` });
const textoOuNulo = (descricao?: string, extra: Record<string, unknown> = {}) => ({
  type: ["string", "null"],
  ...(descricao ? { description: descricao } : {}),
  ...extra,
});
const numeroOuNulo = (descricao?: string) => ({ type: ["number", "null"], ...(descricao ? { description: descricao } : {}) });
const inteiroOuNulo = (descricao?: string) => ({ type: ["integer", "null"], ...(descricao ? { description: descricao } : {}) });

const DATA_HORA = { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}$", examples: ["2027-03-20T12:00"] };
const HORA = { type: ["string", "null"], pattern: "^([01]\\d|2[0-3]):[0-5]\\d$", examples: ["11:30"] };
const DATA = { type: "string", format: "date", examples: ["2027-03-20"] };

const erro = (descricao: string, exemplo: Record<string, unknown>) => ({
  description: descricao,
  content: { "application/json": { schema: ref("Erro"), example: { erro: exemplo } } },
});

const RESPOSTAS_COMUNS = {
  "401": erro("Token ausente, inválido, revogado ou expirado.", {
    codigo: "nao_autenticado",
    mensagem: "Token ausente, inválido, revogado ou expirado.",
  }),
  "403": erro("O token não tem o escopo exigido.", {
    codigo: "escopo_insuficiente",
    mensagem: "O token não tem permissão para esta operação.",
    detalhes: { escoposNecessarios: ["eventos:ler"] },
  }),
  "429": {
    ...erro("Limite de requisições atingido.", {
      codigo: "limite_requisicoes",
      mensagem: "Limite de 120 requisições por minuto atingido. Tente de novo em 12 s.",
    }),
    headers: { "Retry-After": { schema: { type: "integer" }, description: "Segundos até liberar." } },
  },
  "500": erro("Erro interno.", { codigo: "erro_interno", mensagem: "Erro interno. Repita com a mesma Idempotency-Key; ..." }),
};

const ERRO_422 = erro("Dados inválidos (corpo ou parâmetros).", {
  codigo: "validacao",
  mensagem: "Dados inválidos.",
  detalhes: [{ campo: "dataEvento", mensagem: "Use AAAA-MM-DDTHH:MM (horário de Curitiba, sem fuso)." }],
});

const seguranca = (...escopos: string[]) => [{ bearerAuth: escopos }];

const PARAM_IDEMPOTENCIA = {
  name: "Idempotency-Key",
  in: "header",
  required: true,
  description:
    "Obrigatório em todo POST. Gere um valor novo (ex.: UUID) por operação lógica e reutilize-o nas novas tentativas da MESMA operação. Repetir a chave com o mesmo corpo devolve a resposta original (cabeçalho Idempotent-Replayed: true) sem gravar de novo; com corpo diferente, 422. Respostas de erro não ficam guardadas.",
  schema: { type: "string", pattern: "^[A-Za-z0-9._:-]{8,100}$" },
  example: "4f6c2a7e-9b1d-4c1e-8a55-0d3f2b9e7c10",
};

const PARAM_EMPRESA = {
  name: "empresaId",
  in: "query",
  required: false,
  schema: { type: "integer", minimum: 1 },
  description: "Filtra por empresa (ids em GET /empresas).",
};

const RESPOSTAS_POST = {
  "400": erro("Idempotency-Key ausente/inválida ou corpo que não é JSON.", {
    codigo: "idempotency_key_ausente",
    mensagem: "Envie o cabeçalho Idempotency-Key (ex.: um UUID) em todo POST.",
  }),
  "409": {
    description:
      "Conflito: registro duplicado (`duplicado`, com o id existente), data indisponível (`data_indisponivel`) ou mesma Idempotency-Key ainda em processamento (`idempotencia_em_andamento`).",
    content: {
      "application/json": {
        schema: ref("Erro"),
        examples: {
          duplicado: {
            value: {
              erro: {
                codigo: "duplicado",
                mensagem: "Já existe evento deste cliente nesta empresa e neste dia.",
                detalhes: { eventoExistenteId: 1042, statusExistente: "orcado" },
              },
            },
          },
          dataIndisponivel: {
            value: {
              erro: {
                codigo: "data_indisponivel",
                mensagem: "Buffet Senhor Churrasco já tem evento confirmado em 2027-03-20.",
                detalhes: { eventosConfirmadosIds: [1007] },
              },
            },
          },
        },
      },
    },
  },
  "413": erro("Corpo maior que o limite.", { codigo: "json_invalido", mensagem: "Corpo maior que 64 KB." }),
  "422": ERRO_422,
};

const EXEMPLO_EVENTO = {
  id: 1042,
  empresa: { id: 1, nome: "Buffet Senhor Churrasco" },
  cliente: "Mariana Exemplo da Silva",
  contato: "Mariana",
  telefone: "+55 41 90000-0001",
  status: "orcado",
  dataEvento: "2027-03-20T12:00",
  tipoEvento: "Aniversário",
  enderecoEvento: "Rua Fictícia, 123 — Curitiba/PR",
  horarios: { chegadaEquipe: "09:30", aperitivo: "11:30", almoco: "12:30", encerramento: "16:00" },
  convidados: { adultos: 80, criancasAte5: 6, criancas5a10: 10, total: 96, fornecedores: 4 },
  cardapio: {
    entrada: null,
    carnes: "Picanha, Linguiça",
    acompanhamentos: "Arroz, Farofa",
    saladas: "Salada verde",
    bebidas: null,
    sobremesa: null,
  },
  financeiro: {
    precoPessoa: 89.9,
    precoCriancaMeia: 44.95,
    qtdGarcons: 4,
    valorGarcom: 230,
    taxaDeslocamento: 0,
    regiaoMetropolitanaCuritiba: false,
    valor: 8798.4,
    prazoPagamento: "2027-03-10",
  },
  observacoes: "Pedido recebido pelo Muse (exemplo).",
};

const EXEMPLO_ORCAMENTO = {
  id: 315,
  empresa: { id: 1, nome: "Buffet Senhor Churrasco" },
  clienteNome: "Mariana Exemplo da Silva",
  status: "Simulação",
  eventoId: null,
  convidados: { adultos: 80, criancasAte5: 6, criancas5a10: 10, total: 96 },
  financeiro: {
    precoPessoa: 89.9,
    usarPrecoFixoModelo: false,
    qtdGarcons: 4,
    valorGarcom: 230,
    regiaoMetropolitanaCuritiba: false,
    valorNegociado: null,
  },
  itens: [
    { preparoId: 12, preparoNome: "Picanha (exemplo)" },
    { preparoId: 31, preparoNome: "Arroz branco (exemplo)" },
  ],
};

export function especificacaoOpenApi(urlBase: string = process.env.INTEGRACAO_URL_PUBLICA || URL_BASE_PADRAO) {
  return {
    openapi: "3.1.0",
    info: {
      title: "Anjos Eventos — API de Integração",
      version: "1.0.0",
      summary: "Consulta de clientes, eventos, agenda, disponibilidade e orçamentos; criação de eventos e orçamentos.",
      description: [
        "API REST para sistemas externos (primeiro cliente: Muse). Reaproveita as regras do ERP Anjos Eventos.",
        "",
        "**Autenticação:** `Authorization: Bearer anj_<prefixo>_<segredo>`. Tokens têm escopos independentes de leitura e escrita, podem ser revogados e rotacionados.",
        "",
        "**Fluxo comercial preservado:** orçamentos nascem sempre em `Simulação`; aceitar, recusar e converter em evento continuam sendo feitos pela equipe na tela. Eventos são criados com o status enviado: `orcado` (pré-reserva, escopo `eventos:escrever`) ou `confirmado` (exige também `eventos:confirmar` e data livre). Nenhum contrato é gerado pela API.",
        "",
        `**Disponibilidade:** ${DESCRICAO_REGRA_DISPONIBILIDADE}`,
        "",
        "**Datas:** `dataEvento` é `AAAA-MM-DDTHH:MM` no horário de Curitiba (America/Sao_Paulo), sem fuso. Valores em reais (número com até 2 casas).",
        "",
        `**Limites:** ${LIMITES.requisicoesPorTokenPorMinuto} requisições/min por token, ${LIMITES.escritasPorTokenPorMinuto} escritas/min por token, ${LIMITES.requisicoesPorIpPorMinuto}/min por IP; corpo até ${LIMITES.tamanhoMaximoCorpoBytes / 1024} KB. Acima disso: 429 com Retry-After.`,
        "",
        "**Erros:** sempre `{ \"erro\": { \"codigo\", \"mensagem\", \"detalhes\"? } }`; decida pelo `codigo`, que é estável.",
      ].join("\n"),
    },
    servers: [{ url: urlBase }],
    security: [{ bearerAuth: [] }],
    tags: [
      { name: "Empresas" },
      { name: "Clientes" },
      { name: "Eventos" },
      { name: "Agenda" },
      { name: "Orçamentos" },
    ],
    paths: {
      "/empresas": {
        get: {
          operationId: "listarEmpresas",
          tags: ["Empresas"],
          summary: "Listar empresas do grupo",
          description: "Qualquer token válido. Os ids são usados em `empresaId` nas demais operações.",
          security: seguranca(),
          responses: {
            "200": {
              description: "Empresas.",
              content: {
                "application/json": {
                  schema: { type: "object", required: ["empresas"], properties: { empresas: { type: "array", items: ref("Empresa") } } },
                  example: {
                    empresas: [
                      { id: 1, nome: "Buffet Senhor Churrasco" },
                      { id: 2, nome: "Anjos Cerimonial" },
                      { id: 3, nome: "Em Plena Natureza Chácara de Eventos" },
                    ],
                  },
                },
              },
            },
            "401": RESPOSTAS_COMUNS["401"],
            "429": RESPOSTAS_COMUNS["429"],
          },
        },
      },
      "/clientes": {
        get: {
          operationId: "listarClientes",
          tags: ["Clientes"],
          summary: "Consultar clientes",
          description:
            "O ERP não tem cadastro próprio de clientes: cada cliente é o agrupamento, pelo nome normalizado (sem acento, minúsculo), dos nomes gravados em eventos e orçamentos. `chave` é derivada do nome, não é id de banco. Não há criação de cliente: ele passa a existir quando um evento ou orçamento é criado com o nome dele.",
          security: seguranca("clientes:ler"),
          parameters: [
            {
              name: "busca",
              in: "query",
              schema: { type: "string", minLength: 2, maxLength: 100 },
              description: "Parte do nome (sem diferenciar acento/maiúscula) ou, com 4+ dígitos, parte do telefone.",
              example: "mariana",
            },
            { name: "limite", in: "query", schema: { type: "integer", minimum: 1, maximum: 200, default: 50 } },
            { name: "offset", in: "query", schema: { type: "integer", minimum: 0, default: 0 } },
          ],
          responses: {
            "200": {
              description: "Clientes encontrados (ordem alfabética).",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["total", "clientes"],
                    properties: { total: { type: "integer" }, clientes: { type: "array", items: ref("Cliente") } },
                  },
                  example: {
                    total: 1,
                    clientes: [
                      {
                        chave: "mariana exemplo da silva",
                        nome: "Mariana Exemplo da Silva",
                        telefones: ["+55 41 90000-0001"],
                        contatos: ["Mariana"],
                        empresaIds: [1],
                        eventoIds: [1042],
                        orcamentoIds: [315],
                        ultimoEvento: null,
                        proximoEvento: "2027-03-20T12:00",
                      },
                    ],
                  },
                },
              },
            },
            "401": RESPOSTAS_COMUNS["401"],
            "403": RESPOSTAS_COMUNS["403"],
            "422": ERRO_422,
            "429": RESPOSTAS_COMUNS["429"],
          },
        },
      },
      "/eventos": {
        get: {
          operationId: "listarEventos",
          tags: ["Eventos"],
          summary: "Consultar eventos por período",
          security: seguranca("eventos:ler"),
          parameters: [
            { name: "de", in: "query", required: true, schema: DATA, description: "Primeiro dia (inclusive)." },
            {
              name: "ate",
              in: "query",
              required: true,
              schema: { ...DATA, examples: ["2027-03-31"] },
              description: "Último dia (inclusive). Máximo de 400 dias após `de`.",
            },
            PARAM_EMPRESA,
            {
              name: "status",
              in: "query",
              schema: { type: "string" },
              description: "Um ou mais, separados por vírgula: orcado, confirmado, realizado, cancelado.",
              example: "orcado,confirmado",
            },
            { name: "cliente", in: "query", schema: { type: "string", minLength: 2 }, description: "Parte do nome do cliente." },
            { name: "limite", in: "query", schema: { type: "integer", minimum: 1, maximum: 500, default: 100 } },
          ],
          responses: {
            "200": {
              description: "Eventos em ordem de data.",
              content: {
                "application/json": {
                  schema: { type: "object", required: ["eventos"], properties: { eventos: { type: "array", items: ref("Evento") } } },
                  example: { eventos: [EXEMPLO_EVENTO] },
                },
              },
            },
            "401": RESPOSTAS_COMUNS["401"],
            "403": RESPOSTAS_COMUNS["403"],
            "422": ERRO_422,
            "429": RESPOSTAS_COMUNS["429"],
          },
        },
        post: {
          operationId: "criarEvento",
          tags: ["Eventos"],
          summary: "Criar evento (pré-reserva ou confirmado)",
          description: [
            "Cria o evento com o `status` enviado no corpo:",
            "- `orcado`: pré-reserva/em negociação. Aparece na agenda e não bloqueia a data. Escopo `eventos:escrever`.",
            "- `confirmado`: exige também o escopo `eventos:confirmar` e a data livre para a empresa (senão 409 `data_indisponivel`). No Buffet Senhor Churrasco, `precoPessoa` é obrigatório e o evento entra nas automações da equipe (lembrete de 7 dias; Ordem de Ação quando houver equipe escalada).",
            "",
            "Valores do Buffet Senhor Churrasco são calculados pelas mesmas regras da confirmação de orçamento: preço da criança (meia, aplicado hoje às duas faixas de idade), garçons sugeridos (1 a cada 30 convidados, R$ 230 cada, se não enviados), taxa de deslocamento (R$ 250 com `regiaoMetropolitanaCuritiba`), equipe interna e valor total. Não envie `valor` para ele. Nas demais empresas, `valor` é o total negociado.",
            "",
            "Duplicidade: mesmo cliente (nome normalizado), mesma empresa e mesmo dia, com status diferente de cancelado → 409 `duplicado` com `eventoExistenteId`.",
            "",
            "A API não gera contrato nem altera eventos existentes.",
          ].join("\n"),
          security: seguranca("eventos:escrever"),
          parameters: [PARAM_IDEMPOTENCIA],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: ref("NovoEvento"),
                examples: {
                  preReservaChurrasco: {
                    summary: "Pré-reserva no Buffet Senhor Churrasco",
                    value: {
                      empresaId: 1,
                      cliente: "Mariana Exemplo da Silva",
                      status: "orcado",
                      dataEvento: "2027-03-20T12:00",
                      contato: "Mariana",
                      telefone: "+55 41 90000-0001",
                      tipoEvento: "Aniversário",
                      enderecoEvento: "Rua Fictícia, 123 — Curitiba/PR",
                      qtdAdultos: 80,
                      qtdCriancasAte5: 6,
                      qtdCriancas5a10: 10,
                      precoPessoa: 89.9,
                      observacoes: "Pedido recebido pelo Muse (exemplo).",
                    },
                  },
                  confirmadoChacara: {
                    summary: "Evento confirmado na chácara (exige eventos:confirmar)",
                    value: {
                      empresaId: 3,
                      cliente: "Carlos e Ana Exemplo",
                      status: "confirmado",
                      dataEvento: "2027-05-08T17:00",
                      telefone: "+55 41 90000-0002",
                      tipoEvento: "Casamento",
                      qtdAdultos: 120,
                      valor: 18500,
                      prazoPagamento: "2027-04-30",
                    },
                  },
                },
              },
            },
          },
          responses: {
            "201": {
              description: "Evento criado.",
              headers: {
                "Idempotent-Replayed": {
                  schema: { type: "string", enum: ["true"] },
                  description: "Presente quando a resposta é a repetição de uma requisição anterior com a mesma Idempotency-Key.",
                },
              },
              content: { "application/json": { schema: ref("Evento"), example: EXEMPLO_EVENTO } },
            },
            ...RESPOSTAS_POST,
            "401": RESPOSTAS_COMUNS["401"],
            "403": RESPOSTAS_COMUNS["403"],
            "429": RESPOSTAS_COMUNS["429"],
            "500": RESPOSTAS_COMUNS["500"],
          },
        },
      },
      "/eventos/{id}": {
        get: {
          operationId: "obterEvento",
          tags: ["Eventos"],
          summary: "Consultar um evento",
          security: seguranca("eventos:ler"),
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer", minimum: 1 }, example: 1042 }],
          responses: {
            "200": { description: "Evento.", content: { "application/json": { schema: ref("Evento"), example: EXEMPLO_EVENTO } } },
            "401": RESPOSTAS_COMUNS["401"],
            "403": RESPOSTAS_COMUNS["403"],
            "404": erro("Evento não encontrado.", { codigo: "nao_encontrado", mensagem: "Evento 1042 não encontrado." }),
            "422": ERRO_422,
            "429": RESPOSTAS_COMUNS["429"],
          },
        },
      },
      "/agenda": {
        get: {
          operationId: "obterAgenda",
          tags: ["Agenda"],
          summary: "Agenda unificada por dia",
          description: "Eventos das três empresas agrupados por dia. Cancelados ficam de fora, salvo `incluirCancelados=true`.",
          security: seguranca("agenda:ler"),
          parameters: [
            { name: "de", in: "query", required: true, schema: DATA },
            { name: "ate", in: "query", required: true, schema: { ...DATA, examples: ["2027-03-31"] }, description: "Máximo de 92 dias após `de`." },
            PARAM_EMPRESA,
            { name: "incluirCancelados", in: "query", schema: { type: "boolean", default: false } },
          ],
          responses: {
            "200": {
              description: "Agenda.",
              content: {
                "application/json": {
                  schema: ref("Agenda"),
                  example: {
                    de: "2027-03-01",
                    ate: "2027-03-31",
                    dias: [
                      {
                        data: "2027-03-20",
                        eventos: [
                          {
                            id: 1042,
                            empresa: { id: 1, nome: "Buffet Senhor Churrasco" },
                            cliente: "Mariana Exemplo da Silva",
                            status: "orcado",
                            dataEvento: "2027-03-20T12:00",
                            tipoEvento: "Aniversário",
                            convidadosTotal: 96,
                          },
                        ],
                      },
                    ],
                  },
                },
              },
            },
            "401": RESPOSTAS_COMUNS["401"],
            "403": RESPOSTAS_COMUNS["403"],
            "422": ERRO_422,
            "429": RESPOSTAS_COMUNS["429"],
          },
        },
      },
      "/disponibilidade": {
        get: {
          operationId: "consultarDisponibilidade",
          tags: ["Agenda"],
          summary: "Disponibilidade de uma data",
          description: DESCRICAO_REGRA_DISPONIBILIDADE,
          security: seguranca("agenda:ler"),
          parameters: [{ name: "data", in: "query", required: true, schema: DATA }, PARAM_EMPRESA],
          responses: {
            "200": {
              description: "Disponibilidade por empresa.",
              content: {
                "application/json": {
                  schema: ref("Disponibilidade"),
                  example: {
                    data: "2027-03-20",
                    regra: DESCRICAO_REGRA_DISPONIBILIDADE,
                    empresas: [
                      {
                        empresaId: 1,
                        empresaNome: "Buffet Senhor Churrasco",
                        disponivel: true,
                        eventosConfirmados: [],
                        eventosEmNegociacao: [
                          { id: 1042, cliente: "Mariana Exemplo da Silva", tipoEvento: "Aniversário", dataEvento: "2027-03-20T12:00" },
                        ],
                      },
                      {
                        empresaId: 3,
                        empresaNome: "Em Plena Natureza Chácara de Eventos",
                        disponivel: false,
                        eventosConfirmados: [
                          { id: 1007, cliente: "Família Exemplo", tipoEvento: "Casamento", dataEvento: "2027-03-20T17:00" },
                        ],
                        eventosEmNegociacao: [],
                      },
                    ],
                  },
                },
              },
            },
            "401": RESPOSTAS_COMUNS["401"],
            "403": RESPOSTAS_COMUNS["403"],
            "422": ERRO_422,
            "429": RESPOSTAS_COMUNS["429"],
          },
        },
      },
      "/orcamentos": {
        get: {
          operationId: "listarOrcamentos",
          tags: ["Orçamentos"],
          summary: "Consultar orçamentos",
          description: "Mais recentes primeiro. Custos e margens internas não são expostos.",
          security: seguranca("orcamentos:ler"),
          parameters: [
            { name: "status", in: "query", schema: { type: "string", enum: ["Simulação", "Enviado", "Aceito", "Recusado"] } },
            PARAM_EMPRESA,
            { name: "cliente", in: "query", schema: { type: "string", minLength: 2 }, description: "Parte do nome do cliente." },
            { name: "limite", in: "query", schema: { type: "integer", minimum: 1, maximum: 200, default: 50 } },
            { name: "offset", in: "query", schema: { type: "integer", minimum: 0, default: 0 } },
          ],
          responses: {
            "200": {
              description: "Orçamentos.",
              content: {
                "application/json": {
                  schema: { type: "object", required: ["orcamentos"], properties: { orcamentos: { type: "array", items: ref("Orcamento") } } },
                  example: { orcamentos: [EXEMPLO_ORCAMENTO] },
                },
              },
            },
            "401": RESPOSTAS_COMUNS["401"],
            "403": RESPOSTAS_COMUNS["403"],
            "422": ERRO_422,
            "429": RESPOSTAS_COMUNS["429"],
          },
        },
        post: {
          operationId: "criarOrcamento",
          tags: ["Orçamentos"],
          summary: "Criar orçamento (sempre em Simulação)",
          description: [
            "Mesmas regras da tela de novo orçamento:",
            "- Buffet Senhor Churrasco: `precoPessoa` obrigatório; `preparoIds` (cardápio) opcional; garçons sugeridos se não enviados.",
            "- Demais empresas: `valorNegociado` obrigatório (> 0); campos do Senhor Churrasco são recusados.",
            "",
            "O orçamento nasce em `Simulação`. Aceitar, recusar e converter em evento continuam na tela, por uma pessoa.",
            "",
            "Duplicidade: orçamento em Simulação idêntico (cliente, empresa, convidados, preço/valor e cardápio) → 409 `duplicado` com `orcamentoExistenteId`.",
          ].join("\n"),
          security: seguranca("orcamentos:escrever"),
          parameters: [PARAM_IDEMPOTENCIA],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: ref("NovoOrcamento"),
                examples: {
                  churrasco: {
                    summary: "Buffet Senhor Churrasco",
                    value: {
                      empresaId: 1,
                      clienteNome: "Mariana Exemplo da Silva",
                      qtdAdultos: 80,
                      qtdCriancasAte5: 6,
                      qtdCriancas5a10: 10,
                      precoPessoa: 89.9,
                      preparoIds: [12, 31],
                    },
                  },
                  cerimonial: {
                    summary: "Anjos Cerimonial",
                    value: { empresaId: 2, clienteNome: "Carlos e Ana Exemplo", qtdAdultos: 120, valorNegociado: 6500 },
                  },
                },
              },
            },
          },
          responses: {
            "201": {
              description: "Orçamento criado.",
              headers: {
                "Idempotent-Replayed": {
                  schema: { type: "string", enum: ["true"] },
                  description: "Presente quando a resposta é a repetição de uma requisição anterior com a mesma Idempotency-Key.",
                },
              },
              content: { "application/json": { schema: ref("Orcamento"), example: EXEMPLO_ORCAMENTO } },
            },
            ...RESPOSTAS_POST,
            "401": RESPOSTAS_COMUNS["401"],
            "403": RESPOSTAS_COMUNS["403"],
            "429": RESPOSTAS_COMUNS["429"],
            "500": RESPOSTAS_COMUNS["500"],
          },
        },
      },
      "/orcamentos/{id}": {
        get: {
          operationId: "obterOrcamento",
          tags: ["Orçamentos"],
          summary: "Consultar um orçamento",
          security: seguranca("orcamentos:ler"),
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer", minimum: 1 }, example: 315 }],
          responses: {
            "200": { description: "Orçamento.", content: { "application/json": { schema: ref("Orcamento"), example: EXEMPLO_ORCAMENTO } } },
            "401": RESPOSTAS_COMUNS["401"],
            "403": RESPOSTAS_COMUNS["403"],
            "404": erro("Orçamento não encontrado.", { codigo: "nao_encontrado", mensagem: "Orçamento 315 não encontrado." }),
            "422": ERRO_422,
            "429": RESPOSTAS_COMUNS["429"],
          },
        },
      },
    },
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "anj_<prefixo>_<segredo>",
          description: `Escopos disponíveis:\n${Object.entries(ESCOPOS)
            .map(([e, d]) => `- \`${e}\`: ${d}`)
            .join("\n")}`,
        },
      },
      schemas: {
        Erro: {
          type: "object",
          required: ["erro"],
          properties: {
            erro: {
              type: "object",
              required: ["codigo", "mensagem"],
              properties: {
                codigo: {
                  type: "string",
                  enum: [
                    "nao_autenticado",
                    "escopo_insuficiente",
                    "limite_requisicoes",
                    "json_invalido",
                    "validacao",
                    "nao_encontrado",
                    "duplicado",
                    "data_indisponivel",
                    "idempotency_key_ausente",
                    "idempotency_key_reutilizada",
                    "idempotencia_em_andamento",
                    "erro_interno",
                  ],
                },
                mensagem: { type: "string" },
                detalhes: {
                  oneOf: [
                    {
                      type: "array",
                      items: {
                        type: "object",
                        required: ["campo", "mensagem"],
                        properties: { campo: { type: "string" }, mensagem: { type: "string" } },
                      },
                    },
                    { type: "object" },
                  ],
                },
              },
            },
          },
        },
        Empresa: {
          type: "object",
          required: ["id", "nome"],
          properties: { id: { type: "integer" }, nome: { type: "string" } },
        },
        Cliente: {
          type: "object",
          required: ["chave", "nome", "telefones", "contatos", "empresaIds", "eventoIds", "orcamentoIds"],
          properties: {
            chave: { type: "string", description: "Nome normalizado; identificador derivado, não é id de banco." },
            nome: { type: "string", description: "Grafia mais recente do nome." },
            telefones: { type: "array", items: { type: "string" } },
            contatos: { type: "array", items: { type: "string" } },
            empresaIds: { type: "array", items: { type: "integer" } },
            eventoIds: { type: "array", items: { type: "integer" } },
            orcamentoIds: { type: "array", items: { type: "integer" } },
            ultimoEvento: textoOuNulo("Data/hora do último evento já ocorrido."),
            proximoEvento: textoOuNulo("Data/hora do próximo evento não cancelado."),
          },
        },
        Evento: {
          type: "object",
          required: ["id", "empresa", "cliente", "status", "dataEvento"],
          properties: {
            id: { type: "integer" },
            empresa: ref("Empresa"),
            cliente: { type: "string" },
            contato: textoOuNulo(),
            telefone: textoOuNulo(),
            status: { type: "string", enum: ["orcado", "confirmado", "realizado", "cancelado"] },
            dataEvento: { ...DATA_HORA, description: "Horário de Curitiba, sem fuso." },
            tipoEvento: textoOuNulo(),
            enderecoEvento: textoOuNulo(),
            horarios: {
              type: "object",
              properties: { chegadaEquipe: HORA, aperitivo: HORA, almoco: HORA, encerramento: HORA },
            },
            convidados: {
              type: "object",
              properties: {
                adultos: inteiroOuNulo(),
                criancasAte5: inteiroOuNulo(),
                criancas5a10: inteiroOuNulo(),
                total: { type: "integer" },
                fornecedores: inteiroOuNulo(),
              },
            },
            cardapio: {
              type: "object",
              properties: {
                entrada: textoOuNulo(),
                carnes: textoOuNulo(),
                acompanhamentos: textoOuNulo(),
                saladas: textoOuNulo(),
                bebidas: textoOuNulo(),
                sobremesa: textoOuNulo(),
              },
            },
            financeiro: {
              type: "object",
              properties: {
                precoPessoa: numeroOuNulo(),
                precoCriancaMeia: numeroOuNulo("Meia do preço por pessoa. O cálculo atual do ERP aplica a meia a todas as crianças (até 5 e de 5 a 10 anos)."),
                qtdGarcons: inteiroOuNulo(),
                valorGarcom: numeroOuNulo(),
                taxaDeslocamento: numeroOuNulo(),
                regiaoMetropolitanaCuritiba: { type: ["boolean", "null"] },
                valor: numeroOuNulo("Valor total do evento."),
                prazoPagamento: textoOuNulo(undefined, { format: "date" }),
              },
            },
            observacoes: textoOuNulo(),
          },
        },
        NovoEvento: {
          type: "object",
          additionalProperties: false,
          required: ["empresaId", "cliente", "status", "dataEvento", "qtdAdultos"],
          properties: {
            empresaId: { type: "integer", minimum: 1 },
            cliente: { type: "string", minLength: 1, maxLength: 200 },
            status: {
              type: "string",
              enum: ["orcado", "confirmado"],
              description: "`confirmado` exige o escopo eventos:confirmar e data livre.",
            },
            dataEvento: { ...DATA_HORA, description: "Horário de Curitiba, sem fuso." },
            contato: textoOuNulo(undefined, { maxLength: 200 }),
            telefone: textoOuNulo("Com DDD: 10 a 13 dígitos.", { maxLength: 30, examples: ["+55 41 90000-0001"] }),
            enderecoEvento: textoOuNulo(undefined, { maxLength: 300 }),
            tipoEvento: textoOuNulo(undefined, { maxLength: 100 }),
            horaChegadaEquipe: HORA,
            horaAperitivo: HORA,
            horaAlmoco: HORA,
            horaEncerramento: HORA,
            qtdAdultos: { type: "integer", minimum: 0, maximum: 5000 },
            qtdCriancasAte5: { type: "integer", minimum: 0, maximum: 5000, default: 0 },
            qtdCriancas5a10: { type: "integer", minimum: 0, maximum: 5000, default: 0 },
            qtdFornecedores: inteiroOuNulo(),
            precoPessoa: numeroOuNulo("Só Buffet Senhor Churrasco; obrigatório se status = confirmado."),
            qtdGarcons: inteiroOuNulo("Senhor Churrasco: padrão 1 a cada 30 convidados."),
            valorGarcom: numeroOuNulo("Só Buffet Senhor Churrasco; padrão R$ 230."),
            regiaoMetropolitanaCuritiba: {
              type: "boolean",
              default: false,
              description: "Só Buffet Senhor Churrasco: soma a taxa de deslocamento (R$ 250).",
            },
            valor: numeroOuNulo("Valor total negociado — só para empresas que não são o Buffet Senhor Churrasco."),
            qtdCopeiras: inteiroOuNulo(),
            prazoPagamento: textoOuNulo(undefined, { format: "date" }),
            cardapioEntrada: textoOuNulo(undefined, { maxLength: 1000 }),
            cardapioCarnes: textoOuNulo(undefined, { maxLength: 1000 }),
            cardapioAcompanhamentos: textoOuNulo(undefined, { maxLength: 1000 }),
            cardapioSaladas: textoOuNulo(undefined, { maxLength: 1000 }),
            cardapioBebidas: textoOuNulo(undefined, { maxLength: 1000 }),
            cardapioSobremesa: textoOuNulo(undefined, { maxLength: 1000 }),
            observacoes: textoOuNulo(undefined, { maxLength: 2000 }),
          },
        },
        Orcamento: {
          type: "object",
          required: ["id", "empresa", "status", "convidados", "financeiro", "itens"],
          properties: {
            id: { type: "integer" },
            empresa: ref("Empresa"),
            clienteNome: textoOuNulo(),
            status: { type: "string", enum: ["Simulação", "Enviado", "Aceito", "Recusado"] },
            eventoId: inteiroOuNulo("Evento gerado quando o orçamento foi aceito."),
            convidados: {
              type: "object",
              properties: {
                adultos: inteiroOuNulo(),
                criancasAte5: inteiroOuNulo(),
                criancas5a10: inteiroOuNulo(),
                total: { type: "integer" },
              },
            },
            financeiro: {
              type: "object",
              properties: {
                precoPessoa: numeroOuNulo(),
                usarPrecoFixoModelo: { type: "boolean" },
                qtdGarcons: inteiroOuNulo(),
                valorGarcom: numeroOuNulo(),
                regiaoMetropolitanaCuritiba: { type: ["boolean", "null"] },
                valorNegociado: numeroOuNulo(),
              },
            },
            itens: {
              type: "array",
              items: {
                type: "object",
                required: ["preparoId", "preparoNome"],
                properties: { preparoId: { type: "integer" }, preparoNome: { type: "string" } },
              },
            },
          },
        },
        NovoOrcamento: {
          type: "object",
          additionalProperties: false,
          required: ["empresaId", "clienteNome", "qtdAdultos"],
          properties: {
            empresaId: { type: "integer", minimum: 1 },
            clienteNome: { type: "string", minLength: 1, maxLength: 200 },
            qtdAdultos: { type: "integer", minimum: 0, maximum: 5000 },
            qtdCriancasAte5: { type: "integer", minimum: 0, maximum: 5000, default: 0 },
            qtdCriancas5a10: { type: "integer", minimum: 0, maximum: 5000, default: 0 },
            precoPessoa: numeroOuNulo("Obrigatório no Buffet Senhor Churrasco."),
            preparoIds: { type: "array", items: { type: "integer", minimum: 1 }, maxItems: 100, default: [] },
            usarPrecoFixoModelo: { type: "boolean", default: false },
            qtdGarcons: inteiroOuNulo("Padrão: 1 a cada 30 convidados."),
            valorGarcom: numeroOuNulo("Padrão: R$ 230."),
            regiaoMetropolitanaCuritiba: { type: "boolean", default: false },
            valorNegociado: numeroOuNulo("Obrigatório (> 0) para empresas que não são o Buffet Senhor Churrasco."),
          },
        },
        Agenda: {
          type: "object",
          required: ["de", "ate", "dias"],
          properties: {
            de: { type: "string", format: "date" },
            ate: { type: "string", format: "date" },
            dias: {
              type: "array",
              items: {
                type: "object",
                required: ["data", "eventos"],
                properties: {
                  data: { type: "string", format: "date" },
                  eventos: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        id: { type: "integer" },
                        empresa: ref("Empresa"),
                        cliente: { type: "string" },
                        status: { type: "string" },
                        dataEvento: DATA_HORA,
                        tipoEvento: textoOuNulo(),
                        convidadosTotal: { type: "integer" },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        Disponibilidade: {
          type: "object",
          required: ["data", "regra", "empresas"],
          properties: {
            data: { type: "string", format: "date" },
            regra: { type: "string" },
            empresas: {
              type: "array",
              items: {
                type: "object",
                required: ["empresaId", "empresaNome", "disponivel", "eventosConfirmados", "eventosEmNegociacao"],
                properties: {
                  empresaId: { type: "integer" },
                  empresaNome: { type: "string" },
                  disponivel: { type: "boolean" },
                  eventosConfirmados: { type: "array", items: ref("EventoResumo") },
                  eventosEmNegociacao: { type: "array", items: ref("EventoResumo") },
                },
              },
            },
          },
        },
        EventoResumo: {
          type: "object",
          properties: {
            id: { type: "integer" },
            cliente: { type: "string" },
            tipoEvento: textoOuNulo(),
            dataEvento: DATA_HORA,
          },
        },
      },
    },
  };
}
