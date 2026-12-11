import { rotaIntegracao } from "@/lib/integracao/rota";
import { obterAgendaApi } from "@/lib/integracao/consultas";
import { consultaAgenda, parametrosDaUrl, validar } from "@/lib/integracao/validacao";

export const GET = rotaIntegracao({ operationId: "obterAgenda", escopos: ["agenda:ler"] }, async ({ request }) => {
  const filtro = validar(consultaAgenda, parametrosDaUrl(request));
  return { status: 200, corpo: await obterAgendaApi(filtro) };
});
