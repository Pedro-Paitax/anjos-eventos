import { rotaIntegracao } from "@/lib/integracao/rota";
import { consultarDisponibilidadeApi } from "@/lib/integracao/consultas";
import { consultaDisponibilidade, parametrosDaUrl, validar } from "@/lib/integracao/validacao";

export const GET = rotaIntegracao(
  { operationId: "consultarDisponibilidade", escopos: ["agenda:ler"] },
  async ({ request }) => {
    const filtro = validar(consultaDisponibilidade, parametrosDaUrl(request));
    return { status: 200, corpo: await consultarDisponibilidadeApi(filtro.data, filtro.empresaId) };
  }
);
