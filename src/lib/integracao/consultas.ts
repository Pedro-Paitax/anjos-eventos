import "server-only";
import { pool } from "@/lib/db";
import { avaliarDisponibilidade, type EventoDoDia } from "./disponibilidade";

/**
 * Leituras da API de integração (SQL direto via pool, mesmo padrão de
 * src/lib/eventos.ts). Os DTOs são curados: ficam de fora custos internos
 * (custo_copeira_total, custo_assador_total — "nunca exibidos ao cliente",
 * docs/REGRAS_NEGOCIO.md), chave Pix e caminho do contrato.
 *
 * Datas e horas do evento saem como texto no horário local de Curitiba, sem
 * fuso, igual ao que está gravado (eventos.data_evento é timestamp sem fuso).
 */

/** Normalização de nome para agrupar clientes: minúsculas, sem acento, espaços simples. */
export const SQL_NORMALIZAR = (expr: string) =>
  `lower(regexp_replace(translate(trim(${expr}), 'ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ', 'AAAAAaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNn'), '\\s+', ' ', 'g'))`;

export function normalizarNome(nome: string): string {
  return nome
    .trim()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

// ---------------- Empresas ----------------

export async function listarEmpresasApi() {
  const { rows } = await pool.query<{ id: number; nome: string }>("SELECT id, nome FROM empresas ORDER BY id");
  return rows;
}

// ---------------- Eventos ----------------

type LinhaEvento = {
  id: number;
  empresa_id: number;
  empresa_nome: string;
  cliente: string;
  contato: string | null;
  telefone: string | null;
  endereco_evento: string | null;
  data_evento: string;
  tipo_evento: string | null;
  status: string;
  hora_chegada_equipe: string | null;
  hora_aperitivo: string | null;
  hora_almoco: string | null;
  hora_encerramento: string | null;
  qtd_adultos: number | null;
  qtd_criancas_ate_5: number | null;
  qtd_criancas_5_a_10: number | null;
  qtd_fornecedores: number | null;
  cardapio_entrada: string | null;
  cardapio_carnes: string | null;
  cardapio_acompanhamentos: string | null;
  cardapio_saladas: string | null;
  cardapio_bebidas: string | null;
  cardapio_sobremesa: string | null;
  preco_pessoa: number | null;
  preco_crianca_meia: number | null;
  valor_garcom: number | null;
  qtd_garcons: number | null;
  taxa_deslocamento: number | null;
  regiao_metropolitana_curitiba: boolean | null;
  valor: number | null;
  prazo_pagamento: string | null;
  observacoes: string | null;
};

const SELECT_EVENTO = `
  SELECT e.id, e.empresa_id, emp.nome AS empresa_nome, e.cliente, e.contato, e.telefone, e.endereco_evento,
         to_char(e.data_evento, 'YYYY-MM-DD"T"HH24:MI') AS data_evento, e.tipo_evento, e.status,
         to_char(e.hora_chegada_equipe, 'HH24:MI') AS hora_chegada_equipe,
         to_char(e.hora_aperitivo, 'HH24:MI') AS hora_aperitivo,
         to_char(e.hora_almoco, 'HH24:MI') AS hora_almoco,
         to_char(e.hora_encerramento, 'HH24:MI') AS hora_encerramento,
         e.qtd_adultos, e.qtd_criancas_ate_5, e.qtd_criancas_5_a_10, e.qtd_fornecedores,
         e.cardapio_entrada, e.cardapio_carnes, e.cardapio_acompanhamentos,
         e.cardapio_saladas, e.cardapio_bebidas, e.cardapio_sobremesa,
         e.preco_pessoa::float8 AS preco_pessoa, e.preco_crianca_meia::float8 AS preco_crianca_meia,
         e.valor_garcom::float8 AS valor_garcom, e.qtd_garcons, e.taxa_deslocamento::float8 AS taxa_deslocamento,
         e.regiao_metropolitana_curitiba, e.valor::float8 AS valor,
         to_char(e.prazo_pagamento, 'YYYY-MM-DD') AS prazo_pagamento, e.observacoes
    FROM eventos e
    JOIN empresas emp ON emp.id = e.empresa_id`;

export function eventoParaDto(l: LinhaEvento) {
  const adultos = l.qtd_adultos ?? 0;
  const ate5 = l.qtd_criancas_ate_5 ?? 0;
  const de5a10 = l.qtd_criancas_5_a_10 ?? 0;
  return {
    id: l.id,
    empresa: { id: l.empresa_id, nome: l.empresa_nome },
    cliente: l.cliente,
    contato: l.contato,
    telefone: l.telefone,
    status: l.status,
    dataEvento: l.data_evento,
    tipoEvento: l.tipo_evento,
    enderecoEvento: l.endereco_evento,
    horarios: {
      chegadaEquipe: l.hora_chegada_equipe,
      aperitivo: l.hora_aperitivo,
      almoco: l.hora_almoco,
      encerramento: l.hora_encerramento,
    },
    convidados: {
      adultos: l.qtd_adultos,
      criancasAte5: l.qtd_criancas_ate_5,
      criancas5a10: l.qtd_criancas_5_a_10,
      total: adultos + ate5 + de5a10,
      fornecedores: l.qtd_fornecedores,
    },
    cardapio: {
      entrada: l.cardapio_entrada,
      carnes: l.cardapio_carnes,
      acompanhamentos: l.cardapio_acompanhamentos,
      saladas: l.cardapio_saladas,
      bebidas: l.cardapio_bebidas,
      sobremesa: l.cardapio_sobremesa,
    },
    financeiro: {
      precoPessoa: l.preco_pessoa,
      precoCriancaMeia: l.preco_crianca_meia,
      qtdGarcons: l.qtd_garcons,
      valorGarcom: l.valor_garcom,
      taxaDeslocamento: l.taxa_deslocamento,
      regiaoMetropolitanaCuritiba: l.regiao_metropolitana_curitiba,
      valor: l.valor,
      prazoPagamento: l.prazo_pagamento,
    },
    observacoes: l.observacoes,
  };
}

export type EventoDto = ReturnType<typeof eventoParaDto>;

export async function obterEventoApi(id: number): Promise<EventoDto | null> {
  const { rows } = await pool.query<LinhaEvento>(`${SELECT_EVENTO} WHERE e.id = $1`, [id]);
  return rows[0] ? eventoParaDto(rows[0]) : null;
}

export type FiltroEventos = {
  de: string;
  ate: string;
  empresaId?: number;
  status?: string[];
  cliente?: string;
  limite: number;
};

export async function listarEventosApi(f: FiltroEventos): Promise<EventoDto[]> {
  const condicoes = ["e.data_evento >= $1::date", "e.data_evento < ($2::date + 1)"];
  const valores: unknown[] = [f.de, f.ate];
  if (f.empresaId) {
    valores.push(f.empresaId);
    condicoes.push(`e.empresa_id = $${valores.length}`);
  }
  if (f.status?.length) {
    valores.push(f.status);
    condicoes.push(`e.status = ANY($${valores.length}::text[])`);
  }
  if (f.cliente) {
    valores.push(`%${normalizarNome(f.cliente)}%`);
    condicoes.push(`${SQL_NORMALIZAR("e.cliente")} LIKE $${valores.length}`);
  }
  valores.push(f.limite);
  const { rows } = await pool.query<LinhaEvento>(
    `${SELECT_EVENTO} WHERE ${condicoes.join(" AND ")} ORDER BY e.data_evento, e.id LIMIT $${valores.length}`,
    valores
  );
  return rows.map(eventoParaDto);
}

// ---------------- Agenda e disponibilidade ----------------

export async function obterAgendaApi(f: { de: string; ate: string; empresaId?: number; incluirCancelados: boolean }) {
  const status = f.incluirCancelados
    ? ["orcado", "confirmado", "realizado", "cancelado"]
    : ["orcado", "confirmado", "realizado"];
  const eventos = await listarEventosApi({ de: f.de, ate: f.ate, empresaId: f.empresaId, status, limite: 2000 });
  const dias = new Map<string, ReturnType<typeof itemAgenda>[]>();
  for (const e of eventos) {
    const dia = e.dataEvento.slice(0, 10);
    dias.set(dia, [...(dias.get(dia) ?? []), itemAgenda(e)]);
  }
  return {
    de: f.de,
    ate: f.ate,
    dias: [...dias.entries()].map(([data, eventosDoDia]) => ({ data, eventos: eventosDoDia })),
  };
}

function itemAgenda(e: EventoDto) {
  return {
    id: e.id,
    empresa: e.empresa,
    cliente: e.cliente,
    status: e.status,
    dataEvento: e.dataEvento,
    tipoEvento: e.tipoEvento,
    convidadosTotal: e.convidados.total,
  };
}

export async function consultarDisponibilidadeApi(data: string, empresaId?: number) {
  const empresas = (await listarEmpresasApi()).filter((e) => !empresaId || e.id === empresaId);
  const { rows } = await pool.query<EventoDoDia>(
    `SELECT e.id, e.empresa_id AS "empresaId", e.cliente, e.status, e.tipo_evento AS "tipoEvento",
            to_char(e.data_evento, 'YYYY-MM-DD"T"HH24:MI') AS "dataEvento"
       FROM eventos e
      WHERE e.data_evento >= $1::date AND e.data_evento < ($1::date + 1)
        AND e.status IN ('orcado', 'confirmado')
      ORDER BY e.data_evento, e.id`,
    [data]
  );
  return { data, ...avaliarDisponibilidade(empresas, rows) };
}

// ---------------- Clientes (agregados, sem tabela própria) ----------------

type LinhaCliente = {
  chave: string;
  nome: string;
  telefones: string[];
  contatos: string[];
  empresa_ids: number[];
  evento_ids: number[];
  orcamento_ids: number[];
  ultimo_evento: string | null;
  proximo_evento: string | null;
  total: string;
};

/**
 * Não existe cadastro de clientes no ERP (decisão do Pedro em 2026-12-11:
 * só leitura, sem tabela nova). O "cliente" é o agrupamento, pelo nome
 * normalizado, de `eventos.cliente` e `orcamentos.cliente_nome`. A `chave`
 * é derivada do nome — não é id de banco e muda se o nome for corrigido.
 */
export async function listarClientesApi(f: { busca?: string; limite: number; offset: number }) {
  const valores: unknown[] = [];
  let filtro = "";
  if (f.busca) {
    valores.push(`%${normalizarNome(f.busca)}%`);
    const condicoes = [`chave LIKE $${valores.length}`];
    const digitos = f.busca.replace(/\D/g, "");
    if (digitos.length >= 4) {
      valores.push(`%${digitos}%`);
      condicoes.push(`regexp_replace(coalesce(telefone, ''), '\\D', '', 'g') LIKE $${valores.length}`);
    }
    filtro = `HAVING bool_or(${condicoes.join(" OR ")})`;
  }
  valores.push(f.limite, f.offset);
  const { rows } = await pool.query<LinhaCliente>(
    `WITH base AS (
       SELECT ${SQL_NORMALIZAR("e.cliente")} AS chave, e.cliente AS nome, e.contato, e.telefone, e.empresa_id,
              e.id AS evento_id, NULL::int AS orcamento_id, e.data_evento, e.status
         FROM eventos e
        WHERE trim(e.cliente) <> ''
       UNION ALL
       SELECT ${SQL_NORMALIZAR("o.cliente_nome")}, o.cliente_nome, NULL, NULL, o.empresa_id,
              NULL, o.id, NULL, NULL
         FROM orcamentos o
        WHERE o.cliente_nome IS NOT NULL AND trim(o.cliente_nome) <> ''
     )
     SELECT chave,
            (array_agg(nome ORDER BY (evento_id IS NOT NULL) DESC, coalesce(evento_id, orcamento_id) DESC))[1] AS nome,
            coalesce(array_agg(DISTINCT telefone) FILTER (WHERE telefone IS NOT NULL), '{}') AS telefones,
            coalesce(array_agg(DISTINCT contato) FILTER (WHERE contato IS NOT NULL), '{}') AS contatos,
            array_agg(DISTINCT empresa_id) AS empresa_ids,
            coalesce(array_agg(DISTINCT evento_id) FILTER (WHERE evento_id IS NOT NULL), '{}') AS evento_ids,
            coalesce(array_agg(DISTINCT orcamento_id) FILTER (WHERE orcamento_id IS NOT NULL), '{}') AS orcamento_ids,
            to_char(max(data_evento) FILTER (WHERE data_evento < (now() AT TIME ZONE 'America/Sao_Paulo')),
                    'YYYY-MM-DD"T"HH24:MI') AS ultimo_evento,
            to_char(min(data_evento) FILTER (WHERE data_evento >= (now() AT TIME ZONE 'America/Sao_Paulo')
                                               AND status <> 'cancelado'),
                    'YYYY-MM-DD"T"HH24:MI') AS proximo_evento,
            count(*) OVER () AS total
       FROM base
      GROUP BY chave
      ${filtro}
      ORDER BY chave
      LIMIT $${valores.length - 1} OFFSET $${valores.length}`,
    valores
  );
  return {
    total: rows[0] ? Number(rows[0].total) : 0,
    clientes: rows.map((r) => ({
      chave: r.chave,
      nome: r.nome,
      telefones: r.telefones,
      contatos: r.contatos,
      empresaIds: r.empresa_ids,
      eventoIds: r.evento_ids,
      orcamentoIds: r.orcamento_ids,
      ultimoEvento: r.ultimo_evento,
      proximoEvento: r.proximo_evento,
    })),
  };
}

// ---------------- Orçamentos ----------------

type LinhaOrcamento = {
  id: number;
  empresa_id: number;
  empresa_nome: string;
  cliente_nome: string | null;
  status: string;
  evento_id: number | null;
  num_convidados: number;
  qtd_adultos: number | null;
  qtd_criancas_ate_5: number | null;
  qtd_criancas_5_a_10: number | null;
  preco_pessoa: number | null;
  usar_preco_fixo_modelo: boolean;
  qtd_garcons: number | null;
  valor_garcom: number | null;
  regiao_metropolitana_curitiba: boolean | null;
  valor_negociado: number | null;
  itens: { preparoId: number; preparoNome: string }[];
};

const SELECT_ORCAMENTO = `
  SELECT o.id, o.empresa_id, emp.nome AS empresa_nome, o.cliente_nome, o.status::text AS status, o.evento_id,
         o.num_convidados, o.qtd_adultos, o.qtd_criancas_ate_5, o.qtd_criancas_5_a_10,
         o.preco_pessoa::float8 AS preco_pessoa, o.usar_preco_fixo_modelo, o.qtd_garcons,
         o.valor_garcom::float8 AS valor_garcom, o.regiao_metropolitana_curitiba,
         o.valor_negociado::float8 AS valor_negociado,
         coalesce((SELECT json_agg(json_build_object('preparoId', p.id, 'preparoNome', p.nome_preparo) ORDER BY p.nome_preparo)
                     FROM itens_orcamento io JOIN preparos p ON p.id = io.preparo_id
                    WHERE io.orcamento_id = o.id), '[]'::json) AS itens
    FROM orcamentos o
    JOIN empresas emp ON emp.id = o.empresa_id`;

function orcamentoParaDto(l: LinhaOrcamento) {
  return {
    id: l.id,
    empresa: { id: l.empresa_id, nome: l.empresa_nome },
    clienteNome: l.cliente_nome,
    status: l.status,
    eventoId: l.evento_id,
    convidados: {
      adultos: l.qtd_adultos,
      criancasAte5: l.qtd_criancas_ate_5,
      criancas5a10: l.qtd_criancas_5_a_10,
      total: l.num_convidados,
    },
    financeiro: {
      precoPessoa: l.preco_pessoa,
      usarPrecoFixoModelo: l.usar_preco_fixo_modelo,
      qtdGarcons: l.qtd_garcons,
      valorGarcom: l.valor_garcom,
      regiaoMetropolitanaCuritiba: l.regiao_metropolitana_curitiba,
      valorNegociado: l.valor_negociado,
    },
    itens: l.itens,
  };
}

export type OrcamentoDto = ReturnType<typeof orcamentoParaDto>;

export async function obterOrcamentoApi(id: number): Promise<OrcamentoDto | null> {
  const { rows } = await pool.query<LinhaOrcamento>(`${SELECT_ORCAMENTO} WHERE o.id = $1`, [id]);
  return rows[0] ? orcamentoParaDto(rows[0]) : null;
}

export async function listarOrcamentosApi(f: {
  status?: string;
  empresaId?: number;
  cliente?: string;
  limite: number;
  offset: number;
}): Promise<OrcamentoDto[]> {
  const condicoes: string[] = [];
  const valores: unknown[] = [];
  if (f.status) {
    valores.push(f.status);
    condicoes.push(`o.status = $${valores.length}::status_orcamento`);
  }
  if (f.empresaId) {
    valores.push(f.empresaId);
    condicoes.push(`o.empresa_id = $${valores.length}`);
  }
  if (f.cliente) {
    valores.push(`%${normalizarNome(f.cliente)}%`);
    condicoes.push(`${SQL_NORMALIZAR("coalesce(o.cliente_nome, '')")} LIKE $${valores.length}`);
  }
  valores.push(f.limite, f.offset);
  const where = condicoes.length ? `WHERE ${condicoes.join(" AND ")}` : "";
  const { rows } = await pool.query<LinhaOrcamento>(
    `${SELECT_ORCAMENTO} ${where} ORDER BY o.id DESC LIMIT $${valores.length - 1} OFFSET $${valores.length}`,
    valores
  );
  return rows.map(orcamentoParaDto);
}
