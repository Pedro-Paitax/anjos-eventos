import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { extrairPrefixo, gerarToken, hashConfere, hashToken, lerBearer } from "./token-formato";
import { ESCOPOS, validarEscopos } from "./escopos";
import { avaliarDisponibilidade } from "./disponibilidade";
import { esquemaNovoEvento, esquemaNovoOrcamento, consultaAgenda, consultaEventos } from "./validacao";
import { hashCorpo, jsonCanonico } from "./idempotencia";
import { especificacaoOpenApi } from "./openapi";
import { bloquearNaBorda } from "./borda";
import { montarEventoIntegracao, validarRegrasEvento, validarRegrasOrcamento } from "./escrita";

describe("formato do token", () => {
  it("gera anj_<12 hex>_<43 base64url>, com hash que confere", () => {
    const t = gerarToken();
    expect(t.token).toMatch(/^anj_[0-9a-f]{12}_[A-Za-z0-9_-]{43}$/);
    expect(extrairPrefixo(t.token)).toBe(t.prefixo);
    expect(t.hash).toBe(hashToken(t.token));
    expect(hashConfere(t.token, t.hash)).toBe(true);
    expect(hashConfere(`${t.token.slice(0, -1)}x`, t.hash)).toBe(false);
  });

  it("dois tokens nunca se repetem", () => {
    expect(gerarToken().token).not.toBe(gerarToken().token);
  });

  it("recusa formatos fora do padrão", () => {
    expect(extrairPrefixo("anj_xyz_abc")).toBeNull();
    expect(extrairPrefixo("")).toBeNull();
  });

  it("lê só cabeçalho Bearer", () => {
    expect(lerBearer("Bearer abc")).toBe("abc");
    expect(lerBearer("bearer   abc  ")).toBe("abc");
    expect(lerBearer("Basic abc")).toBeNull();
    expect(lerBearer(null)).toBeNull();
  });
});

describe("escopos", () => {
  it("separa válidos e inválidos, sem repetir", () => {
    expect(validarEscopos(["eventos:ler", " eventos:ler", "admin", ""])).toEqual({
      validos: ["eventos:ler"],
      invalidos: ["admin"],
    });
  });

  it("leitura e escrita são escopos distintos", () => {
    expect(Object.keys(ESCOPOS)).toEqual(
      expect.arrayContaining(["eventos:ler", "eventos:escrever", "eventos:confirmar", "orcamentos:ler", "orcamentos:escrever"])
    );
  });
});

describe("disponibilidade", () => {
  const empresas = [
    { id: 1, nome: "Buffet Senhor Churrasco" },
    { id: 3, nome: "Em Plena Natureza Chácara de Eventos" },
  ];
  const ev = (id: number, empresaId: number, status: string) => ({
    id,
    empresaId,
    status,
    cliente: `Cliente ${id}`,
    tipoEvento: null,
    dataEvento: "2027-03-20T12:00",
  });

  it("confirmado da mesma empresa bloqueia; orçado não bloqueia; outra empresa não interfere", () => {
    const r = avaliarDisponibilidade(empresas, [ev(1, 3, "confirmado"), ev(2, 1, "orcado")]);
    const [churrasco, chacara] = r.empresas;
    expect(churrasco.disponivel).toBe(true);
    expect(churrasco.eventosEmNegociacao.map((e) => e.id)).toEqual([2]);
    expect(chacara.disponivel).toBe(false);
    expect(chacara.eventosConfirmados.map((e) => e.id)).toEqual([1]);
  });

  it("dia vazio: tudo disponível", () => {
    expect(avaliarDisponibilidade(empresas, []).empresas.every((e) => e.disponivel)).toBe(true);
  });
});

