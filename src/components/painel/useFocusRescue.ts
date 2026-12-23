import { useEffect, type RefObject } from "react";

const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]), [tabindex="0"]';

/**
 * Quando o elemento com foco some da tela (a tarefa mudou de dia, o botão
 * "Hoje" sumiu ao ser tocado), o foco iria para o `body` e o teclado
 * voltaria ao começo da página. Este gancho o leva para a linha seguinte
 * (ou a anterior) da mesma lista e, sem nenhuma, para o h1 da tela.
 */
export function useFocusRescue(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const element = root.current;
    if (!element) return;
    let last: HTMLElement | null = null;
    let after: HTMLElement | null = null;
    let before: HTMLElement | null = null;

    const onFocusIn = (event: FocusEvent) => {
      last = event.target as HTMLElement;
      const row = last.closest("li");
      after = row?.nextElementSibling?.querySelector<HTMLElement>(FOCUSABLE) ?? null;
      before = row?.previousElementSibling?.querySelector<HTMLElement>(FOCUSABLE) ?? null;
    };
    const observer = new MutationObserver(() => {
      if (!last || last.isConnected) return;
      const active = document.activeElement;
      if (active && active !== document.body) return;
      const title = element.querySelector<HTMLElement>("h1");
      const target = [after, before].find((candidate) => candidate?.isConnected) ?? title;
      last = null;
      if (!target) return;
      if (target === title) title.tabIndex = -1;
      target.focus({ preventScroll: true });
    });
    element.addEventListener("focusin", onFocusIn);
    observer.observe(element, { childList: true, subtree: true });
    return () => {
      element.removeEventListener("focusin", onFocusIn);
      observer.disconnect();
    };
  }, [root]);
}
