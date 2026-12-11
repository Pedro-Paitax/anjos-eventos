import { NextResponse } from "next/server";
import type { z } from "zod";

/**
 * Formato único de erro da API de integração:
 * `{ "erro": { "codigo": "...", "mensagem": "...", "detalhes": [...] } }`.
 * `codigo` é estável (o cliente pode decidir por ele); `mensagem` é para humanos.
 */
export type CodigoErro =
  | "nao_autenticado"
  | "escopo_insuficiente"
  | "limite_requisicoes"
  | "json_invalido"
  | "validacao"
  | "nao_encontrado"
  | "duplicado"
  | "data_indisponivel"
  | "idempotency_key_ausente"
  | "idempotency_key_reutilizada"
  | "idempotencia_em_andamento"
  | "erro_interno";

export type DetalheErro = { campo: string; mensagem: string };

export class ErroApi extends Error {
  constructor(
    readonly status: number,
    readonly codigo: CodigoErro,
    mensagem: string,
    readonly detalhes?: DetalheErro[] | Record<string, unknown>,
    readonly cabecalhos?: Record<string, string>
  ) {
    super(mensagem);
  }
}

export function corpoErro(erro: ErroApi) {
  return {
    erro: {
      codigo: erro.codigo,
      mensagem: erro.message,
      ...(erro.detalhes ? { detalhes: erro.detalhes } : {}),
    },
  };
}

export function respostaErro(erro: ErroApi): NextResponse {
  return NextResponse.json(corpoErro(erro), { status: erro.status, headers: erro.cabecalhos });
}

/** Mensagens em português para os erros do zod (sem mexer na config global, usada por outros módulos). */
export function traduzirProblema(problema: z.core.$ZodIssue): DetalheErro {
  const campo = problema.path.length > 0 ? problema.path.join(".") : "(corpo)";
  let mensagem: string;
  switch (problema.code) {
    case "invalid_type":
      mensagem = problema.input === undefined ? "Campo obrigatório." : `Tipo inválido (esperado ${problema.expected}).`;
      break;
    case "too_small":
      mensagem =
        problema.origin === "string"
          ? `Texto curto demais (mínimo ${problema.minimum} caractere(s)).`
          : problema.origin === "array"
            ? `Lista com menos de ${problema.minimum} item(ns).`
            : `Valor deve ser ${problema.inclusive ? "no mínimo" : "maior que"} ${problema.minimum}.`;
      break;
    case "too_big":
      mensagem =
        problema.origin === "string"
          ? `Texto longo demais (máximo ${problema.maximum} caracteres).`
          : problema.origin === "array"
            ? `Lista com mais de ${problema.maximum} itens.`
            : `Valor deve ser ${problema.inclusive ? "no máximo" : "menor que"} ${problema.maximum}.`;
      break;
    case "invalid_value":
      mensagem = `Valor inválido. Aceitos: ${problema.values.map((v) => JSON.stringify(v)).join(", ")}.`;
      break;
    case "unrecognized_keys":
      mensagem = `Campo(s) não aceito(s): ${problema.keys.join(", ")}.`;
      break;
    default:
      mensagem = problema.message;
  }
  return { campo, mensagem };
}

export function erroValidacao(problemas: z.core.$ZodIssue[]): ErroApi {
  return new ErroApi(422, "validacao", "Dados inválidos.", problemas.map(traduzirProblema));
}
