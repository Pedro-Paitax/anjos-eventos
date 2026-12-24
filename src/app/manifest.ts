import type { MetadataRoute } from "next";
import { COR_PWA } from "@/lib/pwa";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Anjos Eventos",
    short_name: "Anjos",
    description: "Central de Eventos: Buffet Senhor Churrasco, Anjos Cerimonial e Em Plena Natureza",
    lang: "pt-BR",
    display: "standalone",
    start_url: "/",
    scope: "/",
    theme_color: COR_PWA,
    background_color: COR_PWA,
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
