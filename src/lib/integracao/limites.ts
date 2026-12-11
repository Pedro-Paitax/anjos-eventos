/** Limites da API de integração (em memória, por instância — src/lib/rate-limit.ts). */
export const LIMITES = {
  requisicoesPorIpPorMinuto: 300,
  requisicoesPorTokenPorMinuto: 120,
  escritasPorTokenPorMinuto: 30,
  tamanhoMaximoCorpoBytes: 64 * 1024,
} as const;
