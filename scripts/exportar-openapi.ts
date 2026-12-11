/**
 * Exporta a especificação OpenAPI da API de integração para
 * docs/api-integracao/openapi.json (a mesma servida em /api/integracao/v1/openapi.json).
 *
 *   npx tsx scripts/exportar-openapi.ts [url-base]
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { especificacaoOpenApi, URL_BASE_PADRAO } from "../src/lib/integracao/openapi";

const destino = "docs/api-integracao/openapi.json";
mkdirSync("docs/api-integracao", { recursive: true });
writeFileSync(destino, `${JSON.stringify(especificacaoOpenApi(process.argv[2] ?? URL_BASE_PADRAO), null, 2)}\n`);
console.log(`OpenAPI exportada em ${destino}`);
