import { useEffect, useState } from "react";
import {
  probeTaskDueDate,
  tasksDueDateSupported,
  TASKS_DUE_DATE_SUPPORT_EVENT,
} from "../lib/adminToolsService";

/**
 * Se as tarefas aceitam data neste banco. Começa com o que já se sabe e
 * sonda uma vez; se uma escrita descobrir a falta da coluna, o serviço
 * avisa e a tela esconde as datas em seguida.
 */
export function useTaskDueDateSupport(): boolean {
  const [supported, setSupported] = useState(tasksDueDateSupported);
  useEffect(() => {
    let active = true;
    const update = () => {
      if (active) setSupported(tasksDueDateSupported());
    };
    void probeTaskDueDate().then(update);
    window.addEventListener(TASKS_DUE_DATE_SUPPORT_EVENT, update);
    return () => {
      active = false;
      window.removeEventListener(TASKS_DUE_DATE_SUPPORT_EVENT, update);
    };
  }, []);
  return supported;
}
