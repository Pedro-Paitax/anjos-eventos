import "server-only";
import { pool } from "@/lib/db";
import { db } from "@/db/client";
import { eventos } from "@/db/schema/nucleo-existente";
import { ehEmpresaSenhorChurrasco } from "@/lib/empresa-buffet";
import {
  criarOrcamentoChurrasco,
  criarOrcamentoGenerico,
  montarValoresEvento,
  type DadosOperacionaisEvento,
} from "@/lib/orcamentos";
import { sugerirQuantidadeGarcom, VALOR_GARCOM_PADRAO } from "@/lib/precificacao-constantes";
import { ErroApi, type DetalheErro } from "./erros";
import { SQL_NORMALIZAR, listarEmpresasApi } from "./consultas";
import type { Escopo } from "./escopos";
import type { NovoEvento, NovoOrcamento } from "./validacao";

/**
 * Escrita da API de integração. Não há regra de negócio nova aqui: os
 * valores do evento saem de `montarValoresEvento` (o mesmo núcleo da
 * conversão Orçamento → Evento) e os orçamentos de `criarOrcamentoChurrasco`
 * / `criarOrcamentoGenerico` (os mesmos da tela /orcamentos/novo), com as
 * mesmas validações de src/app/actions/orcamento.ts.
 *
 * O que é próprio da API:
 * - o status do evento vem explícito no corpo ("orcado" ou "confirmado",
 *   decisão do Pedro em 2026-12-11); "confirmado" exige o escopo
 *   eventos:confirmar e a data livre (regra de disponibilidade);
 * - prevenção de duplicidade (409 com o id existente);
 * - orçamento nasce sempre em "Simulação": aceitar, recusar e converter em
 *   evento continuam sendo feitos por uma pessoa, na tela.
 */

function erro422(campo: string, mensagem: string): ErroApi {
  return new ErroApi(422, "validacao", "Dados inválidos.", [{ campo, mensagem }]);
}

async function obterEmpresa(empresaId: number) {
  const empresa = (await listarEmpresasApi()).find((e) => e.id === empresaId);
  if (!empresa) throw erro422("empresaId", "Empresa não encontrada. Consulte GET /empresas.");
  return empresa;
}

/**
 * Serializa operações com a mesma chave (ex.: mesma empresa e dia) entre
 * requisições simultâneas: trava de sessão num cliente dedicado, liberada no
 * final. A gravação em si pode usar outra conexão (as funções de src/lib
 * abrem as próprias transações) — o que importa é que a checagem de
 * duplicidade e a gravação aconteçam com a trava tomada.
 */
async function comTrava<T>(chave: string, executar: () => Promise<T>): Promise<T> {
  const cliente = await pool.connect();
  try {
    await cliente.query("SELECT pg_advisory_lock(hashtext($1))", [`integracao:${chave}`]);
    return await executar();
  } finally {
    await cliente.query("SELECT pg_advisory_unlock(hashtext($1))", [`integracao:${chave}`]).catch(() => undefined);
    cliente.release();
  }
}

// ---------------- Evento ----------------

export function validarRegrasEvento(dados: NovoEvento, ehChurrasco: boolean): DetalheErro[] {
  const problemas: DetalheErro[] = [];
  if (ehChurrasco) {
    if (dados.valor != null) {
      problemas.push({
        campo: "valor",
        mensagem: "No Buffet Senhor Churrasco o valor total é calculado (preço por pessoa, crianças, garçons e deslocamento). Envie precoPessoa.",
      });
    }
    if (dados.status === "confirmado" && dados.precoPessoa == null) {
      problemas.push({
        campo: "precoPessoa",
        mensagem: "Evento confirmado do Buffet Senhor Churrasco precisa do preço por pessoa.",
      });
    }
  } else {
    const soChurrasco: (keyof NovoEvento)[] = ["precoPessoa", "valorGarcom"];
    for (const campo of soChurrasco) {
      if (dados[campo] != null) problemas.push({ campo, mensagem: "Só se aplica ao Buffet Senhor Churrasco." });
    }
    if (dados.regiaoMetropolitanaCuritiba) {
      problemas.push({ campo: "regiaoMetropolitanaCuritiba", mensagem: "Só se aplica ao Buffet Senhor Churrasco." });
    }
  }
  return problemas;
}

