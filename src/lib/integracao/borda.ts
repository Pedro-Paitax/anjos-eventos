/**
 * Trava de borda do Cloudflare Tunnel (aplicada em src/proxy.ts).
 *
 * O túnel publica só /api/integracao/v1/*, mas o Next normaliza "../" e
 * "%2e%2e/" no caminho: /api/integracao/v1/../../login chegaria à tela de
 * login (sem senha) se a única barreira fosse o filtro de caminho do
 * cloudflared. Aqui a decisão é tomada sobre o caminho JÁ normalizado: o que
 * veio pela Cloudflare e não é da API de integração recebe 404.
 *
 * "Veio pela Cloudflare" = tem Cf-Connecting-Ip/Cf-Ray (a borda sempre põe)
 * ou o Host é o hostname público (INTEGRACAO_HOST_PUBLICO). O acesso normal
 * pela Tailscale não tem esses cabeçalhos e não é afetado.
 */
export const PREFIXO_API_INTEGRACAO = "/api/integracao/v1";

export function veioPeloTunel(cabecalhos: Headers, hostPublico: string | undefined): boolean {
  if (cabecalhos.has("cf-connecting-ip") || cabecalhos.has("cf-ray")) return true;
  if (!hostPublico) return false;
  const host = (cabecalhos.get("host") ?? "").toLowerCase().replace(/:\d+$/, "");
  return host === hostPublico.trim().toLowerCase();
}

export function bloquearNaBorda(pathname: string, cabecalhos: Headers, hostPublico: string | undefined): boolean {
  if (!veioPeloTunel(cabecalhos, hostPublico)) return false;
  return !(pathname === PREFIXO_API_INTEGRACAO || pathname.startsWith(`${PREFIXO_API_INTEGRACAO}/`));
}
