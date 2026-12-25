import { useMemo, useRef, useState } from "react";
import { useGoogleAgenda } from "../../../hooks/useGoogleAgenda";
import type { AdminTask } from "../../../lib/adminToolsService";
import { shiftDay } from "../../../lib/dailyUpdates";
import { freeSlots, reservationFor, type Slot } from "../../../lib/freeSlots";
import { dayPhrase } from "../../../lib/painelToday";
import { useToast } from "../Toast";
import { useNowMinutes } from "../useNow";
import { errorMessage } from "./shared";

/**
 * A agenda do Google vista pelo projeto: os horários livres e o que já está
 * reservado para cada tarefa. Mudar ou apagar um horário é no Google.
 */
export function useTaskAgenda(today: string) {
  const notify = useToast();
  const minutes = useNowMinutes();
  const range = useMemo(() => ({ from: today, to: shiftDay(today, 45) }), [today]);
  const google = useGoogleAgenda(range);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const now = { day: today, minutes };

  const reserve = async (task: AdminTask, slot: Slot) => {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      await google.create({ title: task.title.slice(0, 240), date: slot.day, start: slot.start, end: slot.end, taskId: task.id });
      notify({ message: `Reservado ${dayPhrase(slot.day, today)}, das ${slot.start} às ${slot.end}. Para mudar, abra no Google.` });
    } catch (cause) {
      notify({ message: errorMessage(cause, "Não deu para reservar. Tente de novo."), tone: "error" });
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  return {
    state: google.state,
    /** Os compromissos dos próximos dias já foram lidos: dá para sugerir horários. */
    ready: google.ready,
    busy,
    slots: google.ready ? freeSlots(google.events, now) : [],
    reservation: (task: AdminTask) =>
      google.state === "connected" && task.status !== "done" ? reservationFor(google.events, task.id, now) : null,
    reserve,
    retry: () => void google.refresh(),
    connect: () =>
      void google.connect().catch((cause: unknown) => notify({ message: errorMessage(cause, "Não deu para conectar."), tone: "error" })),
  };
}

export type TaskAgenda = ReturnType<typeof useTaskAgenda>;
