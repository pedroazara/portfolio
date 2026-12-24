import type React from "react";

/**
 * A luz que acompanha o ponteiro (a da prévia de post do blog): grava a
 * posição dele, relativa ao elemento, em --luz-x e --luz-y. O CSS de quem usa
 * desenha a luz radial com a malha de pontos a partir delas.
 */
export function seguirLuz(event: React.PointerEvent<HTMLElement>) {
  const caixa = event.currentTarget.getBoundingClientRect();
  event.currentTarget.style.setProperty("--luz-x", `${event.clientX - caixa.left}px`);
  event.currentTarget.style.setProperty("--luz-y", `${event.clientY - caixa.top}px`);
}

/**
 * No toque não há hover: a luz acende onde o dedo encostou e se apaga
 * sozinha (o CSS lê `data-toque`). Com mouse, não faz nada.
 */
export function tocarLuz(event: React.PointerEvent<HTMLElement>) {
  if (event.pointerType === "mouse") return;
  const alvo = event.currentTarget;
  seguirLuz(event);
  alvo.dataset.toque = "";
  window.setTimeout(() => delete alvo.dataset.toque, 700);
}
