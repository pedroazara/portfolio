import { useLayoutEffect, useState, type RefObject } from "react";

/**
 * Se o menu aberto dentro de `root` deve abrir para cima: quando embaixo
 * ele passaria da tela ou ficaria atrás da barra inferior do celular, e em
 * cima cabe. Medido antes de pintar, então não pisca. `extra` remede quando
 * o menu cresce (o campo "Escolher dia").
 */
export function useMenuFlip(open: boolean, root: RefObject<HTMLElement | null>, extra?: unknown): boolean {
  const [up, setUp] = useState(false);
  useLayoutEffect(() => {
    if (!open) {
      setUp(false);
      return;
    }
    const anchor = root.current;
    const menu = anchor?.querySelector<HTMLElement>(".pn-menu");
    if (!anchor || !menu) return;
    const bar = document.querySelector<HTMLElement>(".pn-tabbar");
    // A barra é fixa (offsetParent nulo); escondida no desktop, não tem caixa.
    const barTop = bar && bar.getClientRects().length ? bar.getBoundingClientRect().top : window.innerHeight;
    const bottomLimit = Math.min(window.innerHeight, barTop) - 8;
    const rect = anchor.getBoundingClientRect();
    const height = menu.offsetHeight;
    setUp((current) => {
      // Já aberto para cima: continua enquanto embaixo não couber.
      const fitsBelow = rect.bottom + 4 + height <= bottomLimit;
      const fitsAbove = rect.top - 4 - height >= 8;
      return !fitsBelow && fitsAbove ? true : current && !fitsBelow;
    });
  }, [open, root, extra]);
  return up;
}
