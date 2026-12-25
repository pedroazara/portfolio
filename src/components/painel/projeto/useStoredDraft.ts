import { useCallback, useState } from "react";

const PREFIX = "pn-caderno:";

export function readDraft<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export function writeDraft<T>(key: string, value: T | null) {
  try {
    if (value === null) localStorage.removeItem(PREFIX + key);
    else localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Sem localStorage, o rascunho vale enquanto a tela estiver aberta.
  }
}

/**
 * Texto que ele ainda não guardou. Fica neste navegador, então sair do
 * projeto, recarregar ou fechar a aba não apaga nada. `null` limpa.
 */
export function useStoredDraft<T>(key: string, empty: T, isEmpty: (value: T) => boolean) {
  const [value, setValue] = useState<T>(() => readDraft(key, empty));
  const update = useCallback(
    (next: T | null) => {
      const stored = next ?? empty;
      setValue(stored);
      writeDraft(key, isEmpty(stored) ? null : stored);
    },
    // `empty` e `isEmpty` são constantes de quem chama.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );
  return [value, update] as const;
}
