import { randomUUID } from "node:crypto";
import { createSerwistRoute } from "@serwist/turbopack";

// Gera /serwist/sw.js no build (rota estática: sai no standalone e na imagem Docker).
// A revisão muda a cada build; é ela que faz o navegador perceber que há versão nova.
export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } = createSerwistRoute({
  swSrc: "src/app/sw.ts",
  globPatterns: [], // nada de pré-cache do build inteiro: os estáticos entram no cache conforme o uso
  additionalPrecacheEntries: [{ url: "/offline", revision: randomUUID() }],
  useNativeEsbuild: true,
});
