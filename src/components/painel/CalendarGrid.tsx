import React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { clip, formatDayTitle, formatShortDay, type CalendarDay, type CalendarEntry } from "../../lib/painelCalendar";

/** Semana (os trilhos) ou mês (esta grade). */
export type CalendarView = "semana" | "mes";

const WEEKDAY_HEADERS = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"];
/** Linhas por dia antes do "+N". */
const MAX_LINES = 3;

interface CalendarGridProps {
  days: CalendarDay[];
  /** Mês da grade (1 a 12), para apagar os dias de fora. */
  month: number;
  today: string;
  selected: string;
  onSelect: (day: string) => void;
}

function EntryLabel({ entry }: { entry: CalendarEntry }) {
  return (
    <span className="pn-cal-entry" data-kind={entry.kind} data-done={entry.done || undefined}>
      {entry.time ? (
        <>
          <span className="pn-mono">{entry.time}</span> {entry.title}
        </>
      ) : (
        entry.label.replace(/^Prazo: /, "")
      )}
    </span>
  );
}

/**
 * O começo do nome do botão ("Domingo, 27 de dezembro, hoje"), lido antes do
 * que está escrito no dia. O texto visível continua no nome, para o leitor
 * de tela ouvir o que tem no dia e o controle por voz achar o botão.
 */
function dayName(day: CalendarDay, today: string): string {
  const parts = [formatDayTitle(day.day, today)];
  if (day.day === today) parts.push("hoje");
  // No mês o "Dia livre" não está escrito: vai no nome.
  if (!day.entries.length && day.free) parts.push("dia livre");
  return `${parts.join(", ")}.`;
}

/** Legenda das barras de tipo: a mesma na lista do dia e na grade. */
const LEGEND: { kind: string; label: string }[] = [
  { kind: "estudo", label: "estudo" },
  { kind: "compromisso", label: "compromisso" },
  { kind: "tarefa", label: "tarefa" },
  { kind: "prazo", label: "prazo" },
];

/** A barra do calendário: setas, o intervalo (h2), a legenda e Semana | Mês. */
export function CalendarBar({
  week,
  onView,
  rangeLabel,
  onPrev,
  onNext,
}: {
  week: boolean;
  onView: (view: CalendarView) => void;
  /** "21–27 dez" ou "dezembro de 2026". */
  rangeLabel: string;
  onPrev: () => void;
  onNext: () => void;
}) {
  return (
    <div className="pn-cal-bar">
      <div className="pn-cal-nav">
        <button type="button" className="pn-icon-button" aria-label={week ? "Semana anterior" : "Mês anterior"} onClick={onPrev}>
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <h2 id="pn-cal-range" className="pn-cal-range">
          {rangeLabel}
        </h2>
        <button type="button" className="pn-icon-button" aria-label={week ? "Próxima semana" : "Próximo mês"} onClick={onNext}>
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </div>
      <div className="pn-cal-tools">
        <ul className="pn-cal-legend" aria-label="Legenda">
          {LEGEND.map((item) => (
            <li key={item.kind} data-kind={item.kind}>
              {item.label}
            </li>
          ))}
        </ul>
        <div className="pn-segmented" role="group" aria-label="Ver por">
          <button type="button" aria-pressed={week} onClick={() => onView("semana")}>
            Semana
          </button>
          <button type="button" aria-pressed={!week} onClick={() => onView("mes")}>
            Mês
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * O mês do Hoje, em palavras: cada dia é um botão que troca a lista. Hoje
 * leva a faixa lavanda; o escolhido, a borda; a carga do dia, um mapa de
 * calor discreto. No estreito só ficam pontos, e o dia escolhido aparece
 * inteiro embaixo da grade.
 */
export default function CalendarGrid({ days, month, today, selected, onSelect }: CalendarGridProps) {
  // Carga do mês: o dia mais cheio dá o tom mais forte do mapa de calor.
  const busiest = Math.max(1, ...days.filter((day) => Number(day.day.slice(5, 7)) === month).map((day) => day.entries.length));
  const picked = days.find((day) => day.day === selected);
  return (
    <>
      <div className="pn-cal-head" aria-hidden="true">
        {WEEKDAY_HEADERS.map((name) => (
          <span key={name}>{name}</span>
        ))}
      </div>
      <ol className="pn-cal-grid" data-view="mes">
        {days.map((day) => {
          const { shown, more } = clip(day.entries, MAX_LINES);
          const outside = Number(day.day.slice(5, 7)) !== month;
          const isToday = day.day === today;
          const load = !outside && day.entries.length ? Math.min(4, Math.ceil((day.entries.length / busiest) * 4)) : 0;
          return (
            <li key={day.day}>
              <button
                type="button"
                className="pn-cal-day"
                aria-pressed={day.day === selected}
                aria-current={isToday ? "date" : undefined}
                data-outside={outside || undefined}
                data-empty={!day.entries.length || undefined}
                data-load={load || undefined}
                onClick={() => onSelect(day.day)}
              >
                <span className="pn-sr-only">{dayName(day, today)} </span>
                <span className="pn-cal-date" aria-hidden="true">
                  <span className="pn-cal-num">{Number(day.day.slice(8, 10))}</span>
                  {isToday && <span className="pn-cal-today">hoje</span>}
                </span>
                {day.entries.length > 0 && (
                  // Só aparece (e só é lida) no mês estreito, onde as palavras ficam
                  // escondidas: até três pontos, um por item, na cor do tipo.
                  <span className="pn-cal-count">
                    {day.entries.slice(0, 3).map((entry) => (
                      <span key={entry.key} className="pn-cal-dot" data-kind={entry.kind} aria-hidden="true" />
                    ))}
                    <span className="pn-sr-only">
                      {day.entries.length} {day.entries.length === 1 ? "item" : "itens"}
                    </span>
                  </span>
                )}
                <span className="pn-cal-entries">
                  {shown.map((entry) => (
                    <EntryLabel key={entry.key} entry={entry} />
                  ))}
                  {more > 0 && (
                    <span className="pn-cal-more">
                      +{more} {more === 1 ? "item" : "itens"}
                    </span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      {picked && (
        // Mês estreito: o dia escolhido, inteiro, embaixo da grade.
        <div className="pn-cal-picked" role="group" aria-label={`Dia escolhido: ${formatDayTitle(picked.day, today)}`}>
          <p className="pn-cal-picked-date">
            <span className="pn-cal-weekday">{formatShortDay(picked.day).split(" ")[0]}</span>{" "}
            <span className="pn-cal-num">{Number(picked.day.slice(8, 10))}</span>
          </p>
          {picked.entries.length ? (
            <ul className="pn-cal-picked-list">
              {picked.entries.map((entry) => (
                <li key={entry.key}>
                  <EntryLabel entry={entry} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="pn-cal-free">{picked.free ? "Dia livre" : "nada marcado"}</p>
          )}
        </div>
      )}
    </>
  );
}
