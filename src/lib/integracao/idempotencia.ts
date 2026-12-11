import "server-only";
import { createHash } from "node:crypto";
import { pool } from "@/lib/db";
import { ErroApi } from "./erros";

/**
 * Idempotência dos POST (cabeçalho `Idempotency-Key`, obrigatório).
 *
 * 1. reservar(): INSERT com UNIQUE (token_id, chave). Quem inserir primeiro
 *    processa; requisições simultâneas com a mesma chave recebem 409.
 * 2. Sucesso (2xx): concluir() guarda status e corpo; repetir a chave com o
 *    mesmo corpo devolve a resposta guardada, sem gravar de novo.
 * 3. Erro (4xx/5xx): liberar() apaga a reserva, para o cliente corrigir e
 *    tentar com a mesma chave.
 * Mesma chave com corpo ou operação diferente: 422.
 */
const FORMATO_CHAVE = /^[A-Za-z0-9._:-]{8,100}$/;
/** Reserva sem conclusão há mais que isso é tratada como abandonada (processo caiu no meio). */
const RESERVA_ABANDONADA_MS = 2 * 60_000;
const RETENCAO_DIAS = 30;

export function lerChaveIdempotencia(request: Request): string {
  const chave = request.headers.get("idempotency-key")?.trim();
  if (!chave) {
    throw new ErroApi(400, "idempotency_key_ausente", "Envie o cabeçalho Idempotency-Key (ex.: um UUID) em todo POST.");
  }
  if (!FORMATO_CHAVE.test(chave)) {
    throw new ErroApi(400, "idempotency_key_ausente", "Idempotency-Key inválida: 8 a 100 caracteres entre A-Z, a-z, 0-9, . _ : -");
  }
  return chave;
}

/** JSON com chaves em ordem, para o hash não depender da ordem dos campos. */
export function jsonCanonico(valor: unknown): string {
  if (Array.isArray(valor)) return `[${valor.map(jsonCanonico).join(",")}]`;
  if (valor && typeof valor === "object") {
    const chaves = Object.keys(valor as Record<string, unknown>).sort();
    return `{${chaves.map((k) => `${JSON.stringify(k)}:${jsonCanonico((valor as Record<string, unknown>)[k])}`).join(",")}}`;
  }
  return JSON.stringify(valor) ?? "null";
}

export function hashCorpo(corpo: unknown): string {
  return createHash("sha256").update(jsonCanonico(corpo)).digest("hex");
}

export type Reserva =
  | { tipo: "nova"; id: number }
  | { tipo: "repetida"; statusHttp: number; resposta: string };

type Linha = { id: number; operacao: string; hashCorpo: string; statusHttp: number | null; resposta: string | null; criadoEm: Date };

export async function reservar(tokenId: number, chave: string, operacao: string, hash: string): Promise<Reserva> {
  if (Math.random() < 0.01) {
    await pool
      .query(`DELETE FROM integracao_idempotencia WHERE criado_em < now() - make_interval(days => $1)`, [RETENCAO_DIAS])
      .catch((e) => console.error("[integracao] limpeza de idempotência falhou:", (e as Error).message));
  }

  const inserida = await pool.query<{ id: number }>(
    `INSERT INTO integracao_idempotencia (token_id, chave, operacao, hash_corpo)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (token_id, chave) DO NOTHING
     RETURNING id`,
    [tokenId, chave, operacao, hash]
  );
  if (inserida.rows[0]) return { tipo: "nova", id: inserida.rows[0].id };

  const { rows } = await pool.query<Linha>(
    `SELECT id, operacao, hash_corpo AS "hashCorpo", status_http AS "statusHttp", resposta, criado_em AS "criadoEm"
       FROM integracao_idempotencia WHERE token_id = $1 AND chave = $2`,
    [tokenId, chave]
  );
  const existente = rows[0];
  if (!existente) {
    // Apagada entre o INSERT e o SELECT (liberada por erro): tenta de novo uma vez.
    return reservar(tokenId, chave, operacao, hash);
  }
  if (existente.operacao !== operacao || existente.hashCorpo !== hash) {
    throw new ErroApi(
      422,
      "idempotency_key_reutilizada",
      "Esta Idempotency-Key já foi usada com outro corpo ou em outra operação. Gere uma chave nova para uma requisição nova."
    );
  }
  if (existente.statusHttp == null) {
    const abandonada = Date.now() - new Date(existente.criadoEm).getTime() > RESERVA_ABANDONADA_MS;
    if (abandonada) {
      const retomada = await pool.query<{ id: number }>(
        `UPDATE integracao_idempotencia SET criado_em = now()
          WHERE id = $1 AND status_http IS NULL AND criado_em = $2 RETURNING id`,
        [existente.id, existente.criadoEm]
      );
      if (retomada.rows[0]) return { tipo: "nova", id: existente.id };
    }
    throw new ErroApi(
      409,
      "idempotencia_em_andamento",
      "Uma requisição com esta Idempotency-Key ainda está sendo processada. Tente de novo em alguns segundos.",
      undefined,
      { "Retry-After": "2" }
    );
  }
  return { tipo: "repetida", statusHttp: existente.statusHttp, resposta: existente.resposta ?? "null" };
}

/** `resposta` é o JSON já serializado, exatamente como foi enviado ao cliente. */
export async function concluir(id: number, statusHttp: number, resposta: string): Promise<void> {
  await pool.query(`UPDATE integracao_idempotencia SET status_http = $2, resposta = $3 WHERE id = $1`, [
    id,
    statusHttp,
    resposta,
  ]);
}

export async function liberar(id: number): Promise<void> {
  await pool.query(`DELETE FROM integracao_idempotencia WHERE id = $1 AND status_http IS NULL`, [id]);
}
