/**
 * API de integração externa (Muse e, no futuro, outros sistemas).
 * Tabelas novas — não existem no banco antes da migration 0017. Nenhuma
 * tabela existente é alterada: a API grava em `eventos`/`orcamentos` pelas
 * mesmas funções de src/lib que as telas usam.
 *
 * - integracao_tokens: credenciais Bearer. Só o hash SHA-256 do segredo é
 *   guardado; o token em claro aparece uma única vez, na criação.
 * - integracao_idempotencia: resposta guardada por (token, Idempotency-Key)
 *   para que um POST repetido não crie registro duplicado.
 * - integracao_auditoria: uma linha por requisição autenticada ou recusada.
 */
import { pgTable, serial, text, integer, timestamp, jsonb, index, uniqueIndex, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const integracaoTokens = pgTable(
  "integracao_tokens",
  {
    id: serial("id").primaryKey(),
    /** Descrição livre, ex.: "Muse — produção". */
    nome: text("nome").notNull(),
    /** Sistema que usa o token, ex.: "muse". Só identificação na auditoria. */
    sistema: text("sistema").notNull(),
    /** Parte pública do token (12 caracteres), usada para localizar a linha. */
    prefixo: text("prefixo").notNull().unique(),
    /** SHA-256 (hex) do token completo. */
    hashSegredo: text("hash_segredo").notNull(),
    escopos: text("escopos").array().notNull(),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
    /** Nulo = sem validade. Na rotação o token antigo recebe uma validade curta. */
    expiraEm: timestamp("expira_em", { withTimezone: true }),
    revogadoEm: timestamp("revogado_em", { withTimezone: true }),
    ultimoUsoEm: timestamp("ultimo_uso_em", { withTimezone: true }),
    /** Preenchido na rotação: id do token que substituiu este. */
    substituidoPor: integer("substituido_por"),
  },
  (t) => [check("integracao_tokens_escopos_check", sql`cardinality(${t.escopos}) > 0`)]
);

export const integracaoIdempotencia = pgTable(
  "integracao_idempotencia",
  {
    id: serial("id").primaryKey(),
    tokenId: integer("token_id")
      .notNull()
      .references(() => integracaoTokens.id, { onDelete: "cascade" }),
    chave: text("chave").notNull(),
    /** "POST /eventos": a mesma chave não pode ser usada em outra operação. */
    operacao: text("operacao").notNull(),
    /** SHA-256 do corpo normalizado: mesma chave com corpo diferente é recusada. */
    hashCorpo: text("hash_corpo").notNull(),
    /** Nulo enquanto a primeira requisição ainda está sendo processada. */
    statusHttp: integer("status_http"),
    /** Texto exato da resposta original (text, não jsonb: a repetição sai byte a byte igual). */
    resposta: text("resposta"),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("uq_integracao_idempotencia_token_chave").on(t.tokenId, t.chave)]
);

export const integracaoAuditoria = pgTable(
  "integracao_auditoria",
  {
    id: serial("id").primaryKey(),
    /** Nulo quando o token não foi reconhecido (401). */
    tokenId: integer("token_id").references(() => integracaoTokens.id, { onDelete: "set null" }),
    metodo: text("metodo").notNull(),
    rota: text("rota").notNull(),
    operationId: text("operation_id"),
    statusHttp: integer("status_http").notNull(),
    ip: text("ip"),
    idempotencyKey: text("idempotency_key"),
    /** "evento" | "orcamento" quando a requisição criou um registro. */
    recursoTipo: text("recurso_tipo"),
    recursoId: integer("recurso_id"),
    /** Corpo recebido nos POST e motivo de recusa; nunca o token. */
    detalhe: jsonb("detalhe"),
    duracaoMs: integer("duracao_ms"),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_integracao_auditoria_criado_em").on(t.criadoEm),
    index("idx_integracao_auditoria_token").on(t.tokenId),
  ]
);
