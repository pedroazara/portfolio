import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { clip, formatDayTitle, formatShortDay, type CalendarDay, type CalendarEntry } from "../../lib/painelCalendar";
import Contorno from "../fx/Contorno";
import { seguirLuz, tocarLuz } from "../fx/luz";
import Sinal, { type Tick } from "./Sinal";

/**
 * A semana como sete trilhos lado a lado. O dia aberto fica largo e é a
 * própria lista do dia (○, Data, "+ Tarefa"), com o eixo de agora no topo;
 * os dias que já passaram encolhem; os que vêm mostram em palavras tudo o
 * que têm. O pacote de onda corre sobre os trilhos até o dia aberto. No
 * estreito os trilhos deitam e um trilho vertical liga os dias.
 *
 * Abrir um dia: a coluna se expande na curva do blog, o painel surge e um
 * traço de luz percorre o contorno uma vez, com um cometa na frente.
 */

const MAX_MINI = 6;

/** "Domingo, 27 de dezembro, hoje." — o começo do nome do botão do dia. */
function dayName(day: CalendarDay, today: string): string {
  return `${[formatDayTitle(day.day, today), ...(day.day === today ? ["hoje"] : [])].join(", ")}.`;
}

/** Uma entrada curta: a barra do tipo, a hora em mono e o título. */
function MiniEntry({ entry }: { entry: CalendarEntry }) {
  return (
    <span
      className="pn-tr-mini"
      data-kind={entry.kind}
      data-done={entry.done || undefined}
      data-late={(entry.lateFrom && !entry.done) || undefined}
    >
      {entry.time && <span className="pn-mono">{entry.time} </span>}
      {entry.kind === "prazo" ? entry.label.replace(/^Prazo: /, "") : entry.time ? entry.title : entry.label}
    </span>
  );
}

/** Uma barrinha por item do dia, na cor do tipo: a carga de um dia que passou. */
function LoadBars({ day }: { day: CalendarDay }) {
  return (
    <span className="pn-tr-bars" aria-hidden="true">
      {day.entries.slice(0, 10).map((entry) => (
        <span key={entry.key} data-kind={entry.kind} data-done={entry.done || undefined} />
      ))}
    </span>
  );
}

/**
 * O painel do dia aberto. Nasce a cada dia aberto: por pouco mais de um
 * segundo fica "entrando" (as linhas entram em foco na ordem de leitura) e
 * depois sossega, para uma linha que muda depois não piscar de novo.
 */
function OpenPanel({ children }: { children: React.ReactNode }) {
  const [entering, setEntering] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setEntering(false), 1200);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <div className="pn-tr-panel" data-entrando={entering || undefined}>
      {children}
    </div>
  );
}

interface TrilhosProps {
  days: CalendarDay[];
  today: string;
  selected: string;
  /** Tocar num dia abre o dia; tocar no aberto leva ao título. */
  onSelect: (day: string) => void;
  /** O eixo de agora do dia aberto. */
  eixo: React.ReactNode;
  /** A lista do dia aberto, com o campo de tarefa. */
  children: React.ReactNode;
}

