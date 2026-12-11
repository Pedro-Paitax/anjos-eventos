import "server-only";
import { pool } from "@/lib/db";

/**
 * Log de auditoria da API de integração: uma linha por requisição (inclusive
 * as recusadas por token inválido, escopo ou limite). Nunca grava o token.
 * Falha ao gravar não derruba a resposta: vai para o log do PM2 (console.error)
 * — a operação de negócio já terminou e a idempotência protege a repetição.
 */
export type RegistroAuditoria = {
  tokenId: number | null;
  metodo: string;
  rota: string;
  operationId: string;
  statusHttp: number;
  ip: string | null;
  idempotencyKey: string | null;
  recursoTipo: string | null;
  recursoId: number | null;
  detalhe: Record<string, unknown> | null;
  duracaoMs: number;
};

export async function registrarAuditoria(r: RegistroAuditoria): Promise<void> {
  try {
    await pool.query(
      `INSERT INTO integracao_auditoria
         (token_id, metodo, rota, operation_id, status_http, ip, idempotency_key, recurso_tipo, recurso_id, detalhe, duracao_ms)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        r.tokenId,
        r.metodo,
        r.rota.slice(0, 300),
        r.operationId,
        r.statusHttp,
        r.ip,
        r.idempotencyKey,
        r.recursoTipo,
        r.recursoId,
        r.detalhe ? JSON.stringify(r.detalhe) : null,
        r.duracaoMs,
      ]
    );
  } catch (e) {
    console.error(
      `[integracao] auditoria não gravada (${r.metodo} ${r.rota} -> ${r.statusHttp}, token ${r.tokenId ?? "-"}):`,
      (e as Error).message
    );
  }
}
