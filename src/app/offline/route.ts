import { readFile } from "node:fs/promises";
import path from "node:path";
import { COR_PWA } from "@/lib/pwa";

// Página "sem internet" que o service worker guarda no aparelho. É um HTML sozinho, e não um page.tsx,
// porque o layout põe o nome do usuário na página e ela dependeria dos arquivos JS do build.
export const dynamic = "force-static";

export async function GET() {
  const fonte = await readFile(path.join(process.cwd(), "src/app/fonts/bricolage-grotesque-700-normal.woff2"));

  // Cores do Brasa (globals.css): fundo, texto, texto-suave, brasa, sobre-brasa, foco.
  const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="${COR_PWA}">
<title>Sem internet · Anjos Eventos</title>
<style>
@font-face{font-family:Bricolage;font-weight:700;src:url(data:font/woff2;base64,${fonte.toString("base64")}) format("woff2")}
*{box-sizing:border-box;margin:0}
body{min-height:100vh;min-height:100dvh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:24px;padding:calc(24px + env(safe-area-inset-top)) 24px calc(24px + env(safe-area-inset-bottom));background:#151210;color:#f4eee8;font:400 16px/1.5 system-ui,sans-serif;text-align:center}
body::before{content:"";position:fixed;inset:0 0 auto;height:env(safe-area-inset-top);background:${COR_PWA}}
.marca{display:inline-flex;align-items:center;gap:10px;font:700 20px/1 Bricolage,system-ui,sans-serif}
.marca::before{content:"";width:12px;height:12px;border-radius:50%;background:#f2753f}
h1{font:700 32px/1.05 Bricolage,system-ui,sans-serif;letter-spacing:-.025em}
.texto{max-width:20rem;color:#b9ada2}
button{min-height:44px;padding:0 20px;border:0;border-radius:12px;background:#f2753f;color:#1a0e08;font:600 15px/1 system-ui,sans-serif;cursor:pointer}
button:focus-visible{outline:2px solid #ffc089;outline-offset:2px}
</style>
</head>
<body>
<p class="marca">Anjos Eventos</p>
<main style="display:contents">
<h1>Sem internet</h1>
<p class="texto">Agenda, contratos e orçamentos só aparecem com conexão, para você nunca ver um dado desatualizado.</p>
<button type="button" onclick="location.pathname==='/offline'?location.assign('/'):location.reload()">Tentar de novo</button>
</main>
</body>
</html>`;

  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
