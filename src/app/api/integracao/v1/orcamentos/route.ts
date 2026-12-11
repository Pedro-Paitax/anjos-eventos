import { rotaIntegracao } from "@/lib/integracao/rota";
import { listarOrcamentosApi, obterOrcamentoApi } from "@/lib/integracao/consultas";
import { criarOrcamentoIntegracao } from "@/lib/integracao/escrita";
import { consultaOrcamentos, esquemaNovoOrcamento, parametrosDaUrl, validar } from "@/lib/integracao/validacao";

export const GET = rotaIntegracao({ operationId: "listarOrcamentos", escopos: ["orcamentos:ler"] }, async ({ request }) => {
  const filtro = validar(consultaOrcamentos, parametrosDaUrl(request));
  return { status: 200, corpo: { orcamentos: await listarOrcamentosApi(filtro) } };
});

/** Cria orçamento sempre em "Simulação"; aceitar/recusar/converter continua na tela. */
export const POST = rotaIntegracao(
  { operationId: "criarOrcamento", escopos: ["orcamentos:escrever"], escrita: true },
  async ({ corpo }) => {
    const dados = validar(esquemaNovoOrcamento, corpo);
    const id = await criarOrcamentoIntegracao(dados);
    return { status: 201, corpo: await obterOrcamentoApi(id), recurso: { tipo: "orcamento", id } };
  }
);
