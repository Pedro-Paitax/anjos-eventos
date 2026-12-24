import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { AvisosPwa } from "@/components/pwa/avisos-pwa";
import { Shell } from "@/components/shell";
import { COR_PWA, urlBase } from "@/lib/pwa";
import { obterUsuarioAtual } from "@/lib/usuario-atual";

// Fontes locais (src/app/fonts/): o build não depende de rede. Fraunces e Archivo
// são as fontes antigas, as mesmas variáveis (100-900) que o build com Google Fonts gerava (só o recorte latino);
// a Ficha Técnica depende delas, então os nomes --font-fraunces/--font-archivo ficam.
const fraunces = localFont({
  variable: "--font-fraunces",
  src: [
    { path: "./fonts/fraunces-latin-normal.woff2", weight: "100 900", style: "normal" },
    { path: "./fonts/fraunces-latin-italic.woff2", weight: "100 900", style: "italic" },
  ],
});

const archivo = localFont({
  variable: "--font-archivo",
  src: [{ path: "./fonts/archivo-latin-normal.woff2", weight: "100 900", style: "normal" }],
});

// Fontes do redesign (direção Brasa). O shell (marca e menu) as usa em toda página, então com preload.
const bricolage = localFont({
  variable: "--font-bricolage",
  src: [
    { path: "./fonts/bricolage-grotesque-600-normal.woff2", weight: "600", style: "normal" },
    { path: "./fonts/bricolage-grotesque-700-normal.woff2", weight: "700", style: "normal" },
  ],
});

const instrument = localFont({
  variable: "--font-instrument",
  src: [
    { path: "./fonts/instrument-sans-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/instrument-sans-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fonts/instrument-sans-600-normal.woff2", weight: "600", style: "normal" },
  ],
});

// viewport-fit=cover: sem isso o env(safe-area-inset-*) da barra de abas vale sempre 0.
export const viewport: Viewport = { viewportFit: "cover", themeColor: COR_PWA };

export const metadata: Metadata = {
  metadataBase: urlBase(process.env.NEXT_PUBLIC_APP_URL),
  title: { default: "Anjos Eventos", template: "%s · Anjos Eventos" },
  description:
    "Central de Eventos — Buffet Senhor Churrasco, Anjos Cerimonial, Em Plena Natureza",
  // black-translucent: o app ocupa a tela toda; a faixa bordô do <body> fica atrás da barra de status.
  appleWebApp: { capable: true, title: "Anjos", statusBarStyle: "black-translucent" },
  // O Next só emite `mobile-web-app-capable`; iPhones mais antigos leem o nome com `apple-`.
  other: { "apple-mobile-web-app-capable": "yes" },
  icons: { apple: { url: "/icons/apple-touch-icon.png", sizes: "180x180" } },
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Só para exibir o nome no header; a proteção das páginas continua em cada página.
  const usuario = await obterUsuarioAtual().catch(() => null);
  return (
    <html
      lang="pt-BR"
      className={`${fraunces.variable} ${archivo.variable} ${bricolage.variable} ${instrument.variable} h-full`}
    >
      <body className="flex min-h-full flex-col bg-fundo pt-[env(safe-area-inset-top)] text-texto antialiased print:pt-0">
        {/* Atrás do relógio do iPhone no app instalado; no navegador a altura é 0. */}
        <div
          aria-hidden="true"
          className="fixed inset-x-0 top-0 z-(--z-shell) h-[env(safe-area-inset-top)] print:hidden"
          style={{ backgroundColor: COR_PWA }}
        />
        <Shell nomeUsuario={usuario?.nome}>{children}</Shell>
        <AvisosPwa />
      </body>
    </html>
  );
}
