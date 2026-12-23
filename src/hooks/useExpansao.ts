import React from "react";

/** Espera curta: atravessar a lista com o mouse não sai abrindo tudo. */
const INTENCAO_MS = 80;
/** Tempo para a volta terminar antes de desmontar a camada expandida. */
const RECOLHER_MS = 640;

interface Medidas {
  cartao: number;
  textoFechado: number;
  textoAberto: number;
  /** Índice da primeira palavra que o resumo cortado escondia. */
  primeiraOculta: number;
}

/**
 * Expansão de uma entrada da listagem ao passar o mouse (ou focar por teclado).
 *
 * O cartão cresce por cima da lista, sem empurrar as entradas de baixo: se o
 * fluxo mudasse, o item seguinte fugiria do ponteiro e a lista ficaria pulando.
 * Por isso a altura original fica reservada em `medidas.cartao`.
 *
 * São três passos: `montado` troca o resumo cortado pelo texto inteiro, as
 * medidas saem desse texto, e só então `aberto` dispara as transições do CSS.
 */
export function useExpansao(resumo: string | undefined) {
  const raizRef = React.useRef<HTMLElement>(null);
  const textoRef = React.useRef<HTMLParagraphElement>(null);
  const relogio = React.useRef<number | undefined>(undefined);
  const alturas = React.useRef({ cartao: 0, texto: 0 });
  const [montado, setMontado] = React.useState(false);
  const [medidas, setMedidas] = React.useState<Medidas | null>(null);
  const [aberto, setAberto] = React.useState(false);

  const desmontar = React.useCallback(() => {
    window.clearTimeout(relogio.current);
    setAberto(false);
    setMontado(false);
    setMedidas(null);
  }, []);

  const abrir = (espera = INTENCAO_MS) => {
    window.clearTimeout(relogio.current);
    if (montado) {
      if (medidas) setAberto(true);
      return;
    }
    relogio.current = window.setTimeout(() => {
      alturas.current = {
        cartao: raizRef.current?.offsetHeight ?? 0,
        texto: textoRef.current?.offsetHeight ?? 0,
      };
      setMontado(true);
    }, espera);
  };

  const fechar = () => {
    window.clearTimeout(relogio.current);
    if (!montado) return;
    setAberto(false);
    relogio.current = window.setTimeout(desmontar, RECOLHER_MS);
  };

  React.useLayoutEffect(() => {
    if (!montado) return;
    const { cartao, texto } = alturas.current;
    const palavras = Array.from(textoRef.current?.querySelectorAll<HTMLElement>("[data-palavra]") ?? []);
    const oculta = palavras.findIndex(palavra => palavra.offsetTop >= texto - 4);
    setMedidas({
      cartao,
      textoFechado: texto,
      textoAberto: textoRef.current?.scrollHeight ?? 0,
      primeiraOculta: oculta === -1 ? palavras.length : oculta,
    });
  }, [montado]);

  React.useLayoutEffect(() => {
    if (!medidas) return;
    // Ler o layout fixa o estado fechado como ponto de partida das transições.
    void raizRef.current?.offsetHeight;
    setAberto(true);
  }, [medidas]);

  // Largura ou texto novos invalidam as medidas.
  React.useEffect(() => {
    if (!montado) return;
    window.addEventListener("resize", desmontar);
    return () => window.removeEventListener("resize", desmontar);
  }, [montado, desmontar]);
  React.useEffect(() => desmontar, [resumo, desmontar]);

  const eventos = {
    onPointerEnter: (event: React.PointerEvent) => {
      // Toque não tem hover; botão apertado é alguém arrastando outro item.
      if (event.pointerType !== "touch" && event.buttons === 0) abrir();
    },
    onPointerLeave: fechar,
    onPointerMove: (event: React.PointerEvent<HTMLElement>) => {
      const caixa = event.currentTarget.getBoundingClientRect();
      event.currentTarget.style.setProperty("--luz-x", `${event.clientX - caixa.left}px`);
      event.currentTarget.style.setProperty("--luz-y", `${event.clientY - caixa.top}px`);
    },
    onFocus: (event: React.FocusEvent) => {
      if (event.target.matches(":focus-visible")) abrir(0);
    },
    onBlur: (event: React.FocusEvent) => {
      if (!event.currentTarget.contains(event.relatedTarget)) fechar();
    },
  };

  return { raizRef, textoRef, montado, medidas, aberto, eventos };
}