/** Valores para INSERT em `eventos`, pelo mesmo núcleo da conversão do orçamento. */
export function montarEventoIntegracao(dados: NovoEvento, ehChurrasco: boolean) {
  const numConvidados = dados.qtdAdultos + dados.qtdCriancasAte5 + dados.qtdCriancas5a10;
  const operacionais: DadosOperacionaisEvento = {
    contato: dados.contato,
    telefone: dados.telefone,
    enderecoEvento: dados.enderecoEvento,
    dataEvento: dados.dataEvento,
    tipoEvento: dados.tipoEvento,
    horaChegadaEquipe: dados.horaChegadaEquipe,
    horaAperitivo: dados.horaAperitivo,
    horaAlmoco: dados.horaAlmoco,
    horaEncerramento: dados.horaEncerramento,
    qtdFornecedores: dados.qtdFornecedores,
    qtdGarcons: dados.qtdGarcons,
    qtdCopeiras: dados.qtdCopeiras,
    valor: dados.valor,
    prazoPagamento: dados.prazoPagamento,
    chavePix: null,
    caminhoContrato: null,
    observacoes: dados.observacoes,
  };
  // Senhor Churrasco sem preço (só pré-reserva "orcado"): grava sem preço nem
  // valor, como o caminho genérico; a equipe completa ao editar o evento.
  const precificar = ehChurrasco && dados.precoPessoa != null;
  const valores = montarValoresEvento(
    {
      empresaId: dados.empresaId,
      clienteNome: dados.cliente,
      numConvidados,
      qtdAdultos: dados.qtdAdultos,
      qtdCriancasAte5: dados.qtdCriancasAte5,
      qtdCriancas5a10: dados.qtdCriancas5a10,
      precoPessoa: dados.precoPessoa,
      qtdGarcons: dados.qtdGarcons,
      valorGarcom: dados.valorGarcom,
      regiaoMetropolitanaCuritiba: dados.regiaoMetropolitanaCuritiba,
    },
    operacionais,
    precificar
  );
  return {
    ...valores,
    status: dados.status,
    cardapioEntrada: dados.cardapioEntrada,
    cardapioCarnes: dados.cardapioCarnes,
    cardapioAcompanhamentos: dados.cardapioAcompanhamentos,
    cardapioSaladas: dados.cardapioSaladas,
    cardapioBebidas: dados.cardapioBebidas,
    cardapioSobremesa: dados.cardapioSobremesa,
  };
}

export async function criarEventoIntegracao(
  dados: NovoEvento,
  exigirEscopo: (escopo: Escopo) => void
): Promise<number> {
  if (dados.status === "confirmado") exigirEscopo("eventos:confirmar");

  const empresa = await obterEmpresa(dados.empresaId);
  const ehChurrasco = ehEmpresaSenhorChurrasco(empresa.nome);
  const problemas = validarRegrasEvento(dados, ehChurrasco);
  if (problemas.length > 0) throw new ErroApi(422, "validacao", "Dados inválidos.", problemas);

  const valores = montarEventoIntegracao(dados, ehChurrasco);
  const dia = dados.dataEvento.slice(0, 10);

  return comTrava(`evento:${dados.empresaId}:${dia}`, async () => {
    const duplicado = await pool.query<{ id: number; status: string }>(
      `SELECT id, status FROM eventos
        WHERE empresa_id = $1 AND data_evento >= $2::date AND data_evento < ($2::date + 1)
          AND status <> 'cancelado' AND ${SQL_NORMALIZAR("cliente")} = ${SQL_NORMALIZAR("$3")}
        ORDER BY id LIMIT 1`,
      [dados.empresaId, dia, dados.cliente]
    );
    if (duplicado.rows[0]) {
      throw new ErroApi(409, "duplicado", "Já existe evento deste cliente nesta empresa e neste dia.", {
        eventoExistenteId: duplicado.rows[0].id,
        statusExistente: duplicado.rows[0].status,
      });
    }

    if (dados.status === "confirmado") {
      const confirmados = await pool.query<{ id: number }>(
        `SELECT id FROM eventos
          WHERE empresa_id = $1 AND data_evento >= $2::date AND data_evento < ($2::date + 1)
            AND status = 'confirmado' ORDER BY id`,
        [dados.empresaId, dia]
      );
      if (confirmados.rows.length > 0) {
        throw new ErroApi(409, "data_indisponivel", `${empresa.nome} já tem evento confirmado em ${dia}.`, {
          eventosConfirmadosIds: confirmados.rows.map((r) => r.id),
        });
      }
    }

    const [criado] = await db.insert(eventos).values(valores).returning({ id: eventos.id });
    return criado.id;
  });
}

// ---------------- Orçamento ----------------

export function validarRegrasOrcamento(dados: NovoOrcamento, ehChurrasco: boolean): DetalheErro[] {
  const problemas: DetalheErro[] = [];
  if (ehChurrasco) {
    if (dados.precoPessoa == null) problemas.push({ campo: "precoPessoa", mensagem: "Informe o preço por pessoa." });
    if (dados.valorNegociado != null) {
      problemas.push({ campo: "valorNegociado", mensagem: "No Buffet Senhor Churrasco use precoPessoa, não valorNegociado." });
    }
  } else {
    if (dados.valorNegociado == null || dados.valorNegociado <= 0) {
      problemas.push({ campo: "valorNegociado", mensagem: "Informe o valor negociado (maior que zero)." });
    }
    const soChurrasco: [keyof NovoOrcamento, boolean][] = [
      ["precoPessoa", dados.precoPessoa != null],
      ["preparoIds", dados.preparoIds.length > 0],
      ["usarPrecoFixoModelo", dados.usarPrecoFixoModelo],
      ["qtdGarcons", dados.qtdGarcons != null],
      ["valorGarcom", dados.valorGarcom != null],
      ["regiaoMetropolitanaCuritiba", dados.regiaoMetropolitanaCuritiba],
    ];
    for (const [campo, preenchido] of soChurrasco) {
      if (preenchido) problemas.push({ campo, mensagem: "Só se aplica ao Buffet Senhor Churrasco." });
    }
  }
  return problemas;
}

