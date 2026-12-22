"use client";

import { SerwistProvider, useSerwist } from "@serwist/turbopack/react";
import { useEffect, useState, type ReactNode } from "react";
import { Botao } from "@/components/botao";
import { dispensarInstrucao, useInstrucaoIphone } from "@/components/pwa/instalacao";

const EM_DESENVOLVIMENTO = process.env.NODE_ENV !== "production";

const INSTRUCOES = {
  chrome: "Toque em Compartilhar na barra de endereço → Adicionar à Tela de Início",
  safari: "Toque em Compartilhar na barra inferior → Adicionar à Tela de Início",
} as const;

function Aviso({ children, onFechar }: { children: ReactNode; onFechar: () => void }) {
  return (
    <div
      role="status"
      className="pointer-events-auto flex w-full max-w-md items-center gap-2 rounded-linha border border-borda-forte bg-elevada py-1.5 pl-4 pr-1.5 text-sm text-texto shadow-barra"
    >
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2">{children}</div>
      <button
        type="button"
        onClick={onFechar}
        aria-label="Fechar aviso"
        className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-controle text-texto-suave hover:text-texto focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foco"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" width={20} height={20} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round">
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      </button>
    </div>
  );
}

function AvisoAtualizacao() {
  const { serwist } = useSerwist();
  const [disponivel, setDisponivel] = useState(false);

  useEffect(() => {
    if (!serwist) return;
    const aoEsperar = () => setDisponivel(true);
    // O app instalado fica aberto por dias sem recarregar: procura versão nova ao voltar para ele.
    const aoVoltar = () => {
      if (document.visibilityState === "visible") void serwist.update().catch(() => {});
    };
    serwist.addEventListener("waiting", aoEsperar);
    document.addEventListener("visibilitychange", aoVoltar);
    return () => {
      serwist.removeEventListener("waiting", aoEsperar);
      document.removeEventListener("visibilitychange", aoVoltar);
    };
  }, [serwist]);

  async function atualizar() {
    const registro = await navigator.serviceWorker.getRegistration();
    if (!registro?.waiting) {
      // Outra aba já ativou a versão nova.
      window.location.reload();
      return;
    }
    // Só recarrega aqui, depois do clique, quando a versão nova assume.
    navigator.serviceWorker.addEventListener("controllerchange", () => window.location.reload(), { once: true });
    registro.waiting.postMessage({ type: "SKIP_WAITING" });
  }

  if (!disponivel) return null;
  return (
    <Aviso onFechar={() => setDisponivel(false)}>
      <span>Nova versão disponível</span>
      <span aria-hidden="true">·</span>
      <Botao variante="link" tamanho="sm" onClick={() => void atualizar()}>
        Atualizar
      </Botao>
    </Aviso>
  );
}

function InstrucaoIphone() {
  const navegador = useInstrucaoIphone();
  if (!navegador) return null;
  return (
    <Aviso onFechar={dispensarInstrucao}>
      <p className="py-2">
        <strong className="block font-semibold">Instale o Anjos Eventos</strong>
        <span className="text-texto-suave">{INSTRUCOES[navegador]}</span>
      </p>
    </Aviso>
  );
}

/** Registra o service worker e mostra os avisos do PWA. Fica no layout, fora do shell, para valer também em /login. */
export function AvisosPwa() {
  useEffect(() => {
    // Um `next start` anterior no mesmo localhost deixaria o service worker atrapalhando o hot reload.
    if (EM_DESENVOLVIMENTO && "serviceWorker" in navigator) {
      void navigator.serviceWorker.getRegistrations().then((registros) => registros.forEach((r) => r.unregister()));
    }
  }, []);

  return (
    // reloadOnOnline e cacheOnNavigation vêm ligados no Serwist: o primeiro recarregaria no meio de um
    // cadastro quando a internet voltasse; o segundo pediria ao service worker para guardar páginas.
    <SerwistProvider swUrl="/serwist/sw.js" disable={EM_DESENVOLVIMENTO} reloadOnOnline={false} cacheOnNavigation={false}>
      <div className="pointer-events-none fixed inset-x-0 top-[calc(0.5rem+env(safe-area-inset-top))] z-(--z-toast) flex flex-col items-center gap-2 px-4 font-texto print:hidden">
        <AvisoAtualizacao />
        <InstrucaoIphone />
      </div>
    </SerwistProvider>
  );
}
