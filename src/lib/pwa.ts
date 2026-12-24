/** Bordô da marca: manifest, themeColor e faixa da barra de status. Igual ao FUNDO de scripts/generate-icons.mjs. */
export const COR_PWA = "#702B2C";

export type NavegadorIphone = "chrome" | "safari";

/** Navegador do iPhone que sabemos orientar; null para o resto (Android, desktop, iPad, navegador embutido de app). */
export function navegadorIphone(userAgent: string): NavegadorIphone | null {
  if (!/iPhone|iPod/.test(userAgent)) return null;
  if (/CriOS\//.test(userAgent)) return "chrome";
  // Todo navegador do iOS usa o WebKit: só é o Safari se tiver "Version/" e nenhuma marca de outro.
  if (/FxiOS|EdgiOS|OPiOS|OPT\/|GSA\/|DuckDuckGo|Instagram|FBA[NV]/.test(userAgent)) return null;
  return /Version\/.+Safari\//.test(userAgent) ? "safari" : null;
}

/** URL base do app (NEXT_PUBLIC_APP_URL). Ausente ou inválida: undefined, sem derrubar o app. */
export function urlBase(valor: string | undefined): URL | undefined {
  return valor && URL.canParse(valor) ? new URL(valor) : undefined;
}
