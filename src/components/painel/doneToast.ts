import { eventUrl } from "../../lib/freeSlots";
import type { LiveEvent } from "../../lib/googleAgendaService";
import { dayPhrase } from "../../lib/painelToday";
import type { ToastAction, ToastInput } from "./Toast";

/** "Tarefa feita"; com horário reservado, avisa que ele continua na agenda (o painel não apaga compromissos). */
export function doneToast(reserved: LiveEvent | null | undefined, today: string, undo: ToastAction): ToastInput {
  if (!reserved) return { message: "Tarefa feita", actions: [undo] };
  const when = `${dayPhrase(reserved.day, today)}${reserved.start ? `, ${reserved.start},` : ""}`;
  return {
    message: `Tarefa feita. O horário de ${when} continua na agenda.`,
    actions: [undo, { label: "Abrir no Google", onClick: () => void window.open(eventUrl(reserved), "_blank", "noopener") }],
  };
}