export async function criarOrcamentoIntegracao(dados: NovoOrcamento): Promise<number> {
  const empresa = await obterEmpresa(dados.empresaId);
  const ehChurrasco = ehEmpresaSenhorChurrasco(empresa.nome);
  const problemas = validarRegrasOrcamento(dados, ehChurrasco);
  if (problemas.length > 0) throw new ErroApi(422, "validacao", "Dados inválidos.", problemas);

  const preparoIds = [...new Set(dados.preparoIds)].sort((a, b) => a - b);
  if (preparoIds.length > 0) {
    const { rows } = await pool.query<{ id: number }>("SELECT id FROM preparos WHERE id = ANY($1::int[])", [preparoIds]);
    const existentes = new Set(rows.map((r) => r.id));
    const faltando = preparoIds.filter((id) => !existentes.has(id));
    if (faltando.length > 0) throw erro422("preparoIds", `Preparo(s) não encontrado(s): ${faltando.join(", ")}.`);
  }

  const numConvidados = dados.qtdAdultos + dados.qtdCriancasAte5 + dados.qtdCriancas5a10;
  const qtdGarcons = ehChurrasco ? (dados.qtdGarcons ?? sugerirQuantidadeGarcom(numConvidados)) : null;
  const valorGarcom = ehChurrasco ? (dados.valorGarcom ?? VALOR_GARCOM_PADRAO) : null;

  return comTrava(`orcamento:${dados.empresaId}`, async () => {
    // Duplicado = mesmo cliente, empresa, convidados, preço/valor e cardápio, ainda em Simulação.
    const duplicado = await pool.query<{ id: number }>(
      `SELECT o.id FROM orcamentos o
        WHERE o.empresa_id = $1 AND o.status = 'Simulação'
          AND ${SQL_NORMALIZAR("coalesce(o.cliente_nome, '')")} = ${SQL_NORMALIZAR("$2")}
          AND o.qtd_adultos IS NOT DISTINCT FROM $3 AND o.qtd_criancas_ate_5 IS NOT DISTINCT FROM $4
          AND o.qtd_criancas_5_a_10 IS NOT DISTINCT FROM $5
          AND o.preco_pessoa IS NOT DISTINCT FROM $6::numeric AND o.valor_negociado IS NOT DISTINCT FROM $7::numeric
          AND coalesce((SELECT array_agg(io.preparo_id ORDER BY io.preparo_id) FROM itens_orcamento io
                         WHERE io.orcamento_id = o.id), '{}') = $8::int[]
        ORDER BY o.id LIMIT 1`,
      [
        dados.empresaId,
        dados.clienteNome,
        dados.qtdAdultos,
        dados.qtdCriancasAte5,
        dados.qtdCriancas5a10,
        ehChurrasco ? dados.precoPessoa : null,
        ehChurrasco ? null : dados.valorNegociado,
        preparoIds,
      ]
    );
    if (duplicado.rows[0]) {
      throw new ErroApi(409, "duplicado", "Já existe orçamento idêntico em Simulação para este cliente.", {
        orcamentoExistenteId: duplicado.rows[0].id,
      });
    }

    if (ehChurrasco) {
      return criarOrcamentoChurrasco({
        empresaId: dados.empresaId,
        clienteNome: dados.clienteNome,
        qtdAdultos: dados.qtdAdultos,
        qtdCriancasAte5: dados.qtdCriancasAte5,
        qtdCriancas5a10: dados.qtdCriancas5a10,
        preparoIds,
        precoPessoa: dados.precoPessoa!,
        usarPrecoFixoModelo: dados.usarPrecoFixoModelo,
        qtdGarcons: qtdGarcons!,
        valorGarcom: valorGarcom!,
        regiaoMetropolitanaCuritiba: dados.regiaoMetropolitanaCuritiba,
      });
    }
    return criarOrcamentoGenerico({
      empresaId: dados.empresaId,
      clienteNome: dados.clienteNome,
      qtdAdultos: dados.qtdAdultos,
      qtdCriancasAte5: dados.qtdCriancasAte5,
      qtdCriancas5a10: dados.qtdCriancas5a10,
      valorNegociado: dados.valorNegociado!,
    });
  });
}
