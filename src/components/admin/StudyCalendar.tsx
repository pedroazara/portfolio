import React from "react";
import type { ScheduleOverview, StudyScheduleItem } from "../../lib/studyPlan";

/**
 * Calendário da aba Estudos: as 30 sessões e as leituras do Willmott.
 *
 * ESQUELETO — esta parte é do Pedro. Os dados já chegam prontos em
 * `overview` (veja `scheduleOverview` em src/lib/studyPlan.ts):
 *
 *   - overview.today        itens de hoje (sessão e, às vezes, leitura)
 *   - overview.next         próximo item não feito (pode ser um atrasado)
 *   - overview.late         atrasados, do mais antigo ao mais novo
 *   - overview.entries      todos, em ordem, cada um com `status`:
 *                           feito | atrasado | hoje | proximo | reserva
 *   - overview.reserveDaysFree   dias livres da reserva (24 a 31/01) daqui em diante
 *   - overview.done / total
 *
 * `onLog(item)` abre o registro já preenchido (tema, minutos, item ligado);
 * ao salvar, o item passa a "feito" sozinho, porque o StudyPanel recalcula
 * o overview com a sessão nova.
 *
 * O que combinamos para esta tela:
 *   1. Card "Hoje": a sessão do dia (e a leitura, se houver), com botão de registrar.
 *      Sem nada hoje (25/12, 01/01), mostrar o próximo.
 *   2. Lista do calendário com o status de cada item. Itens sem dia ficam
 *      num bloco "Reserva" no fim.
 *   3. Atrasadas contra a reserva: "3 atrasadas · 8 dias de reserva".
 *
 * Estilos: dá para reaproveitar `card`, `ghostButton` e `Bar` do StudyPanel
 * (hoje são locais lá; exporte ou copie, como achar melhor).
 */

export interface StudyCalendarProps {
  overview: ScheduleOverview;
  /** `AAAA-MM-DD`, hoje em São Paulo. */
  today: string;
  onLog: (item: StudyScheduleItem) => void;
}

export default function StudyCalendar({ overview, onLog }: StudyCalendarProps) {
  // TODO(Pedro): trocar este marcador provisório pela tela combinada acima.
  const first = overview.today.find((entry) => entry.status !== "feito") ?? overview.next;
  return (
    <section aria-label="Calendário" className="rounded-2xl border border-dashed border-slate-200 p-4 text-sm dark:border-slate-800">
      <p className="text-slate-500 dark:text-slate-400">
        Calendário: {overview.done} de {overview.total} feitos · {overview.late.length} atrasados ·{" "}
        {overview.reserveDaysFree} dias de reserva
      </p>
      {first && (
        <button type="button" onClick={() => onLog(first.item)} className="mt-2 font-semibold text-indigo-600">
          {first.item.kind === "leitura" ? "Leitura" : "Sessão"} {first.item.number} · {first.item.title}
        </button>
      )}
    </section>
  );
}
