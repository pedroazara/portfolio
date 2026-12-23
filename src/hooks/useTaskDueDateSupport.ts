import { useEffect, useSyncExternalStore } from "react";
import {
  ADMIN_WORKSPACE_CHANGED_EVENT,
  probeTaskDueDate,
  subscribeTaskDueDateSupport,
  taskDueDateSupport,
  type DueDateSupport,
} from "../lib/adminToolsService";

const serverSnapshot = (): DueDateSupport => "unknown";

/**
 * O que se sabe da coluna `due_date`: "yes", "no" (o banco confirmou que
 * falta) ou "unknown". Lê direto do serviço, então qualquer mudança, até de
 * "unknown" para "no", renderiza de novo. Sonda ao montar; enquanto for
 * "unknown" (falha de rede), sonda de novo quando a aba volta a ficar
 * visível ou o painel muda.
 */
export function useTaskDueDateState(): DueDateSupport {
  const state = useSyncExternalStore(subscribeTaskDueDateSupport, taskDueDateSupport, serverSnapshot);
  useEffect(() => {
    const retry = () => {
      if (document.visibilityState === "hidden") return;
      if (taskDueDateSupport() === "unknown") void probeTaskDueDate();
    };
    void probeTaskDueDate();
    window.addEventListener(ADMIN_WORKSPACE_CHANGED_EVENT, retry);
    document.addEventListener("visibilitychange", retry);
    return () => {
      window.removeEventListener(ADMIN_WORKSPACE_CHANGED_EVENT, retry);
      document.removeEventListener("visibilitychange", retry);
    };
  }, []);
  return state;
}

/** Se as tarefas aceitam data neste banco (a prévia local sempre aceita). */
export function useTaskDueDateSupport(): boolean {
  return useTaskDueDateState() === "yes";
}
