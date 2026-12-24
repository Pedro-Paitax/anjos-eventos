/// <reference lib="webworker" />
import {
  CacheableResponsePlugin,
  CacheFirst,
  ExpirationPlugin,
  NetworkOnly,
  Serwist,
  type PrecacheEntry,
  type SerwistGlobalConfig,
} from "serwist";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}
declare const self: ServiceWorkerGlobalScope;

// Regra do Pedro: dado ausente é melhor que dado desatualizado. As páginas trazem agenda, contratos
// e orçamentos no HTML, então nenhuma página é guardada: vem da rede ou cai em /offline.
// API, dados de navegação (RSC), Server Actions e todo POST/PUT/DELETE não têm regra aqui:
// passam direto para a rede, sem cache. Não usar o `defaultCache` do Serwist: ele guarda páginas e API.
const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST, // só a página /offline (src/app/serwist/[path]/route.ts)
  skipWaiting: false, // a versão nova espera o clique em "Atualizar" (components/pwa/aviso-atualizacao.tsx)
  clientsClaim: true,
  runtimeCaching: [
    {
      // JS, CSS e fontes do build: o nome muda quando o conteúdo muda.
      matcher: ({ sameOrigin, url }) => sameOrigin && url.pathname.startsWith("/_next/static/"),
      handler: new CacheFirst({
        cacheName: "estaticos",
        plugins: [
          new CacheableResponsePlugin({ statuses: [200] }),
          new ExpirationPlugin({ maxEntries: 200, maxAgeSeconds: 30 * 24 * 60 * 60 }),
        ],
      }),
    },
    {
      matcher: ({ sameOrigin, url }) => sameOrigin && url.pathname.startsWith("/icons/"),
      handler: new CacheFirst({
        cacheName: "icones",
        plugins: [
          new CacheableResponsePlugin({ statuses: [200] }),
          new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 7 * 24 * 60 * 60 }),
        ],
      }),
    },
    { matcher: ({ request }) => request.mode === "navigate", handler: new NetworkOnly() },
  ],
  fallbacks: {
    entries: [{ url: "/offline", matcher: ({ request }) => request.mode === "navigate" }],
  },
});

serwist.addEventListeners();
