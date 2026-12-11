import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Formato do token: `anj_<prefixo>_<segredo>`
 * - prefixo: 12 caracteres hex, público, único (localiza a linha no banco);
 * - segredo: 32 bytes aleatórios em base64url (43 caracteres).
 * No banco fica só o SHA-256 do token inteiro. Funções puras: usadas pela
 * rota (autenticação) e pelo CLI (scripts/integracao-token.ts).
 */
const FORMATO = /^anj_([0-9a-f]{12})_([A-Za-z0-9_-]{43})$/;

export type TokenGerado = { token: string; prefixo: string; hash: string };

export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function gerarToken(): TokenGerado {
  const prefixo = randomBytes(6).toString("hex");
  const segredo = randomBytes(32).toString("base64url");
  const token = `anj_${prefixo}_${segredo}`;
  return { token, prefixo, hash: hashToken(token) };
}

/** Prefixo do token, ou null se o texto não tem o formato esperado. */
export function extrairPrefixo(token: string): string | null {
  return FORMATO.exec(token)?.[1] ?? null;
}

/** Lê `Authorization: Bearer <token>`; null se ausente ou malformado. */
export function lerBearer(cabecalho: string | null): string | null {
  if (!cabecalho) return null;
  const m = /^Bearer\s+(\S+)\s*$/i.exec(cabecalho);
  return m ? m[1] : null;
}

/** Compara o hash do token recebido com o guardado, em tempo constante. */
export function hashConfere(token: string, hashGuardado: string): boolean {
  const recebido = Buffer.from(hashToken(token), "hex");
  const esperado = Buffer.from(hashGuardado, "hex");
  return recebido.length === esperado.length && timingSafeEqual(recebido, esperado);
}