describe("validação de entrada", () => {
  const eventoBase = {
    empresaId: 1,
    cliente: "  Mariana Exemplo ",
    status: "orcado",
    dataEvento: "2027-03-20T12:00",
    qtdAdultos: 80,
  };

  it("aceita o mínimo e aplica padrões", () => {
    const r = esquemaNovoEvento.parse(eventoBase);
    expect(r.cliente).toBe("Mariana Exemplo");
    expect(r.qtdCriancasAte5).toBe(0);
    expect(r.regiaoMetropolitanaCuritiba).toBe(false);
    expect(r.telefone).toBeNull();
  });

  it.each([
    ["data inexistente", { dataEvento: "2027-02-30T12:00" }],
    ["data com fuso", { dataEvento: "2027-03-20T12:00:00Z" }],
    ["status desconhecido", { status: "aceito" }],
    ["sem convidados", { qtdAdultos: 0 }],
    ["campo desconhecido", { chavePix: "x" }],
    ["telefone curto", { telefone: "9999" }],
    ["preço com 3 casas", { precoPessoa: 10.123 }],
    ["hora inválida", { horaAlmoco: "25:00" }],
  ])("recusa %s", (_nome, extra) => {
    expect(esquemaNovoEvento.safeParse({ ...eventoBase, ...extra }).success).toBe(false);
  });

  it("orçamento: lista de preparos opcional, padrão vazio", () => {
    const r = esquemaNovoOrcamento.parse({ empresaId: 2, clienteNome: "Ana", qtdAdultos: 10, valorNegociado: 500 });
    expect(r.preparoIds).toEqual([]);
  });

  it("consultas: intervalo invertido ou longo demais é recusado", () => {
    expect(consultaEventos.safeParse({ de: "2027-03-10", ate: "2027-03-01" }).success).toBe(false);
    expect(consultaAgenda.safeParse({ de: "2027-01-01", ate: "2027-06-01" }).success).toBe(false);
    expect(consultaAgenda.safeParse({ de: "2027-01-01", ate: "2027-01-31" }).success).toBe(true);
    expect(consultaEventos.parse({ de: "2027-01-01", ate: "2027-01-31", status: "orcado,confirmado" }).status).toEqual([
      "orcado",
      "confirmado",
    ]);
  });
});

describe("regras de escrita (mesmas da tela)", () => {
  const evento = (extra: object) =>
    esquemaNovoEvento.parse({ empresaId: 1, cliente: "X", status: "orcado", dataEvento: "2027-03-20T12:00", qtdAdultos: 80, ...extra });

  it("Senhor Churrasco: valor total não é aceito (é calculado); confirmado exige preço", () => {
    expect(validarRegrasEvento(evento({ valor: 100 }), true).map((p) => p.campo)).toEqual(["valor"]);
    expect(validarRegrasEvento(evento({ status: "confirmado" }), true).map((p) => p.campo)).toEqual(["precoPessoa"]);
    expect(validarRegrasEvento(evento({ status: "orcado" }), true)).toEqual([]);
  });

  it("outras empresas: campos do Senhor Churrasco são recusados", () => {
    expect(validarRegrasEvento(evento({ precoPessoa: 50, regiaoMetropolitanaCuritiba: true }), false).map((p) => p.campo)).toEqual([
      "precoPessoa",
      "regiaoMetropolitanaCuritiba",
    ]);
  });

  it("evento do Senhor Churrasco usa o motor da conversão do orçamento", () => {
    const v = montarEventoIntegracao(
      evento({ qtdCriancasAte5: 6, qtdCriancas5a10: 10, precoPessoa: 89.9, regiaoMetropolitanaCuritiba: true }),
      true
    );
    expect(v.status).toBe("orcado");
    expect(v.precoCriancaMeia).toBe("44.95");
    expect(v.qtdGarcons).toBe(4); // 96 convidados / 30
    expect(v.taxaDeslocamento).toBe("250");
    expect(v.qtdChurrasqueiros).toBe(1);
    expect(v.custoCopeiraTotal).toBe("500"); // 2 copeiras x 250
    // Motor atual (calcularPrecificacaoParaEvento): toda criança paga meia — inclusive até 5 anos.
    // Conflito com o contrato já registrado em docs/REGRAS_NEGOCIO.md §21; a API não muda a regra.
    // 89,90 x 80 adultos + 44,95 x 16 crianças + 4 garçons x 230 + 250 de deslocamento
    expect(Number(v.valor)).toBeCloseTo(89.9 * 80 + 44.95 * 16 + 4 * 230 + 250, 2);
    expect(v.dataEvento.toISOString()).toBe("2027-03-20T12:00:00.000Z");
  });

  it("Senhor Churrasco sem preço (pré-reserva): grava sem valor", () => {
    expect(montarEventoIntegracao(evento({}), true).valor).toBeNull();
  });

  it("orçamento: mesmas exigências da tela", () => {
    const o = (extra: object) => esquemaNovoOrcamento.parse({ empresaId: 1, clienteNome: "X", qtdAdultos: 10, ...extra });
    expect(validarRegrasOrcamento(o({}), true).map((p) => p.campo)).toEqual(["precoPessoa"]);
    expect(validarRegrasOrcamento(o({ precoPessoa: 80 }), true)).toEqual([]);
    expect(validarRegrasOrcamento(o({}), false).map((p) => p.campo)).toEqual(["valorNegociado"]);
    expect(validarRegrasOrcamento(o({ valorNegociado: 900, preparoIds: [1] }), false).map((p) => p.campo)).toEqual(["preparoIds"]);
  });
});