export default function Trilhos({ days, today, selected, onSelect, eixo, children }: TrilhosProps) {
  const boardRef = useRef<HTMLOListElement>(null);
  const [cols, setCols] = useState<{ x: number[]; y: number[]; w: number[] }>({ x: [], y: [], w: [] });
  const weekKey = days[0]?.day ?? selected;

  // Troca de semana: o quadro entra deslizando do lado de onde veio.
  const lastWeek = useRef(weekKey);
  const slide = useRef<"next" | "prev" | null>(null);
  if (lastWeek.current !== weekKey) {
    slide.current = weekKey > lastWeek.current ? "next" : "prev";
    lastWeek.current = weekKey;
  }

  const measure = useCallback(() => {
    const board = boardRef.current;
    if (!board) return;
    const items = Array.from(board.children) as HTMLElement[];
    setCols({
      x: items.map((col) => col.offsetLeft + col.offsetWidth / 2),
      y: items.map((col) => col.offsetTop + Math.min(col.offsetHeight, 56) / 2),
      w: items.map((col) => col.offsetWidth),
    });
  }, []);
  useLayoutEffect(measure, [measure, selected, days]);
  useEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const observer = new ResizeObserver(measure);
    observer.observe(board);
    Array.from(board.children).forEach((child) => observer.observe(child));
    return () => observer.disconnect();
  }, [measure, days, weekKey]);

  // Deitados (estreito), o dia tocado abre no lugar; se o de cima fechar e
  // ele subir para fora da tela, a página acompanha.
  const tapped = useRef(false);
  useLayoutEffect(() => {
    if (!tapped.current) return;
    tapped.current = false;
    const open = boardRef.current?.querySelector<HTMLElement>(".pn-tr-col[data-open]");
    if (open && open.getBoundingClientRect().top < 56) open.scrollIntoView({ block: "start" });
  }, [selected]);
  const tap = (day: string) => {
    tapped.current = day !== selected;
    onSelect(day);
  };

  const index = Math.max(0, days.findIndex((day) => day.day === selected));
  const template = days
    .map((day) => (day.day === selected ? "minmax(0, 3fr)" : day.day < today ? "minmax(0, 0.6fr)" : "minmax(0, 1fr)"))
    .join(" ");
  const hTicks = (length: number): Tick[] =>
    cols.x
      .flatMap((x, i) => {
        const w = cols.w[i] ?? 0;
        return [{ at: x, size: 5, strong: true }, { at: x - w / 3, size: 2.5 }, { at: x + w / 3, size: 2.5 }];
      })
      .filter((tick) => tick.at >= 0 && tick.at <= length);
  const vTicks = (length: number): Tick[] =>
    cols.y.map((y) => ({ at: y, size: 4, strong: true })).filter((tick) => tick.at <= length);

  return (
    <div className="pn-tr">
      <Sinal
        className="pn-tr-signal"
        at={cols.x.length ? cols.x[index] : null}
        sigma={Math.max(12, (cols.w[index] ?? 120) / 10)}
        height={30}
        lambda={8}
        ticks={hTicks}
      />
      <div className="pn-tr-rail-wrap">
        <Sinal
          className="pn-tr-rail"
          vertical
          at={cols.y.length ? cols.y[index] : null}
          sigma={11}
          height={24}
          lambda={7}
          ticks={vTicks}
        />
        <ol
          key={weekKey}
          className="pn-tr-board"
          ref={boardRef}
          data-slide={slide.current ?? undefined}
          style={{ "--pn-tr-cols": template } as React.CSSProperties}
        >
          {days.map((day) => {
            const open = day.day === selected;
            const isToday = day.day === today;
            const past = day.day < today;
            const [wd] = formatShortDay(day.day).split(" ");
            const num = Number(day.day.slice(8, 10));
            const head = (
              <span className="pn-tr-day-head" aria-hidden="true">
                <span className="pn-tr-wd">{wd}</span>
                <span className="pn-tr-num">{num}</span>
                {isToday && <span className="pn-tr-today">hoje</span>}
              </span>
            );
            if (open) {
              return (
                <li key={day.day} className="pn-tr-col" data-open data-today={isToday || undefined}>
                  <Contorno key={selected} prefixo="pn-tr" rx={14} />
                  <OpenPanel key={`painel-${selected}`}>
                    <button
                      type="button"
                      className="pn-tr-head"
                      aria-pressed="true"
                      aria-current={isToday ? "date" : undefined}
                      onClick={() => onSelect(day.day)}
                    >
                      <span className="pn-sr-only">{dayName(day, today)}</span>
                      {head}
                    </button>
                    {eixo}
                    {children}
                  </OpenPanel>
                </li>
              );
            }
            const done = day.entries.filter((entry) => entry.done).length;
            const pending = day.entries.length - done;
            const { shown, more } = clip(day.entries, MAX_MINI);
            return (
              <li key={day.day} className="pn-tr-col" data-past={past || undefined} data-today={isToday || undefined}>
                <button
                  type="button"
                  className="pn-tr-day pn-luz-host"
                  aria-pressed="false"
                  aria-current={isToday ? "date" : undefined}
                  onClick={() => tap(day.day)}
                  onPointerMove={seguirLuz}
                  onPointerDown={tocarLuz}
                >
                  <span className="pn-luz" aria-hidden="true" />
                  <span className="pn-sr-only">{dayName(day, today)} </span>
                  {head}
                  {past ? (
                    <span className="pn-tr-past">
                      {day.entries.length > 0 && <LoadBars day={day} />}
                      <span className="pn-mono">
                        {day.entries.length
                          ? [done && `✓ ${done}`, pending && `${pending} ${pending === 1 ? "aberto" : "abertos"}`].filter(Boolean).join(" · ")
                          : "—"}
                      </span>
                    </span>
                  ) : (
                    <span className="pn-tr-entries">
                      {shown.map((entry) => (
                        <MiniEntry key={entry.key} entry={entry} />
                      ))}
                      {more > 0 && (
                        <span className="pn-tr-more pn-mono">
                          +{more} {more === 1 ? "item" : "itens"}
                        </span>
                      )}
                      {!day.entries.length && <span className="pn-tr-free pn-mono">{day.free ? "Dia livre" : "nada marcado"}</span>}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
