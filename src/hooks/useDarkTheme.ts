import { useSyncExternalStore } from "react";

/**
 * Tema em vigor, lido da classe `dark` do `<html>` (quem a põe é o App).
 *
 * Quase tudo troca de tema só com CSS. Este hook é para o que o CSS não
 * alcança, como escolher qual arquivo de vídeo tocar.
 */
function subscribe(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
}

export function useDarkTheme(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => document.documentElement.classList.contains("dark"),
    () => false,
  );
}
