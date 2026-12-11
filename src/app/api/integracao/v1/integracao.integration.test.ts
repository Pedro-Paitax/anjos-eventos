import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * API de integração ponta a ponta: route handlers reais + Postgres REAL e
 * DESCARTÁVEL (migrações até a 0017). Só roda com TEST_DATABASE_URL de um
 * banco cujo nome termina em "_teste" e igual a DATABASE_URL — apaga eventos,
 * orçamentos e tokens desse banco. Nunca aponte para desenvolvimento ou produção.
 */
const URL_TESTE = process.env.TEST_DATABASE_URL ?? "";
const seguro = /\/[^/?]*_teste(\?|$)/.test(URL_TESTE) && URL_TESTE === process.env.DATABASE_URL;

type Handler = (request: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;

describe.skipIf(!seguro)("API de integração — ponta a ponta", () => {
  let pool: typeof import("@/lib/db").pool;
  let rotas: {
    empresas: Handler;
    clientes: Handler;
    eventosGet: Handler;
    eventosPost: Handler;
    evento: Handler;
    agenda: Handler;
    disponibilidade: Handler;
    orcamentosGet: Handler;
    orcamentosPost: Handler;
    orcamento: Handler;
  };
  let tokens: Record<"leitor" | "escritor" | "confirmador" | "revogado" | "limite", string>;
  let tokenIds: Record<string, number>;
  let empresa: { churrasco: number; cerimonial: number; chacara: number };
  let preparoIds: number[];

  const URL = "http://localhost/api/integracao/v1";
  let contadorChave = 0;
  const novaChave = () => `teste-${Date.now()}-${++contadorChave}`;

  async function chamar(
    handler: Handler,
    opcoes: {
      caminho: string;
      token?: string;
      metodo?: string;
      corpo?: unknown;
      chave?: string | null;
      params?: Record<string, string>;
    }
  ) {
    const cabecalhos: Record<string, string> = { "x-forwarded-for": "203.0.113.10" };
    if (opcoes.token) cabecalhos.authorization = `Bearer ${opcoes.token}`;
    if (opcoes.corpo !== undefined) cabecalhos["content-type"] = "application/json";
    if (opcoes.chave) cabecalhos["idempotency-key"] = opcoes.chave;
    const r = await handler(
      new Request(`${URL}${opcoes.caminho}`, {
        method: opcoes.metodo ?? (opcoes.corpo !== undefined ? "POST" : "GET"),
        headers: cabecalhos,
        body: opcoes.corpo !== undefined ? JSON.stringify(opcoes.corpo) : undefined,
      }),
      { params: Promise.resolve(opcoes.params ?? {}) }
    );
    const texto = await r.text();
    return { status: r.status, corpo: JSON.parse(texto), texto, cabecalhos: r.headers };
  }

  const contar = async (tabela: string) => Number((await pool.query(`SELECT count(*) FROM ${tabela}`)).rows[0].count);

  beforeAll(async () => {
    pool = (await import("@/lib/db")).pool;
    await pool.query(
      `TRUNCATE integracao_auditoria, integracao_idempotencia, integracao_tokens, itens_evento_confirmados,
                itens_orcamento, orcamentos, eventos, preparos, empresas RESTART IDENTITY CASCADE`
    );
    const emp = await pool.query<{ id: number; nome: string }>(
      `INSERT INTO empresas (nome) VALUES ('Buffet Senhor Churrasco'), ('Anjos Cerimonial'),
         ('Em Plena Natureza Chácara de Eventos') RETURNING id, nome`
    );
    empresa = { churrasco: emp.rows[0].id, cerimonial: emp.rows[1].id, chacara: emp.rows[2].id };
    preparoIds = (
      await pool.query<{ id: number }>(
        `INSERT INTO preparos (nome_preparo, categoria, rendimento, unidade_rendimento, modo_preparo)
         VALUES ('Picanha (teste)', 'Carnes', 1000, 'G', '-'), ('Arroz (teste)', 'Guarnições', 1000, 'G', '-')
         RETURNING id`
      )
    ).rows.map((r) => r.id);

    const repo = await import("@/lib/integracao/tokens-repositorio");
    const criar = (nome: string, escopos: Parameters<typeof repo.criarToken>[1]["escopos"]) =>
      repo.criarToken(pool, { nome, sistema: "muse", escopos, expiraEm: null });
    const leitura = ["clientes:ler", "eventos:ler", "agenda:ler", "orcamentos:ler"] as const;
    const leitor = await criar("leitor", [...leitura]);
    const escritor = await criar("escritor", [...leitura, "eventos:escrever", "orcamentos:escrever"]);
    const confirmador = await criar("confirmador", ["eventos:escrever", "eventos:confirmar"]);
    const revogado = await criar("revogado", [...leitura]);
    const limite = await criar("limite", ["eventos:ler"]);
    await repo.revogarToken(pool, revogado.registro.id);
    tokens = {
      leitor: leitor.token,
      escritor: escritor.token,
      confirmador: confirmador.token,
      revogado: revogado.token,
      limite: limite.token,
    };
    tokenIds = { leitor: leitor.registro.id, escritor: escritor.registro.id };

    const eventos = await import("./eventos/route");
    const orcamentos = await import("./orcamentos/route");
    rotas = {
      empresas: (await import("./empresas/route")).GET as Handler,
      clientes: (await import("./clientes/route")).GET as Handler,
      eventosGet: eventos.GET as Handler,
      eventosPost: eventos.POST as Handler,
      evento: (await import("./eventos/[id]/route")).GET as Handler,
      agenda: (await import("./agenda/route")).GET as Handler,
      disponibilidade: (await import("./disponibilidade/route")).GET as Handler,
      orcamentosGet: orcamentos.GET as Handler,
      orcamentosPost: orcamentos.POST as Handler,
      orcamento: (await import("./orcamentos/[id]/route")).GET as Handler,
    };
  });

  afterAll(async () => {
    await pool?.end();
  });

  const eventoChurrasco = () => ({
    empresaId: empresa.churrasco,
    cliente: "Mariana Exemplo da Silva",
    status: "orcado",
    dataEvento: "2027-03-20T12:00",
    telefone: "+55 41 90000-0001",
    tipoEvento: "Aniversário",
    qtdAdultos: 80,
    qtdCriancasAte5: 6,
    qtdCriancas5a10: 10,
    precoPessoa: 89.9,
  });

  describe("autenticação, escopo e limite", () => {
    it("sem token, token malformado ou revogado: 401 e auditoria sem token_id", async () => {
      const antes = await contar("integracao_auditoria");
      for (const token of [undefined, "abc", tokens.revogado]) {
        const r = await chamar(rotas.empresas, { caminho: "/empresas", token });
        expect(r.status).toBe(401);
        expect(r.corpo.erro.codigo).toBe("nao_autenticado");
        expect(r.cabecalhos.get("www-authenticate")).toContain("Bearer");
      }
      expect(await contar("integracao_auditoria")).toBe(antes + 3);
      const ultima = await pool.query("SELECT token_id, status_http, detalhe FROM integracao_auditoria ORDER BY id DESC LIMIT 1");
      expect(ultima.rows[0]).toMatchObject({ token_id: null, status_http: 401, detalhe: { motivo: "revogado" } });
    });

    it("token só de leitura não escreve (403) e nada é gravado", async () => {
      const r = await chamar(rotas.eventosPost, { caminho: "/eventos", token: tokens.leitor, corpo: eventoChurrasco(), chave: novaChave() });
      expect(r.status).toBe(403);
      expect(r.corpo.erro.detalhes.escoposNecessarios).toEqual(["eventos:escrever"]);
      expect(await contar("eventos")).toBe(0);
    });

    it("token de escrita sem leitura não lê (403)", async () => {
      const r = await chamar(rotas.eventosGet, { caminho: "/eventos?de=2027-01-01&ate=2027-12-31", token: tokens.confirmador });
      expect(r.status).toBe(403);
    });

    it("limite por token: 429 com Retry-After", async () => {
      let ultimo = 0;
      let retry: string | null = null;
      for (let i = 0; i < 121; i++) {
        const r = await chamar(rotas.evento, { caminho: "/eventos/999999", token: tokens.limite, params: { id: "999999" } });
        ultimo = r.status;
        retry = r.cabecalhos.get("retry-after");
      }
      expect(ultimo).toBe(429);
      expect(Number(retry)).toBeGreaterThan(0);
    });
  });

  describe("eventos", () => {
    let eventoId: number;
    let textoCriacao: string;
    const chave = novaChave();

    it("GET /empresas com qualquer token", async () => {
      const r = await chamar(rotas.empresas, { caminho: "/empresas", token: tokens.leitor });
      expect(r.status).toBe(200);
      expect(r.corpo.empresas).toHaveLength(3);
    });

    it("POST sem Idempotency-Key: 400", async () => {
      const r = await chamar(rotas.eventosPost, { caminho: "/eventos", token: tokens.escritor, corpo: eventoChurrasco(), chave: null });
      expect(r.status).toBe(400);
      expect(r.corpo.erro.codigo).toBe("idempotency_key_ausente");
    });

    it("validação: 422 com os campos", async () => {
      const r = await chamar(rotas.eventosPost, {
        caminho: "/eventos",
        token: tokens.escritor,
        corpo: { ...eventoChurrasco(), dataEvento: "20/03/2027", campoInventado: 1 },
        chave: novaChave(),
      });
      expect(r.status).toBe(422);
      const campos = r.corpo.erro.detalhes.map((d: { campo: string }) => d.campo);
      expect(campos).toEqual(expect.arrayContaining(["dataEvento", "(corpo)"]));
    });

    it("cria pré-reserva (orcado) com o preço calculado pelo motor do ERP", async () => {
      const r = await chamar(rotas.eventosPost, { caminho: "/eventos", token: tokens.escritor, corpo: eventoChurrasco(), chave });
      expect(r.status).toBe(201);
      eventoId = r.corpo.id;
      textoCriacao = r.texto;
      expect(r.corpo).toMatchObject({
        status: "orcado",
        dataEvento: "2027-03-20T12:00",
        cliente: "Mariana Exemplo da Silva",
        convidados: { total: 96 },
        financeiro: { precoPessoa: 89.9, precoCriancaMeia: 44.95, qtdGarcons: 4, valorGarcom: 230 },
      });
      const linha = await pool.query(
        "SELECT qtd_churrasqueiros, custo_copeira_total::float8 AS copeira, to_char(data_evento, 'YYYY-MM-DD HH24:MI') AS data FROM eventos WHERE id = $1",
        [eventoId]
      );
      expect(linha.rows[0]).toEqual({ qtd_churrasqueiros: 1, copeira: 500, data: "2027-03-20 12:00" });
    });

    it("repetir a mesma chave e corpo devolve a resposta original, sem gravar de novo", async () => {
      const r = await chamar(rotas.eventosPost, { caminho: "/eventos", token: tokens.escritor, corpo: eventoChurrasco(), chave });
      expect(r.status).toBe(201);
      expect(r.corpo.id).toBe(eventoId);
      expect(r.texto).toBe(textoCriacao);
      expect(r.cabecalhos.get("idempotent-replayed")).toBe("true");
      expect(await contar("eventos")).toBe(1);
    });

    it("mesma chave com corpo diferente: 422", async () => {
      const r = await chamar(rotas.eventosPost, {
        caminho: "/eventos",
        token: tokens.escritor,
        corpo: { ...eventoChurrasco(), qtdAdultos: 81 },
        chave,
      });
      expect(r.status).toBe(422);
      expect(r.corpo.erro.codigo).toBe("idempotency_key_reutilizada");
    });

    it("chave nova, mesmo cliente/empresa/dia (acento e caixa diferentes): 409 duplicado com o id", async () => {
      const r = await chamar(rotas.eventosPost, {
        caminho: "/eventos",
        token: tokens.escritor,
        corpo: { ...eventoChurrasco(), cliente: "  MARIANA exemplo  da sílva " },
        chave: novaChave(),
      });
      expect(r.status).toBe(409);
      expect(r.corpo.erro).toMatchObject({ codigo: "duplicado", detalhes: { eventoExistenteId: eventoId } });
      expect(await contar("eventos")).toBe(1);
    });

    it("confirmado exige o escopo eventos:confirmar", async () => {
      const r = await chamar(rotas.eventosPost, {
        caminho: "/eventos",
        token: tokens.escritor,
        corpo: { ...eventoChurrasco(), cliente: "Outro Cliente", status: "confirmado" },
        chave: novaChave(),
      });
      expect(r.status).toBe(403);
      expect(r.corpo.erro.detalhes.escoposNecessarios).toEqual(["eventos:confirmar"]);
    });

    it("confirmado com data livre: 201; segundo confirmado no mesmo dia e empresa: 409 data_indisponivel", async () => {
      const base = { empresaId: empresa.chacara, status: "confirmado", dataEvento: "2027-03-20T17:00", qtdAdultos: 120, valor: 18500 };
      const r1 = await chamar(rotas.eventosPost, {
        caminho: "/eventos",
        token: tokens.confirmador,
        corpo: { ...base, cliente: "Carlos e Ana Exemplo" },
        chave: novaChave(),
      });
      expect(r1.status).toBe(201);
      expect(r1.corpo.financeiro.valor).toBe(18500);
      const r2 = await chamar(rotas.eventosPost, {
        caminho: "/eventos",
        token: tokens.confirmador,
        corpo: { ...base, cliente: "Família Exemplo", dataEvento: "2027-03-20T10:00" },
        chave: novaChave(),
      });
      expect(r2.status).toBe(409);
      expect(r2.corpo.erro).toMatchObject({ codigo: "data_indisponivel", detalhes: { eventosConfirmadosIds: [r1.corpo.id] } });
    });

    it("dois confirmados simultâneos para a mesma empresa e dia: só um entra", async () => {
      const corpo = (cliente: string) => ({
        empresaId: empresa.cerimonial,
        status: "confirmado",
        dataEvento: "2027-04-10T18:00",
        qtdAdultos: 50,
        valor: 4000,
        cliente,
      });
      const [a, b] = await Promise.all([
        chamar(rotas.eventosPost, { caminho: "/eventos", token: tokens.confirmador, corpo: corpo("Cliente A"), chave: novaChave() }),
        chamar(rotas.eventosPost, { caminho: "/eventos", token: tokens.confirmador, corpo: corpo("Cliente B"), chave: novaChave() }),
      ]);
      expect([a.status, b.status].sort()).toEqual([201, 409]);
    });

    it("regras por empresa: Senhor Churrasco recusa valor; chácara recusa precoPessoa", async () => {
      const r1 = await chamar(rotas.eventosPost, {
        caminho: "/eventos",
        token: tokens.escritor,
        corpo: { ...eventoChurrasco(), cliente: "Cliente Valor", valor: 1000 },
        chave: novaChave(),
      });
      expect(r1.status).toBe(422);
      const r2 = await chamar(rotas.eventosPost, {
        caminho: "/eventos",
        token: tokens.escritor,
        corpo: { ...eventoChurrasco(), empresaId: empresa.chacara, cliente: "Cliente Preço" },
        chave: novaChave(),
      });
      expect(r2.status).toBe(422);
      expect(r2.corpo.erro.detalhes.map((d: { campo: string }) => d.campo)).toContain("precoPessoa");
    });

    it("consulta: lista, detalhe, 404 e id inválido", async () => {
      const lista = await chamar(rotas.eventosGet, {
        caminho: "/eventos?de=2027-03-01&ate=2027-03-31&status=orcado,confirmado",
        token: tokens.leitor,
      });
      expect(lista.status).toBe(200);
      expect(lista.corpo.eventos.map((e: { id: number }) => e.id)).toContain(eventoId);
      expect(JSON.stringify(lista.corpo)).not.toMatch(/custo|chave_?pix|caminho/i);

      const um = await chamar(rotas.evento, { caminho: `/eventos/${eventoId}`, token: tokens.leitor, params: { id: String(eventoId) } });
      expect(um.status).toBe(200);
      expect(um.corpo.id).toBe(eventoId);

      expect((await chamar(rotas.evento, { caminho: "/eventos/999999", token: tokens.leitor, params: { id: "999999" } })).status).toBe(404);
      expect((await chamar(rotas.evento, { caminho: "/eventos/abc", token: tokens.leitor, params: { id: "abc" } })).status).toBe(422);
    });

    it("agenda e disponibilidade seguem a regra: confirmado bloqueia, orçado não", async () => {
      const agenda = await chamar(rotas.agenda, { caminho: "/agenda?de=2027-03-01&ate=2027-03-31", token: tokens.leitor });
      expect(agenda.status).toBe(200);
      expect(agenda.corpo.dias).toHaveLength(1);
      expect(agenda.corpo.dias[0].data).toBe("2027-03-20");
      expect(agenda.corpo.dias[0].eventos).toHaveLength(2);

      const disp = await chamar(rotas.disponibilidade, { caminho: "/disponibilidade?data=2027-03-20", token: tokens.leitor });
      expect(disp.status).toBe(200);
      const porEmpresa = Object.fromEntries(
        disp.corpo.empresas.map((e: { empresaId: number; disponivel: boolean }) => [e.empresaId, e.disponivel])
      );
      expect(porEmpresa).toEqual({ [empresa.churrasco]: true, [empresa.cerimonial]: true, [empresa.chacara]: false });
      const churrasco = disp.corpo.empresas.find((e: { empresaId: number }) => e.empresaId === empresa.churrasco);
      expect(churrasco.eventosEmNegociacao.map((e: { id: number }) => e.id)).toEqual([eventoId]);
    });
  });

  describe("orçamentos", () => {
    let orcamentoChurrascoId: number;
    let orcamentoGenericoId: number;

    it("Senhor Churrasco: cria em Simulação, com cardápio e garçons sugeridos", async () => {
      const r = await chamar(rotas.orcamentosPost, {
        caminho: "/orcamentos",
        token: tokens.escritor,
        corpo: {
          empresaId: empresa.churrasco,
          clienteNome: "Mariana Exemplo da Silva",
          qtdAdultos: 80,
          qtdCriancasAte5: 6,
          qtdCriancas5a10: 10,
          precoPessoa: 89.9,
          preparoIds: [preparoIds[1], preparoIds[0], preparoIds[0]],
        },
        chave: novaChave(),
      });
      expect(r.status).toBe(201);
      orcamentoChurrascoId = r.corpo.id;
      expect(r.corpo).toMatchObject({
        status: "Simulação",
        eventoId: null,
        convidados: { total: 96 },
        financeiro: { precoPessoa: 89.9, qtdGarcons: 4, valorGarcom: 230, valorNegociado: null },
      });
      expect(r.corpo.itens).toHaveLength(2);
    });

    it("orçamento idêntico em Simulação: 409 com o id existente", async () => {
      const r = await chamar(rotas.orcamentosPost, {
        caminho: "/orcamentos",
        token: tokens.escritor,
        corpo: {
          empresaId: empresa.churrasco,
          clienteNome: "mariana exemplo da silva",
          qtdAdultos: 80,
          qtdCriancasAte5: 6,
          qtdCriancas5a10: 10,
          precoPessoa: 89.9,
          preparoIds: [preparoIds[0], preparoIds[1]],
        },
        chave: novaChave(),
      });
      expect(r.status).toBe(409);
      expect(r.corpo.erro.detalhes.orcamentoExistenteId).toBe(orcamentoChurrascoId);
    });

    it("validações da tela: preço obrigatório no churrasco, valor negociado nas outras, preparo inexistente", async () => {
      const base = { clienteNome: "Cliente Validação", qtdAdultos: 10 };
      const semPreco = await chamar(rotas.orcamentosPost, {
        caminho: "/orcamentos",
        token: tokens.escritor,
        corpo: { ...base, empresaId: empresa.churrasco },
        chave: novaChave(),
      });
      expect(semPreco.status).toBe(422);
      const semValor = await chamar(rotas.orcamentosPost, {
        caminho: "/orcamentos",
        token: tokens.escritor,
        corpo: { ...base, empresaId: empresa.cerimonial, precoPessoa: 10 },
        chave: novaChave(),
      });
      expect(semValor.corpo.erro.detalhes.map((d: { campo: string }) => d.campo).sort()).toEqual(["precoPessoa", "valorNegociado"]);
      const preparoFalso = await chamar(rotas.orcamentosPost, {
        caminho: "/orcamentos",
        token: tokens.escritor,
        corpo: { ...base, empresaId: empresa.churrasco, precoPessoa: 80, preparoIds: [999999] },
        chave: novaChave(),
      });
      expect(preparoFalso.status).toBe(422);
    });

    it("fluxo comercial preservado: orçamento da API só vira evento pela confirmação humana", async () => {
      const r = await chamar(rotas.orcamentosPost, {
        caminho: "/orcamentos",
        token: tokens.escritor,
        corpo: { empresaId: empresa.cerimonial, clienteNome: "Carlos e Ana Exemplo", qtdAdultos: 120, valorNegociado: 6500 },
        chave: novaChave(),
      });
      expect(r.status).toBe(201);
      orcamentoGenericoId = r.corpo.id;
      expect(r.corpo.status).toBe("Simulação");

      // Passo 3 feito por uma pessoa (mesma função da tela /orcamentos/[id]).
      const { aprovarEConfirmarEvento } = await import("@/lib/orcamentos");
      const eventoId = await aprovarEConfirmarEvento(orcamentoGenericoId, {
        contato: null,
        telefone: null,
        enderecoEvento: null,
        dataEvento: "2027-06-12T19:00",
        tipoEvento: "Casamento",
        horaChegadaEquipe: null,
        horaAperitivo: null,
        horaAlmoco: null,
        horaEncerramento: null,
        qtdFornecedores: null,
        qtdGarcons: null,
        qtdCopeiras: null,
        valor: 6500,
        prazoPagamento: null,
        chavePix: null,
        caminhoContrato: null,
        observacoes: null,
      });
      expect(typeof eventoId).toBe("number");
      const depois = await chamar(rotas.orcamento, {
        caminho: `/orcamentos/${orcamentoGenericoId}`,
        token: tokens.leitor,
        params: { id: String(orcamentoGenericoId) },
      });
      expect(depois.corpo).toMatchObject({ status: "Aceito", eventoId });
    });

    it("consulta: lista por status e detalhe", async () => {
      const lista = await chamar(rotas.orcamentosGet, { caminho: "/orcamentos?status=Simulação", token: tokens.leitor });
      expect(lista.status).toBe(200);
      expect(lista.corpo.orcamentos.map((o: { id: number }) => o.id)).toEqual([orcamentoChurrascoId]);
      expect((await chamar(rotas.orcamento, { caminho: "/orcamentos/999999", token: tokens.leitor, params: { id: "999999" } })).status).toBe(404);
    });
  });

  describe("clientes, auditoria e rotação", () => {
    it("clientes agregam eventos e orçamentos pelo nome normalizado; busca por telefone", async () => {
      const r = await chamar(rotas.clientes, { caminho: "/clientes?busca=MARIANA", token: tokens.leitor });
      expect(r.status).toBe(200);
      expect(r.corpo.total).toBe(1);
      expect(r.corpo.clientes[0]).toMatchObject({
        nome: "Mariana Exemplo da Silva",
        telefones: ["+55 41 90000-0001"],
        proximoEvento: "2027-03-20T12:00",
      });
      expect(r.corpo.clientes[0].eventoIds).toHaveLength(1);
      expect(r.corpo.clientes[0].orcamentoIds).toHaveLength(1);

      const porTelefone = await chamar(rotas.clientes, { caminho: "/clientes?busca=900000001", token: tokens.leitor });
      expect(porTelefone.corpo.clientes.map((c: { nome: string }) => c.nome)).toEqual(["Mariana Exemplo da Silva"]);
    });

    it("auditoria registra escrita com corpo e recurso, e nunca o token", async () => {
      const { rows } = await pool.query(
        `SELECT metodo, operation_id, status_http, recurso_tipo, recurso_id, idempotency_key, detalhe, ip
           FROM integracao_auditoria WHERE token_id = $1 AND status_http = 201 AND operation_id = 'criarEvento'`,
        [tokenIds.escritor]
      );
      expect(rows.length).toBeGreaterThanOrEqual(2); // criação + repetição idempotente
      expect(rows[0]).toMatchObject({ metodo: "POST", recurso_tipo: "evento", ip: "203.0.113.10" });
      expect(rows[0].detalhe.corpo.cliente).toBe("Mariana Exemplo da Silva");
      const vazou = await pool.query("SELECT count(*) FROM integracao_auditoria WHERE detalhe::text ~ 'anj_[0-9a-f]{12}_'");
      expect(Number(vazou.rows[0].count)).toBe(0);
      const hashes = await pool.query("SELECT count(*) FROM integracao_tokens WHERE hash_segredo LIKE 'anj_%'");
      expect(Number(hashes.rows[0].count)).toBe(0);
    });

    it("rotação: token novo funciona; o antigo deixa de valer ao fim da convivência", async () => {
      const repo = await import("@/lib/integracao/tokens-repositorio");
      const r = await repo.rotacionarToken(pool, tokenIds.leitor, 0);
      if ("erro" in r) throw new Error(r.erro);
      expect(r.anterior.substituidoPor).toBe(r.registro.id);
      expect(r.registro.escopos).toEqual(["clientes:ler", "eventos:ler", "agenda:ler", "orcamentos:ler"]);
      expect((await chamar(rotas.empresas, { caminho: "/empresas", token: tokens.leitor })).status).toBe(401);
      expect((await chamar(rotas.empresas, { caminho: "/empresas", token: r.token })).status).toBe(200);
    });
  });
});
