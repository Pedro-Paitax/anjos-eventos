import { NextResponse, type NextRequest } from "next/server";
import { bloquearNaBorda } from "@/lib/integracao/borda";

/**
 * Única função do proxy: requisições que chegam pelo Cloudflare Tunnel só
 * alcançam a API de integração (ver src/lib/integracao/borda.ts). Não mexe em
 * autenticação nem no acesso pela Tailscale.
 */
export function proxy(request: NextRequest) {
  if (bloquearNaBorda(request.nextUrl.pathname, request.headers, process.env.INTEGRACAO_HOST_PUBLICO)) {
    return NextResponse.json(
      { erro: { codigo: "nao_encontrado", mensagem: "Recurso não encontrado." } },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }
  return NextResponse.next();
}
