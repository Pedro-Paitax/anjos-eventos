"use client";

import { useSyncExternalStore } from "react";
import { navegadorIphone, type NavegadorIphone } from "@/lib/pwa";

/** Evento só do Chromium; não está nos tipos do DOM. */
type EventoInstalacao = Event & { prompt: () => Promise<unknown> };

const CHAVE_DISPENSADA = "anjos:instrucao-instalar-dispensada";

// O navegador dispara o evento uma vez, talvez antes de o React montar: por isso o ouvinte fica no módulo.
let evento: EventoInstalacao | null = null;
let dispensada = false;
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach((ouvinte) => ouvinte());

function assinar(ouvinte: () => void) {
  ouvintes.add(ouvinte);
  return () => {
    ouvintes.delete(ouvinte);
  };
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // sem a faixa automática: quem oferece é o item do menu
    evento = e as EventoInstalacao;
    avisar();
  });
  window.addEventListener("appinstalled", () => {
    evento = null;
    avisar();
  });
}

function emStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function jaDispensada() {
  if (dispensada) return true;
  try {
    return localStorage.getItem(CHAVE_DISPENSADA) === "1";
  } catch {
    return false; // armazenamento bloqueado
  }
}

/** Instrução a mostrar no iPhone, ou null (outro aparelho, já instalado, já fechada, ou endereço sem HTTPS). */
export function useInstrucaoIphone(): NavegadorIphone | null {
  return useSyncExternalStore(
    assinar,
    // Sem HTTPS o ícone ficaria preso ao endereço provisório (IP do Tailscale): só orienta em contexto seguro.
    () => (!window.isSecureContext || emStandalone() || jaDispensada() ? null : navegadorIphone(navigator.userAgent)),
    () => null
  );
}

export function dispensarInstrucao() {
  dispensada = true;
  try {
    localStorage.setItem(CHAVE_DISPENSADA, "1");
  } catch {
    // Sem armazenamento, vale só até recarregar.
  }
  avisar();
}

/** true quando o navegador (Chrome do Android ou do computador) permite instalar pelo app. */
export function usePodeInstalar(): boolean {
  return useSyncExternalStore(
    assinar,
    () => evento !== null && !emStandalone(),
    () => false
  );
}

export async function instalar() {
  const atual = evento;
  evento = null; // o evento só pode ser usado uma vez
  avisar();
  await atual?.prompt();
}
