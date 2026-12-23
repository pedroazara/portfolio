import React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { clip, formatDayTitle, formatShortDay, type CalendarDay, type CalendarEntry } from "../../lib/painelCalendar";

export type CalendarView = "semana" | "mes";

const WEEKDAY_HEADERS = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"];
/** Linhas por dia antes do "+N": 4 na semana, 3 no mês. */
const MAX_LINES: Record<CalendarView, number> = { semana: 4, mes: 3 };

interface CalendarGridProps {
  view: CalendarView;
  onView: (view: CalendarView) => void;
  days: CalendarDay[];
  /** Mês da grade (1 a 12), para apagar os dias de fora. */
  month: number;
  today: string;
  selected: string;
  onSelect: (day: string) => void;
  /** "21–27 dez" ou "dezembro de 2026". */
  rangeLabel: string;
  onPrev: () => void;
  onNext: () => void;
  /** Linha acima da grade (o Google desconectado). */
  notice?: React.ReactNode;
}

function EntryLabel({ entry }: { entry: CalendarEntry }) {
  return (
    <span className="pn-cal-entry" data-kind={entry.kind} data-done={entry.done || undefined}>
      {entry.time ? (
        <>
          <span className="pn-mono">{entry.time}</span> {entry.title}
        </>
      ) : (
        entry.label
      )}
    </span>
  );
}

/**
 * O começo do nome do botão ("Domingo, 27 de dezembro, hoje"), lido antes do
 * que está escrito no dia. O texto visível continua no nome, para o leitor
 * de tela ouvir o que tem no dia e o controle por voz achar o botão.
 */
function dayName(day: CalendarDay, today: string, week: boolean): string {
  const parts = [formatDayTitle(day.day, today)];
  if (day.day === today) parts.push("hoje");
  // Na semana o "Dia livre" está escrito; no mês, não.
  if (!week && !day.entries.length && day.free) parts.push("dia livre");
  return `${parts.join(", ")}.`;
}

/**
 * A grade do Hoje: semana (padrão) ou mês, em palavras. Cada dia é um botão
 * que troca a lista de cima. Hoje e o dia escolhido levam o acento.
 */
export default function CalendarGrid({
  view,
  onView,
  days,
  month,
  today,
  selected,
  onSelect,
  rangeLabel,
  onPrev,
  onNext,
  notice,
}: CalendarGridProps) {
  const week = view === "semana";
  return (
    <section className="pn-calendar" aria-labelledby="pn-cal-range">
      <div className="pn-cal-bar">
        <div className="pn-cal-nav">
          <button
            type="button"
            className="pn-icon-button"
            aria-label={week ? "Semana anterior" : "Mês anterior"}
            onClick={onPrev}
          >
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <h2 id="pn-cal-range" className="pn-cal-range">
            {rangeLabel}
          </h2>
          <button
            type="button"
            className="pn-icon-button"
            aria-label={week ? "Próxima semana" : "Próximo mês"}
            onClick={onNext}
          >
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="pn-segmented" role="group" aria-label="Ver por">
          <button type="button" aria-pressed={week} onClick={() => onView("semana")}>
            Semana
          </button>
          <button type="button" aria-pressed={!week} onClick={() => onView("mes")}>
            Mês
          </button>
        </div>
      </div>
      {notice}
      {!week && (
        <div className="pn-cal-head" aria-hidden="true">
          {WEEKDAY_HEADERS.map((name) => (
            <span key={name}>{name}</span>
          ))}
        </div>
      )}
      <ol className="pn-cal-grid" data-view={view}>
        {days.map((day) => {
          const { shown, more } = clip(day.entries, MAX_LINES[view]);
          const outside = !week && Number(day.day.slice(5, 7)) !== month;
          return (
            <li key={day.day}>
              <button
                type="button"
                className="pn-cal-day"
                aria-pressed={day.day === selected}
                aria-current={day.day === today ? "date" : undefined}
                data-outside={outside || undefined}
                onClick={() => onSelect(day.day)}
              >
                <span className="pn-sr-only">{dayName(day, today, week)} </span>
                <span className="pn-cal-date" aria-hidden="true">
                  {week ? formatShortDay(day.day) : <span className="pn-mono">{Number(day.day.slice(8, 10))}</span>}
                </span>
                {!week && day.entries.length > 0 && (
                  // Só aparece (e só é lida) no mês estreito, onde as palavras ficam
                  // escondidas: um ponto à vista, "N itens" para o leitor de tela.
                  <span className="pn-cal-count">
                    <span className="pn-cal-dot" aria-hidden="true" />
                    <span className="pn-sr-only">
                      {day.entries.length} {day.entries.length === 1 ? "item" : "itens"}
                    </span>
                  </span>
                )}
                <span className="pn-cal-entries">
                  {shown.map((entry) => (
                    <EntryLabel key={entry.key} entry={entry} />
                  ))}
                  {more > 0 && <span className="pn-cal-more pn-mono">+{more}</span>}
                  {week && !day.entries.length && day.free && <span className="pn-cal-free">Dia livre</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
