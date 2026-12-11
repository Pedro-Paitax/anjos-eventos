import { rotaIntegracao } from "@/lib/integracao/rota";
import { obterOrcamentoApi } from "@/lib/integracao/consultas";
import { ErroApi } from "@/lib/integracao/erros";
import { parametroId, validar } from "@/lib/integracao/validacao";

export const GET = rotaIntegracao<{ id: string }>(
  { operationId: "obterOrcamento", escopos: ["orcamentos:ler"] },
  async (_ctx, params) => {
    const id = validar(parametroId, params.id);
    const orcamento = await obterOrcamentoApi(id);
    if (!orcamento) throw new ErroApi(404, "nao_encontrado", `Orçamento ${id} não encontrado.`);
    return { status: 200, corpo: orcamento };
  }
);
