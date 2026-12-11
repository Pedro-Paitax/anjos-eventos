import "server-only";
import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { obterIpCliente, verificarRateLimit } from "@/lib/rate-limit";
import type { Escopo } from "./escopos";
import { ErroApi, corpoErro } from "./erros";
import { lerBearer } from "./token-formato";
import { autenticarToken, type TokenIntegracao } from "./tokens-repositorio";
import { concluir, hashCorpo, lerChaveIdempotencia, liberar, reservar } from "./idempotencia";
import { registrarAuditoria } from "./auditoria";
import { LIMITES } from "./limites";

/**
 * Envelope de toda rota /api/integracao/v1. A ordem é fixa:
 * limite por IP → token Bearer → escopo → limite por token → (POST:
 * Idempotency-Key + JSON + reserva) → operação → auditoria.
 *
 * Rate limit em memória (src/lib/rate-limit.ts), válido para a instância
 * única do PM2 em produção. Atrás do Cloudflare Tunnel o IP real chega em
 * X-Forwarded-For, que o cloudflared preenche.
 */
export { LIMITES };

const JANELA_MS = 60_000;
const CABECALHOS_PADRAO = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

export type ContextoIntegracao = {
  request: Request;
  token: TokenIntegracao;
  /** Corpo JSON já lido (só nas rotas de escrita). */
  corpo: unknown;
  /** Lança 403 se o token não tiver o escopo (para escopos que dependem do corpo). */
  exigirEscopo: (escopo: Escopo) => void;
};

export type ResultadoIntegracao = {
  status: number;
  corpo: unknown;
  recurso?: { tipo: "evento" | "orcamento"; id: number };
};

type Opcoes = {
  operationId: string;
  /** Todos obrigatórios. Lista vazia = qualquer token válido. */
  escopos: Escopo[];
  escrita?: boolean;
};

function verificarLimite(chave: string, limite: number) {
  const r = verificarRateLimit(chave, limite, JANELA_MS);
  if (!r.permitido) {
    throw new ErroApi(
      429,
      "limite_requisicoes",
      `Limite de ${limite} requisições por minuto atingido. Tente de novo em ${r.retryAfterSegundos} s.`,
      undefined,
      { "Retry-After": String(r.retryAfterSegundos) }
    );
  }
}

function erroEscopo(faltando: Escopo[]): ErroApi {
  return new ErroApi(403, "escopo_insuficiente", "O token não tem permissão para esta operação.", {
    escoposNecessarios: faltando,
  });
}

async function lerCorpoJson(request: Request): Promise<unknown> {
  const tipo = request.headers.get("content-type") ?? "";
  if (!/^application\/json\b/i.test(tipo)) {
    throw new ErroApi(400, "json_invalido", "Envie o corpo como JSON (Content-Type: application/json).");
  }
  const texto = await request.text();
  if (Buffer.byteLength(texto, "utf8") > LIMITES.tamanhoMaximoCorpoBytes) {
    throw new ErroApi(413, "json_invalido", `Corpo maior que ${LIMITES.tamanhoMaximoCorpoBytes / 1024} KB.`);
  }
  try {
    return JSON.parse(texto);
  } catch {
    throw new ErroApi(400, "json_invalido", "Corpo não é um JSON válido.");
  }
}

