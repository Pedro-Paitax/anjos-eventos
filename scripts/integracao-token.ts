/**
 * Gestão de tokens da API de integração (/api/integracao/v1).
 *
 *   npx tsx scripts/integracao-token.ts listar
 *   npx tsx scripts/integracao-token.ts criar --nome "Muse — teste" --sistema muse \
 *        --escopos clientes:ler,eventos:ler,agenda:ler,orcamentos:ler,eventos:escrever,orcamentos:escrever \
 *        [--expira-em-dias 30]
 *   npx tsx scripts/integracao-token.ts revogar --id 3
 *   npx tsx scripts/integracao-token.ts rotacionar --id 3 [--convivencia-minutos 1440]
 *
 * Usa DATABASE_URL do ambiente (nunca lê .env sozinho). O token em claro só
 * aparece na saída de `criar`/`rotacionar`: guarde-o no cofre do sistema
 * cliente; no banco fica apenas o hash. Para testar sem tocar em produção,
 * aponte DATABASE_URL para o Postgres de teste (docs/api-integracao/README.md).
 */
import { Pool } from "pg";
import { LISTA_ESCOPOS, validarEscopos } from "../src/lib/integracao/escopos";
import { criarToken, listarTokens, revogarToken, rotacionarToken } from "../src/lib/integracao/tokens-repositorio";

function argumento(nome: string): string | undefined {
  const i = process.argv.indexOf(`--${nome}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

function sair(mensagem: string): never {
  console.error(mensagem);
  process.exit(1);
}

function descreverBanco(url: string): string {
  try {
    const u = new URL(url);
    return `${u.hostname}:${u.port || "5432"}${u.pathname}`;
  } catch {
    return "(DATABASE_URL ilegível)";
  }
}

async function main() {
  const comando = process.argv[2];
  const url = process.env.DATABASE_URL;
  if (!comando || !["listar", "criar", "revogar", "rotacionar"].includes(comando)) {
    sair(`Uso: npx tsx scripts/integracao-token.ts <listar|criar|revogar|rotacionar> [opções]\nEscopos: ${LISTA_ESCOPOS.join(", ")}`);
  }
  if (!url) sair("Defina DATABASE_URL (banco onde os tokens ficam).");
  console.error(`Banco: ${descreverBanco(url)}`);

  const pool = new Pool({ connectionString: url, connectionTimeoutMillis: 5000 });
  try {
    if (comando === "listar") {
      const tokens = await listarTokens(pool);
      const agora = new Date();
      console.table(
        tokens.map((t) => ({
          id: t.id,
          nome: t.nome,
          sistema: t.sistema,
          prefixo: t.prefixo,
          escopos: t.escopos.join(","),
          situacao: t.revogadoEm ? "revogado" : t.expiraEm && t.expiraEm <= agora ? "expirado" : "ativo",
          expiraEm: t.expiraEm?.toISOString() ?? "-",
          ultimoUso: t.ultimoUsoEm?.toISOString() ?? "-",
          substituidoPor: t.substituidoPor ?? "-",
        }))
      );
      return;
    }

    if (comando === "criar") {
      const nome = argumento("nome")?.trim();
      const sistema = argumento("sistema")?.trim().toLowerCase();
      if (!nome || !sistema) sair("Informe --nome e --sistema.");
      const { validos, invalidos } = validarEscopos((argumento("escopos") ?? "").split(","));
      if (invalidos.length) sair(`Escopo(s) inválido(s): ${invalidos.join(", ")}. Válidos: ${LISTA_ESCOPOS.join(", ")}`);
      if (validos.length === 0) sair(`Informe --escopos (separados por vírgula). Válidos: ${LISTA_ESCOPOS.join(", ")}`);
      if (validos.includes("eventos:confirmar") && !validos.includes("eventos:escrever")) {
        sair("eventos:confirmar só funciona junto com eventos:escrever.");
      }
      const dias = argumento("expira-em-dias");
      const expiraEm = dias ? new Date(Date.now() + Number(dias) * 86_400_000) : null;
      if (dias && (!Number.isFinite(Number(dias)) || Number(dias) <= 0)) sair("--expira-em-dias deve ser um número > 0.");

      const { token, registro } = await criarToken(pool, { nome, sistema, escopos: validos, expiraEm });
      console.error(`Token ${registro.id} criado (prefixo ${registro.prefixo}, escopos ${registro.escopos.join(",")}).`);
      console.error("Guarde o valor abaixo agora: ele não pode ser recuperado depois.");
      console.log(token);
      return;
    }

    const id = Number(argumento("id"));
    if (!Number.isInteger(id) || id <= 0) sair("Informe --id (veja `listar`).");

    if (comando === "revogar") {
      const t = await revogarToken(pool, id);
      if (!t) sair(`Token ${id} não encontrado.`);
      console.error(`Token ${id} (${t.nome}) revogado em ${t.revogadoEm?.toISOString()}.`);
      return;
    }

    const convivencia = Number(argumento("convivencia-minutos") ?? 1440);
    if (!Number.isFinite(convivencia) || convivencia < 0) sair("--convivencia-minutos deve ser >= 0.");
    const r = await rotacionarToken(pool, id, convivencia);
    if ("erro" in r) sair(r.erro);
    console.error(
      `Token ${r.registro.id} criado no lugar do ${id}. O antigo vale até ${r.anterior.expiraEm?.toISOString()}.`
    );
    console.error("Guarde o valor abaixo agora: ele não pode ser recuperado depois.");
    console.log(r.token);
  } finally {
    await pool.end();
  }
}

main().catch((e) => sair(`Falhou: ${(e as Error).message}`));
