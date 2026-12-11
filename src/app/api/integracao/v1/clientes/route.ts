import { rotaIntegracao } from "@/lib/integracao/rota";
import { listarClientesApi } from "@/lib/integracao/consultas";
import { consultaClientes, parametrosDaUrl, validar } from "@/lib/integracao/validacao";

export const GET = rotaIntegracao({ operationId: "listarClientes", escopos: ["clientes:ler"] }, async ({ request }) => {
  const filtro = validar(consultaClientes, parametrosDaUrl(request));
  return { status: 200, corpo: await listarClientesApi(filtro) };
});