export function rotaIntegracao<P extends Record<string, string> = Record<string, never>>(
  opcoes: Opcoes,
  executar: (ctx: ContextoIntegracao, params: P) => Promise<ResultadoIntegracao>
) {
  return async function handler(request: Request, contexto: { params: Promise<P> }): Promise<Response> {
    const inicio = Date.now();
    const rota = new URL(request.url).pathname;
    // Atrás do Cloudflare Tunnel, Cf-Connecting-Ip é definido pela Cloudflare (o cliente não consegue forjar);
    // fora do túnel (Tailscale, testes) cai no critério padrão do projeto.
    const ip = request.headers.get("cf-connecting-ip")?.trim() || obterIpCliente(request);
    let tokenId: number | null = null;
    let chave: string | null = null;
    let reservaId: number | null = null;
    let detalhe: Record<string, unknown> | null = null;
    let recurso: ResultadoIntegracao["recurso"] | null = null;
    let status: number;
    /** JSON já serializado: o mesmo texto vai para o cliente e para a idempotência. */
    let textoResposta: string;
    const cabecalhos: Record<string, string> = { ...CABECALHOS_PADRAO };

    try {
      verificarLimite(`integracao:ip:${ip}`, LIMITES.requisicoesPorIpPorMinuto);

      const autenticacao = await autenticarToken(pool, lerBearer(request.headers.get("authorization")));
      if (!autenticacao.ok) {
        detalhe = { motivo: autenticacao.motivo };
        throw new ErroApi(401, "nao_autenticado", "Token ausente, inválido, revogado ou expirado.", undefined, {
          "WWW-Authenticate": 'Bearer realm="anjos-eventos-integracao"',
        });
      }
      const token = autenticacao.token;
      tokenId = token.id;

      const faltando = opcoes.escopos.filter((e) => !token.escopos.includes(e));
      if (faltando.length > 0) throw erroEscopo(faltando);

      verificarLimite(`integracao:token:${token.id}`, LIMITES.requisicoesPorTokenPorMinuto);

      let corpo: unknown = undefined;
      if (opcoes.escrita) {
        verificarLimite(`integracao:escrita:${token.id}`, LIMITES.escritasPorTokenPorMinuto);
        chave = lerChaveIdempotencia(request);
        corpo = await lerCorpoJson(request);
        detalhe = { corpo };
        const reserva = await reservar(token.id, chave, opcoes.operationId, hashCorpo(corpo));
        if (reserva.tipo === "repetida") {
          detalhe.repeticao = true;
          cabecalhos["Idempotent-Replayed"] = "true";
          status = reserva.statusHttp;
          textoResposta = reserva.resposta;
          return await finalizar();
        }
        reservaId = reserva.id;
      }

      const params = await contexto.params;
      const resultado = await executar(
        {
          request,
          token,
          corpo,
          exigirEscopo: (escopo) => {
            if (!token.escopos.includes(escopo)) throw erroEscopo([escopo]);
          },
        },
        params
      );
      recurso = resultado.recurso ?? null;
      status = resultado.status;
      textoResposta = JSON.stringify(resultado.corpo);
      if (reservaId != null) await concluir(reservaId, status, textoResposta);
    } catch (e) {
      let erro: ErroApi;
      if (e instanceof ErroApi) {
        erro = e;
      } else {
        console.error(`[integracao] ${opcoes.operationId} falhou:`, e);
        erro = new ErroApi(
          500,
          "erro_interno",
          "Erro interno. Repita com a mesma Idempotency-Key; se o registro já tiver sido criado, a API responde 409 com o id existente."
        );
      }
      if (reservaId != null) {
        await liberar(reservaId).catch((err) => console.error("[integracao] falha ao liberar idempotência:", err));
      }
      detalhe = { ...(detalhe ?? {}), erro: { codigo: erro.codigo, mensagem: erro.message } };
      status = erro.status;
      textoResposta = JSON.stringify(corpoErro(erro));
      Object.assign(cabecalhos, erro.cabecalhos ?? {});
    }
    return finalizar();

    async function finalizar(): Promise<Response> {
      await registrarAuditoria({
        tokenId,
        metodo: request.method,
        rota,
        operationId: opcoes.operationId,
        statusHttp: status,
        ip,
        idempotencyKey: chave,
        recursoTipo: recurso?.tipo ?? null,
        recursoId: recurso?.id ?? null,
        detalhe,
        duracaoMs: Date.now() - inicio,
      });
      return new NextResponse(textoResposta, {
        status,
        headers: { ...cabecalhos, "Content-Type": "application/json" },
      });
    }
  };
}
