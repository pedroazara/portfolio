import { useCallback, useEffect, useRef, useState } from "react";
import {
  DAILY_UPDATES_CHANGED_EVENT,
  fetchDailyUpdates,
  setDailyUpdatesDone,
  type DailyUpdate,
} from "../lib/dailyUpdatesService";
import { todayKey } from "../lib/dailyUpdates";

/**
 * O que os agentes publicam em admin_daily_updates, menos a agenda (que o
 * Hoje lê direto do Google): as dicas do dia e os avisos "Plano
 * remarcado". Sem a tabela, ou com erro de rede, fica vazio em silêncio:
 * a dica é um extra e não deve ocupar a tela com aviso.
 */
export function useDailyTips() {
  const [updates, setUpdates] = useState<DailyUpdate[]>([]);
  const request = useRef(0);

  const load = useCallback(async () => {
    const id = ++request.current;
    try {
      const list = await fetchDailyUpdates(200, { excludeKind: "agenda", upTo: todayKey() });
      if (id === request.current) setUpdates(list);
    } catch {
      // Sem tabela ou sem rede: nada a mostrar.
    }
  }, []);

  useEffect(() => {
    void load();
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    const onChanged = () => void load();
    window.addEventListener(DAILY_UPDATES_CHANGED_EVENT, onChanged);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      request.current++;
      window.removeEventListener(DAILY_UPDATES_CHANGED_EVENT, onChanged);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  /** Abrir a dica a marca como lida. Uma falha não aparece: tenta de novo na próxima vez. */
  const markRead = useCallback(async (ids: string[]) => {
    const now = new Date().toISOString();
    setUpdates((current) =>
      current.map((update) => (ids.includes(update.id) && !update.read_at ? { ...update, read_at: now } : update)),
    );
    try {
      await setDailyUpdatesDone(ids, true);
    } catch {
      // Fica lida só nesta tela; a próxima carga traz o estado do banco.
    }
  }, []);

  /** Relê por trás (sem limpar a lista); o `upTo` é o dia de agora. */
  return { updates, markRead, reload: load };
}

export type DailyTipsState = ReturnType<typeof useDailyTips>;
