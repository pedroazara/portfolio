import type React from "react";

const ITEM = '[role="menu"] [role="menuitem"], [role="menu"] [role="menuitemradio"]';

/** Os itens do menu aberto dentro de `root`, na ordem da tela. */
export function menuItems(root: HTMLElement | null): HTMLElement[] {
  return Array.from(root?.querySelectorAll<HTMLElement>(ITEM) ?? []);
}

/**
 * Teclado de um menu (padrão do WAI-ARIA): ↓/↑ andam em volta, Home e End
 * vão às pontas, Esc fecha e devolve o foco ao botão. Os itens têm
 * tabIndex -1, então o Tab sai do menu (e o blur o fecha).
 */
export function onMenuKeyDown(
  event: React.KeyboardEvent<HTMLElement>,
  root: HTMLElement | null,
  close: () => void,
): void {
  if (event.key === "Escape") {
    // Não deixa o Esc chegar ao diálogo por baixo.
    event.preventDefault();
    event.stopPropagation();
    close();
    return;
  }
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
  const items = menuItems(root);
  const index = items.indexOf(document.activeElement as HTMLElement);
  if (index < 0 || !items.length) return;
  event.preventDefault();
  const next =
    event.key === "Home"
      ? 0
      : event.key === "End"
        ? items.length - 1
        : (index + (event.key === "ArrowDown" ? 1 : items.length - 1)) % items.length;
  items[next]?.focus();
}

/** ↓ ou ↑ no botão fechado abre o menu (no primeiro ou no último item). */
export function openKey(event: React.KeyboardEvent<HTMLButtonElement>): "first" | "last" | null {
  if (event.key === "ArrowDown") return "first";
  if (event.key === "ArrowUp") return "last";
  return null;
}
