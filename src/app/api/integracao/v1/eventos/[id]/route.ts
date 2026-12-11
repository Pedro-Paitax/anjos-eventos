import { rotaIntegracao } from "@/lib/integracao/rota";
import { obterEventoApi } from "@/lib/integracao/consultas";
import { ErroApi } from "@/lib/integracao/erros";
import { parametroId, validar } from "@/lib/integracao/validacao";

export const GET = rotaIntegracao<{ id: string }>(
  { operationId: "obterEvento", escopos: ["eventos:ler"] },
  async (_ctx, params) => {
    const id = validar(parametroId, params.id);
    const evento = await obterEventoApi(id);
    if (!evento) throw new ErroApi(404, "nao_encontrado", `Evento ${id} não encontrado.`);
    return { status: 200, corpo: evento };
  }
);
