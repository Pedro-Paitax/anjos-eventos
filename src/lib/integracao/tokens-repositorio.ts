import type { Pool, PoolClient } from "pg";
import type { Escopo } from "./escopos";
import { extrairPrefixo, gerarToken, hashConfere } from "./token-formato";

/**
 * Acesso à tabela integracao_tokens. Recebe a conexão por parâmetro (sem
 * "server-only" nem "@/lib/db") para ser usado tanto pelas rotas quanto pelo
 * CLI scripts/integracao-token.ts, que abre a própria conexão.
 */
export type Conexao = Pick<Pool | PoolClient, "query">;

export type TokenIntegracao = {
  id: number;
  nome: string;
  sistema: string;
  prefixo: string;
  escopos: Escopo[];
  criadoEm: Date;
  expiraEm: Date | null;
  revogadoEm: Date | null;
  ultimoUsoEm: Date | null;
  substituidoPor: number | null;
};

const COLUNAS = `id, nome, sistema, prefixo, escopos, criado_em AS "criadoEm", expira_em AS "expiraEm",
  revogado_em AS "revogadoEm", ultimo_uso_em AS "ultimoUsoEm", substituido_por AS "substituidoPor"`;

export type NovoToken = { nome: string; sistema: string; escopos: Escopo[]; expiraEm: Date | null };

/** Cria o token e devolve o texto em claro — única vez em que ele existe fora do cliente. */
export async function criarToken(
  conexao: Conexao,
  dados: NovoToken
): Promise<{ token: string; registro: TokenIntegracao }> {
  if (dados.escopos.length === 0) throw new Error("Informe ao menos um escopo.");
  const gerado = gerarToken();
  const { rows } = await conexao.query<TokenIntegracao>(
    `INSERT INTO integracao_tokens (nome, sistema, prefixo, hash_segredo, escopos, expira_em)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING ${COLUNAS}`,
    [dados.nome, dados.sistema, gerado.prefixo, gerado.hash, dados.escopos, dados.expiraEm]
  );
  return { token: gerado.token, registro: rows[0] };
}

export async function listarTokens(conexao: Conexao): Promise<TokenIntegracao[]> {
  const { rows } = await conexao.query<TokenIntegracao>(`SELECT ${COLUNAS} FROM integracao_tokens ORDER BY id`);
  return rows;
}

/** Revoga na hora. Idempotente: revogar de novo mantém a data original. */
export async function revogarToken(conexao: Conexao, id: number): Promise<TokenIntegracao | null> {
  const { rows } = await conexao.query<TokenIntegracao>(
    `UPDATE integracao_tokens SET revogado_em = COALESCE(revogado_em, now())
     WHERE id = $1 RETURNING ${COLUNAS}`,
    [id]
  );
  return rows[0] ?? null;
}

/**
 * Rotação: cria um token novo com o mesmo nome, sistema e escopos, e dá ao
 * antigo uma validade de `minutosConvivencia` (0 = expira já), para o sistema
 * cliente trocar a credencial sem parar. Tudo numa transação.
 */
export async function rotacionarToken(
  conexao: Pool,
  id: number,
  minutosConvivencia: number
): Promise<{ token: string; registro: TokenIntegracao; anterior: TokenIntegracao } | { erro: string }> {
  const cliente = await conexao.connect();
  try {
    await cliente.query("BEGIN");
    const { rows } = await cliente.query<TokenIntegracao>(
      `SELECT ${COLUNAS} FROM integracao_tokens WHERE id = $1 FOR UPDATE`,
      [id]
    );
    const atual = rows[0];
    if (!atual) {
      await cliente.query("ROLLBACK");
      return { erro: `Token ${id} não encontrado.` };
    }
    if (atual.revogadoEm || (atual.expiraEm && atual.expiraEm <= new Date())) {
      await cliente.query("ROLLBACK");
      return { erro: `Token ${id} já está revogado ou expirado; crie um novo.` };
    }
    const novo = await criarToken(cliente, {
      nome: atual.nome,
      sistema: atual.sistema,
      escopos: atual.escopos,
      expiraEm: null,
    });
    const anterior = await cliente.query<TokenIntegracao>(
      `UPDATE integracao_tokens
         SET expira_em = LEAST(COALESCE(expira_em, 'infinity'), now() + make_interval(mins => $2)),
             substituido_por = $3
       WHERE id = $1 RETURNING ${COLUNAS}`,
      [id, Math.max(0, Math.floor(minutosConvivencia)), novo.registro.id]
    );
    await cliente.query("COMMIT");
    return { ...novo, anterior: anterior.rows[0] };
  } catch (e) {
    await cliente.query("ROLLBACK");
    throw e;
  } finally {
    cliente.release();
  }
}

export type ResultadoAutenticacao =
  | { ok: true; token: TokenIntegracao }
  | { ok: false; motivo: "ausente" | "invalido" | "revogado" | "expirado" };

/**
 * Localiza pelo prefixo e confere o hash em tempo constante. Atualiza
 * ultimo_uso_em no máximo uma vez por minuto (evita uma escrita por requisição).
 */
export async function autenticarToken(conexao: Conexao, token: string | null): Promise<ResultadoAutenticacao> {
  if (!token) return { ok: false, motivo: "ausente" };
  const prefixo = extrairPrefixo(token);
  if (!prefixo) return { ok: false, motivo: "invalido" };

  const { rows } = await conexao.query<TokenIntegracao & { hashSegredo: string }>(
    `SELECT ${COLUNAS}, hash_segredo AS "hashSegredo" FROM integracao_tokens WHERE prefixo = $1`,
    [prefixo]
  );
  const linha = rows[0];
  if (!linha || !hashConfere(token, linha.hashSegredo)) return { ok: false, motivo: "invalido" };
  if (linha.revogadoEm) return { ok: false, motivo: "revogado" };
  if (linha.expiraEm && linha.expiraEm <= new Date()) return { ok: false, motivo: "expirado" };

  await conexao.query(
    `UPDATE integracao_tokens SET ultimo_uso_em = now()
     WHERE id = $1 AND (ultimo_uso_em IS NULL OR ultimo_uso_em < now() - interval '1 minute')`,
    [linha.id]
  );
  const { hashSegredo: _descartado, ...token_ } = linha;
  void _descartado;
  return { ok: true, token: token_ };
}
