const EASE = "cubic-bezier(.22,1,.36,1)";

export interface Spot {
  rect: DOMRect;
  /** Tamanho da letra, para a frase crescer ou encolher no caminho. */
  font: number;
}

export const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function spotOf(element: Element | null | undefined): Spot | null {
  return element ? { rect: element.getBoundingClientRect(), font: parseFloat(getComputedStyle(element).fontSize) } : null;
}

/** Leva o texto de onde estava até onde ele está agora. */
export function travel(element: Element | null | undefined, from: Spot | null, duration = 380) {
  if (!element || !from || calm()) return;
  const to = spotOf(element)!;
  element.animate(
    [
      {
        transformOrigin: "0 0",
        transform: `translate(${from.rect.left - to.rect.left}px, ${from.rect.top - to.rect.top}px) scale(${from.font / to.font})`,
      },
      { transformOrigin: "0 0", transform: "none" },
    ],
    { duration, easing: EASE },
  );
}

/** A folha encolhe até virar a faixa do quadro, e cresce de volta. */
export function resize(element: Element | null | undefined, from: DOMRect | null) {
  if (!element || !from || calm()) return;
  const to = element.getBoundingClientRect();
  element.animate(
    [
      { height: `${from.height}px`, width: `${from.width}px`, overflow: "hidden" },
      { height: `${to.height}px`, width: `${to.width}px`, overflow: "hidden" },
    ],
    { duration: 420, easing: EASE },
  );
}
