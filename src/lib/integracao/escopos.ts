/**
 * Escopos da API de integração. Leitura e escrita são independentes: um token
 * só de leitura nunca grava, e um token de escrita não lê sem o escopo de leitura.
 *
 * `eventos:confirmar` é separado de `eventos:escrever` porque um evento
 * confirmado do Senhor Churrasco entra nas automações de WhatsApp (lembrete de
 * 7 dias e Ordem de Ação, src/lib/automacao-whatsapp.ts). Quem cria só
 * pré-reservas ("orcado") não precisa dele.
 */
export const ESCOPOS = {
  "clientes:ler": "Consultar clientes (agregados de eventos e orçamentos).",
  "eventos:ler": "Consultar eventos.",
  "agenda:ler": "Consultar agenda e disponibilidade de datas.",
  "orcamentos:ler": "Consultar orçamentos.",
  "eventos:escrever": "Criar eventos com status \"orcado\" (pré-reserva).",
  "eventos:confirmar": "Criar eventos já com status \"confirmado\" (exige também eventos:escrever).",
  "orcamentos:escrever": "Criar orçamentos (sempre em \"Simulação\").",
} as const;

export type Escopo = keyof typeof ESCOPOS;

export const LISTA_ESCOPOS = Object.keys(ESCOPOS) as Escopo[];

export const ESCOPOS_LEITURA: Escopo[] = ["clientes:ler", "eventos:ler", "agenda:ler", "orcamentos:ler"];

export function ehEscopo(valor: string): valor is Escopo {
  return Object.hasOwn(ESCOPOS, valor);
}

/** Valida uma lista vinda do CLI; devolve os inválidos para a mensagem de erro. */
export function validarEscopos(valores: string[]): { validos: Escopo[]; invalidos: string[] } {
  const validos: Escopo[] = [];
  const invalidos: string[] = [];
  for (const v of valores.map((s) => s.trim()).filter(Boolean)) {
    if (ehEscopo(v)) {
      if (!validos.includes(v)) validos.push(v);
    } else {
      invalidos.push(v);
    }
  }
  return { validos, invalidos };
}
