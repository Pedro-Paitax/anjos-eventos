import { z } from "zod";
import { dataEventoParaGravar } from "@/lib/data-evento";
import { erroValidacao } from "./erros";

/**
 * Esquemas de entrada da API de integração. Objetos estritos: campo
 * desconhecido é recusado (pega erro de digitação do sistema cliente em vez
 * de ignorar o dado em silêncio). Regras que dependem da empresa (preço por
 * pessoa x valor negociado) ficam em escrita.ts, que conhece o nome da empresa.
 */

const textoObrigatorio = (max: number) => z.string().trim().min(1).max(max);
/** Texto opcional: "" e só espaços viram null. */
const textoOpcional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));

const DATA = /^\d{4}-\d{2}-\d{2}$/;
function dataValida(texto: string): boolean {
  if (!DATA.test(texto)) return false;
  const d = new Date(`${texto}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === texto;
}
export const data = z.string().refine(dataValida, "Data inválida (use AAAA-MM-DD).");

const dataHoraEvento = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Use AAAA-MM-DDTHH:MM (horário de Curitiba, sem fuso).")
  .refine((v) => dataEventoParaGravar(v) !== null, "Data e hora inexistentes.");

const hora = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM (00:00 a 23:59).")
  .nullish()
  .transform((v) => v ?? null);

const telefone = z
  .string()
  .trim()
  .max(30)
  .refine((v) => {
    const digitos = v.replace(/\D/g, "").length;
    return digitos >= 10 && digitos <= 13;
  }, "Telefone com DDD: 10 a 13 dígitos (ex.: +55 41 99999-0000).")
  .nullish()
  .transform((v) => v ?? null);

const quantidade = z.number().int().min(0).max(5000);
const quantidadeOpcional = quantidade.nullish().transform((v) => v ?? null);

const dinheiro = z
  .number()
  .min(0)
  .max(10_000_000)
  .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, "Máximo de 2 casas decimais.");
const dinheiroOpcional = dinheiro.nullish().transform((v) => v ?? null);

const id = z.number().int().positive().max(2_147_483_647);

function totalConvidados(d: { qtdAdultos: number; qtdCriancasAte5: number; qtdCriancas5a10: number }) {
  return d.qtdAdultos + d.qtdCriancasAte5 + d.qtdCriancas5a10;
}

export const esquemaNovoEvento = z
  .strictObject({
    empresaId: id,
    cliente: textoObrigatorio(200),
    status: z.enum(["orcado", "confirmado"]),
    dataEvento: dataHoraEvento,
    contato: textoOpcional(200),
    telefone,
    enderecoEvento: textoOpcional(300),
    tipoEvento: textoOpcional(100),
    horaChegadaEquipe: hora,
    horaAperitivo: hora,
    horaAlmoco: hora,
    horaEncerramento: hora,
    qtdAdultos: quantidade,
    qtdCriancasAte5: quantidade.default(0),
    qtdCriancas5a10: quantidade.default(0),
    qtdFornecedores: quantidadeOpcional,
    precoPessoa: dinheiroOpcional,
    qtdGarcons: quantidadeOpcional,
    valorGarcom: dinheiroOpcional,
    regiaoMetropolitanaCuritiba: z.boolean().default(false),
    valor: dinheiroOpcional,
    qtdCopeiras: quantidadeOpcional,
    prazoPagamento: data.nullish().transform((v) => v ?? null),
    cardapioEntrada: textoOpcional(1000),
    cardapioCarnes: textoOpcional(1000),
    cardapioAcompanhamentos: textoOpcional(1000),
    cardapioSaladas: textoOpcional(1000),
    cardapioBebidas: textoOpcional(1000),
    cardapioSobremesa: textoOpcional(1000),
    observacoes: textoOpcional(2000),
  })
  .refine((d) => totalConvidados(d) > 0, {
    path: ["qtdAdultos"],
    message: "Informe ao menos 1 convidado (adultos ou crianças).",
  });

export type NovoEvento = z.output<typeof esquemaNovoEvento>;

export const esquemaNovoOrcamento = z
  .strictObject({
    empresaId: id,
    clienteNome: textoObrigatorio(200),
    qtdAdultos: quantidade,
    qtdCriancasAte5: quantidade.default(0),
    qtdCriancas5a10: quantidade.default(0),
    /** Só Buffet Senhor Churrasco (obrigatório para ele). */
    precoPessoa: dinheiroOpcional,
    preparoIds: z.array(id).max(100).default([]),
    usarPrecoFixoModelo: z.boolean().default(false),
    qtdGarcons: quantidadeOpcional,
    valorGarcom: dinheiroOpcional,
    regiaoMetropolitanaCuritiba: z.boolean().default(false),
    /** Demais empresas (obrigatório para elas). */
    valorNegociado: dinheiroOpcional,
  })
  .refine((d) => totalConvidados(d) > 0, {
    path: ["qtdAdultos"],
    message: "Informe ao menos 1 convidado (adultos ou crianças).",
  });

export type NovoOrcamento = z.output<typeof esquemaNovoOrcamento>;

// ---------- Parâmetros de consulta (query string) ----------

const idConsulta = z.coerce.number().int().positive().max(2_147_483_647);
const limite = (padrao: number, maximo: number) => z.coerce.number().int().min(1).max(maximo).default(padrao);
const booleano = z
  .enum(["true", "false"])
  .default("false")
  .transform((v) => v === "true");

function diasEntre(de: string, ate: string): number {
  return (Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000;
}

export const STATUS_EVENTO = ["orcado", "confirmado", "realizado", "cancelado"] as const;
export const STATUS_ORCAMENTO = ["Simulação", "Enviado", "Aceito", "Recusado"] as const;

const listaStatusEvento = z
  .string()
  .transform((v) => v.split(",").map((s) => s.trim()).filter(Boolean))
  .pipe(z.array(z.enum(STATUS_EVENTO)).min(1))
  .optional();

export const consultaEventos = z
  .strictObject({
    de: data,
    ate: data,
    empresaId: idConsulta.optional(),
    status: listaStatusEvento,
    cliente: z.string().trim().min(2).max(100).optional(),
    limite: limite(100, 500),
  })
  .refine((q) => diasEntre(q.de, q.ate) >= 0 && diasEntre(q.de, q.ate) <= 400, {
    path: ["ate"],
    message: "Intervalo inválido: 'ate' deve ser igual ou depois de 'de', no máximo 400 dias.",
  });

export const consultaAgenda = z
  .strictObject({
    de: data,
    ate: data,
    empresaId: idConsulta.optional(),
    incluirCancelados: booleano,
  })
  .refine((q) => diasEntre(q.de, q.ate) >= 0 && diasEntre(q.de, q.ate) <= 92, {
    path: ["ate"],
    message: "Intervalo inválido: 'ate' deve ser igual ou depois de 'de', no máximo 92 dias.",
  });

export const consultaDisponibilidade = z.strictObject({
  data,
  empresaId: idConsulta.optional(),
});

export const consultaClientes = z.strictObject({
  busca: z.string().trim().min(2).max(100).optional(),
  limite: limite(50, 200),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

export const consultaOrcamentos = z.strictObject({
  status: z.enum(STATUS_ORCAMENTO).optional(),
  empresaId: idConsulta.optional(),
  cliente: z.string().trim().min(2).max(100).optional(),
  limite: limite(50, 200),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

export const parametroId = idConsulta;

/** Valida e devolve os dados, ou lança ErroApi 422 com os campos problemáticos. */
export function validar<T extends z.ZodType>(esquema: T, entrada: unknown): z.output<T> {
  const r = esquema.safeParse(entrada);
  if (!r.success) throw erroValidacao(r.error.issues);
  return r.data;
}

export function parametrosDaUrl(request: Request): Record<string, string> {
  return Object.fromEntries(new URL(request.url).searchParams.entries());
}
