import { rotaIntegracao } from "@/lib/integracao/rota";
import { listarEmpresasApi } from "@/lib/integracao/consultas";

/** Lista as empresas do grupo (ids usados em todo o resto da API). Qualquer token válido. */
export const GET = rotaIntegracao({ operationId: "listarEmpresas", escopos: [] }, async () => ({
  status: 200,
  corpo: { empresas: await listarEmpresasApi() },
}));
