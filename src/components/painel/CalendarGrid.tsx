import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { clip, formatDayTitle, formatShortDay, type CalendarDay, type CalendarEntry } from "../../lib/painelCalendar";
import { marcasDaSemana, tracarPacote } from "../../lib/pulso";
import { usePrefersReducedMotion } from "../../hooks/usePrefersReducedMotion";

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
  /** Minutos do dia agora, para o pino do eixo e a régua do dia de hoje. */
  now?: number;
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

const PULSE_HEIGHT = 32;
/** Mesmo vão da grade da semana (CSS: .pn-cal-grid[data-view="semana"] gap). */
const GRID_GAP = 8;

/**
 * O eixo da semana, como um instrumento: uma marca maior no meio-dia de
 * cada coluna e menores a cada 4 horas, o pacote de onda (da largura de um
 * dia) sobre o dia escolhido e um pino na hora de agora, dentro de hoje.
 * Quando o dia muda, o pacote desliza até ele. Fora da leitura de tela.
 */
function WeekPulse({ column, nowColumn, nowFraction }: { column: number; nowColumn: number; nowFraction: number }) {
  const reduced = usePrefersReducedMotion();
  const boxRef = useRef<HTMLDivElement>(null);
  const carrierRef = useRef<SVGPathElement>(null);
  const upperRef = useRef<SVGPathElement>(null);
  const lowerRef = useRef<SVGPathElement>(null);
  const [width, setWidth] = useState(0);
  const at = useRef<number | null>(null);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  const cell = width ? (width - 6 * GRID_GAP) / 7 : 0;

  useLayoutEffect(() => {
    if (!width) return;
    const target = column * (cell + GRID_GAP) + cell / 2;
    const shape = { sigma: cell / 6, amplitude: 11, lambda: Math.max(8, cell / 11) };
    const draw = (center: number) => {
      at.current = center;
      const { portadora, superior, inferior } = tracarPacote(width, PULSE_HEIGHT, center, shape);
      carrierRef.current?.setAttribute("d", portadora);
      upperRef.current?.setAttribute("d", superior);
      lowerRef.current?.setAttribute("d", inferior);
    };
    const from = at.current;
    if (reduced || from === null || Math.abs(from - target) < 1) {
      draw(target);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const duration = 420;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - t) ** 3;
      draw(from + (target - from) * eased);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [width, cell, column, reduced]);

  const mid = PULSE_HEIGHT / 2;
  const nowX = nowColumn >= 0 ? Math.round(nowColumn * (cell + GRID_GAP) + cell * nowFraction) + 0.5 : null;
  return (
    <div ref={boxRef} className="pn-cal-pulse" aria-hidden="true">
      {width > 0 && (
        <svg width={width} height={PULSE_HEIGHT} viewBox={`0 0 ${width} ${PULSE_HEIGHT}`}>
          {Array.from({ length: 7 }, (_, index) => (
            <line
              key={index}
              className="pn-cal-pulse-axis"
              x1={index * (cell + GRID_GAP)}
              x2={index * (cell + GRID_GAP) + cell}
              y1={mid + 0.5}
              y2={mid + 0.5}
            />
          ))}
          <g className="pn-cal-pulse-ticks">
            {marcasDaSemana(width, GRID_GAP).map(({ x, meia, coluna, hora }) => (
              <line key={`${coluna}-${hora}`} x1={x} x2={x} y1={mid - meia} y2={mid + meia} data-noon={hora === 12 || undefined} />
            ))}
          </g>
          <g className="pn-cal-pulse-envelope">
            <path ref={upperRef} />
            <path ref={lowerRef} />
          </g>
          <path ref={carrierRef} className="pn-cal-pulse-carrier" />
          {nowX !== null && (
            <g className="pn-cal-pulse-now">
              <line x1={nowX} x2={nowX} y1={2} y2={PULSE_HEIGHT} />
              <circle cx={nowX} cy={2.5} r={2.5} />
            </g>
          )}
        </svg>
      )}
    </div>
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

/** Legenda das barras de tipo: a mesma na lista do dia e na grade. */
const LEGEND: { kind: string; label: string }[] = [
  { kind: "estudo", label: "estudo" },
  { kind: "compromisso", label: "compromisso" },
  { kind: "tarefa", label: "tarefa" },
  { kind: "prazo", label: "prazo" },
];

/**
 * A grade do Hoje: semana (padrão) ou mês, em palavras. Cada dia é um botão
 * que troca a lista. Hoje leva a faixa lavanda; o escolhido, a borda.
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
  now = 0,
}: CalendarGridProps) {
  const week = view === "semana";
  const todayColumn = week ? days.findIndex((day) => day.day === today) : -1;
  // Carga do mês: o dia mais cheio dá o tom mais forte do mapa de calor.
  const busiest = week ? 0 : Math.max(1, ...days.filter((day) => Number(day.day.slice(5, 7)) === month).map((day) => day.entries.length));
  const picked = days.find((day) => day.day === selected);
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
      {notice}
      {week && (
        <WeekPulse
          column={Math.max(0, days.findIndex((day) => day.day === selected))}
          nowColumn={todayColumn}
          nowFraction={now / 1440}
        />
      )}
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
          const isToday = day.day === today;
          const load = !week && !outside && day.entries.length ? Math.min(4, Math.ceil((day.entries.length / busiest) * 4)) : 0;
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
                <span className="pn-sr-only">{dayName(day, today, week)} </span>
                <span className="pn-cal-date" aria-hidden="true">
                  {week && <span className="pn-cal-weekday">{formatShortDay(day.day).split(" ")[0]}</span>}
                  <span className="pn-cal-num">{Number(day.day.slice(8, 10))}</span>
                  {isToday && <span className="pn-cal-today">hoje</span>}
                  {isToday && week && (
                    <span className="pn-cal-dayfill" style={{ "--pn-fill": `${(now / 1440) * 100}%` } as React.CSSProperties} />
                  )}
                </span>
                {!week && day.entries.length > 0 && (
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
                  {week && !day.entries.length && (
                    <span className="pn-cal-free">{day.free ? "Dia livre" : "nada marcado"}</span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      {!week && picked && (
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
    </section>
  );
}
