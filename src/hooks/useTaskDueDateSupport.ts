import { useEffect, useState } from "react";
import {
  ADMIN_WORKSPACE_CHANGED_EVENT,
  probeTaskDueDate,
  taskDueDateSupport,
  tasksDueDateSupported,
  TASKS_DUE_DATE_SUPPORT_EVENT,
} from "../lib/adminToolsService";

/**
 * Se as tarefas aceitam data neste banco. Começa com o que já se sabe e
 * sonda; enquanto a resposta for "não sei" (falha de rede), sonda de novo
 * quando a aba volta a ficar visível ou o painel muda. Se uma escrita
 * descobrir a falta da coluna, o serviço avisa e a tela esconde as datas.
 */
export function useTaskDueDateSupport(): boolean {
  const [supported, setSupported] = useState(tasksDueDateSupported);
  useEffect(() => {
    let active = true;
    const update = () => {
      if (active) setSupported(tasksDueDateSupported());
    };
    const retry = () => {
      if (document.visibilityState === "hidden") return;
      if (taskDueDateSupport() === "unknown") void probeTaskDueDate().then(update);
    };
    void probeTaskDueDate().then(update);
    window.addEventListener(TASKS_DUE_DATE_SUPPORT_EVENT, update);
    window.addEventListener(ADMIN_WORKSPACE_CHANGED_EVENT, retry);
    document.addEventListener("visibilitychange", retry);
    return () => {
      active = false;
      window.removeEventListener(TASKS_DUE_DATE_SUPPORT_EVENT, update);
      window.removeEventListener(ADMIN_WORKSPACE_CHANGED_EVENT, retry);
      document.removeEventListener("visibilitychange", retry);
    };
  }, []);
  return supported;
}
