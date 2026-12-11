/**
 * Regra de disponibilidade (decisão do Pedro em 2026-12-11): a data está
 * INDISPONÍVEL para uma empresa quando já existe evento "confirmado" dessa
 * empresa no mesmo dia. Eventos "orcado" aparecem como "em negociação" e não
 * bloqueiam. Função pura (sem banco), usada pela consulta e pela criação de
 * evento confirmado.
 */
export const DESCRICAO_REGRA_DISPONIBILIDADE =
  "Indisponível quando já existe evento confirmado da mesma empresa no mesmo dia. Eventos orçados (em negociação) não bloqueiam.";

export type EventoDoDia = {
  id: number;
  empresaId: number;
  cliente: string;
  status: string;
  tipoEvento: string | null;
  dataEvento: string;
};

type ResumoEvento = Omit<EventoDoDia, "empresaId" | "status">;

export type DisponibilidadeEmpresa = {
  empresaId: number;
  empresaNome: string;
  disponivel: boolean;
  eventosConfirmados: ResumoEvento[];
  eventosEmNegociacao: ResumoEvento[];
};

function resumir({ id, cliente, tipoEvento, dataEvento }: EventoDoDia): ResumoEvento {
  return { id, cliente, tipoEvento, dataEvento };
}

export function avaliarDisponibilidade(
  empresas: { id: number; nome: string }[],
  eventosDoDia: EventoDoDia[]
): { regra: string; empresas: DisponibilidadeEmpresa[] } {
  return {
    regra: DESCRICAO_REGRA_DISPONIBILIDADE,
    empresas: empresas.map((empresa) => {
      const daEmpresa = eventosDoDia.filter((e) => e.empresaId === empresa.id);
      const confirmados = daEmpresa.filter((e) => e.status === "confirmado");
      return {
        empresaId: empresa.id,
        empresaNome: empresa.nome,
        disponivel: confirmados.length === 0,
        eventosConfirmados: confirmados.map(resumir),
        eventosEmNegociacao: daEmpresa.filter((e) => e.status === "orcado").map(resumir),
      };
    }),
  };
}