describe("idempotência: hash do corpo", () => {
  it("não depende da ordem das chaves", () => {
    expect(hashCorpo({ a: 1, b: [2, { c: 3, d: 4 }] })).toBe(hashCorpo({ b: [2, { d: 4, c: 3 }], a: 1 }));
    expect(hashCorpo({ a: 1 })).not.toBe(hashCorpo({ a: 2 }));
    expect(jsonCanonico({ b: 1, a: null })).toBe('{"a":null,"b":1}');
  });
});

describe("OpenAPI", () => {
  const spec = especificacaoOpenApi("https://exemplo.test/api/integracao/v1");
  const operacoes = Object.values(spec.paths).flatMap((p) =>
    Object.values(p as Record<string, { operationId: string }>).map((op) => op.operationId)
  );

  it("é 3.1 e tem operationIds únicos", () => {
    expect(spec.openapi).toBe("3.1.0");
    expect(new Set(operacoes).size).toBe(operacoes.length);
  });

  it("operationIds batem com as rotas implementadas (e vice-versa)", () => {
    const raiz = join(process.cwd(), "src/app/api/integracao/v1");
    const arquivos: string[] = [];
    const varrer = (dir: string) => {
      for (const nome of readdirSync(dir)) {
        const caminho = join(dir, nome);
        if (statSync(caminho).isDirectory()) varrer(caminho);
        else if (nome === "route.ts") arquivos.push(caminho);
      }
    };
    varrer(raiz);
    const nasRotas = arquivos.flatMap((f) => [...readFileSync(f, "utf8").matchAll(/operationId: "(\w+)"/g)].map((m) => m[1]));
    expect([...nasRotas].sort()).toEqual([...operacoes].sort());
  });

  it("todas as referências $ref existem", () => {
    const texto = JSON.stringify(spec);
    const refs = [...texto.matchAll(/"#\/components\/schemas\/(\w+)"/g)].map((m) => m[1]);
    for (const r of refs) expect(spec.components.schemas).toHaveProperty(r);
  });

  it("exemplos são fictícios (sem telefones reais nem tokens)", () => {
    const texto = JSON.stringify(spec);
    expect(texto).not.toMatch(/anj_[0-9a-f]{12}_/);
    for (const tel of texto.match(/\+55 41 \d{5}-\d{4}/g) ?? []) expect(tel).toMatch(/\+55 41 90000-000\d/);
  });
});

describe("trava de borda do túnel", () => {
  const h = (extra: Record<string, string>) => new Headers({ host: "100.64.0.10:3001", ...extra });

  it("acesso pela Tailscale (sem cabeçalhos da Cloudflare) não é afetado", () => {
    expect(bloquearNaBorda("/login", h({}), "api.exemplo.com.br")).toBe(false);
    expect(bloquearNaBorda("/agenda", h({}), undefined)).toBe(false);
  });

  it("pela Cloudflare só passa a API de integração", () => {
    const cf = h({ "cf-connecting-ip": "203.0.113.5" });
    expect(bloquearNaBorda("/api/integracao/v1/eventos", cf, undefined)).toBe(false);
    expect(bloquearNaBorda("/api/integracao/v1", cf, undefined)).toBe(false);
    expect(bloquearNaBorda("/login", cf, undefined)).toBe(true);
    expect(bloquearNaBorda("/api/integracao/v10/x", cf, undefined)).toBe(true);
    expect(bloquearNaBorda("/api/orcamentos/1/margem-projetada", cf, undefined)).toBe(true);
  });

  it("Host público também identifica o túnel", () => {
    expect(bloquearNaBorda("/", new Headers({ host: "API.exemplo.com.br" }), "api.exemplo.com.br")).toBe(true);
  });
});
