import { NextResponse } from "next/server";
import { especificacaoOpenApi } from "@/lib/integracao/openapi";

/**
 * Especificação OpenAPI 3.1 da API de integração. Pública de propósito: só
 * descreve contratos, com exemplos fictícios; nenhum dado do banco.
 */
export function GET() {
  return NextResponse.json(especificacaoOpenApi(), {
    headers: { "Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff" },
  });
}
