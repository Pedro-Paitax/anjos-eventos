import { rotaIntegracao } from "@/lib/integracao/rota";
import { listarEventosApi, obterEventoApi } from "@/lib/integracao/consultas";
import { criarEventoIntegracao } from "@/lib/integracao/escrita";
import { consultaEventos, esquemaNovoEvento, parametrosDaUrl, validar } from "@/lib/integracao/validacao";

export const GET = rotaIntegracao({ operationId: "listarEventos", escopos: ["eventos:ler"] }, async ({ request }) => {
  const filtro = validar(consultaEventos, parametrosDaUrl(request));
  return { status: 200, corpo: { eventos: await listarEventosApi(filtro) } };
});

/**
 * Cria evento "orcado" (pré-reserva) ou "confirmado", conforme o corpo.
 * "confirmado" exige o escopo eventos:confirmar e data livre para a empresa.
 */
export const POST = rotaIntegracao(
  { operationId: "criarEvento", escopos: ["eventos:escrever"], escrita: true },
  async ({ corpo, exigirEscopo }) => {
    const dados = validar(esquemaNovoEvento, corpo);
    const id = await criarEventoIntegracao(dados, exigirEscopo);
    return { status: 201, corpo: await obterEventoApi(id), recurso: { tipo: "evento", id } };
  }
);
