import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { clip, formatDayTitle, formatShortDay, type CalendarDay, type CalendarEntry } from "../../lib/painelCalendar";
import { usePrefersReducedMotion } from "../../hooks/usePrefersReducedMotion";
import Contorno from "../fx/Contorno";
import { seguirLuz, tocarLuz } from "../fx/luz";
import Sinal, { type Tick } from "./Sinal";

/**
 * A semana como sete trilhos. O dia aberto fica largo e é a própria lista
 * do dia (○, Data, "+ Tarefa"), com o eixo de agora no topo. Os outros dias
 * são cartões do tamanho do que têm, pendurados num trilho de 1 px que corre
 * até o fim do dia aberto: os que vêm mostram em palavras tudo o que têm;
 * os que passaram, só o dia e um ponto âmbar se ficou algo por fazer. No
 * estreito os trilhos deitam e um trilho vertical liga os dias, com o pacote
 * de onda no dia de hoje (a onda quer dizer "agora", sempre).
 *
 * Abrir um dia é rápido e não mexe no texto: as colunas trocam de largura
 * de uma vez e cada uma desliza do lugar antigo para o novo (FLIP, 280 ms);
 * o dia aberto se revela do tamanho antigo para o novo, e a altura do quadro
 * acompanha em vez de saltar. O traço de luz com cometa no contorno fica
 * para a primeira abertura e para o dia aberto com um clique.
 */

const MAX_MINI = 6;
const FLIP_MS = 280;
const CURVA = "cubic-bezier(0.22, 1, 0.36, 1)";

/** O cometa já apareceu nesta sessão (a primeira abertura tem o seu). */
let contornoVisto = false;

/** "Domingo, 27 de dezembro, hoje." — o começo do nome do botão do dia. */
function dayName(day: CalendarDay, today: string, pending = 0): string {
  const parts = [formatDayTitle(day.day, today)];
  if (day.day === today) parts.push("hoje");
  if (pending) parts.push(`${pending} ${pending === 1 ? "item não feito" : "itens não feitos"}`);
  return `${parts.join(", ")}.`;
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

/**
 * O painel do dia aberto. Nasce a cada dia aberto e fica "entrando" por
 * meio segundo (as linhas assentam na ordem de leitura); depois sossega,
 * para uma linha que muda depois não piscar de novo.
 */
function OpenPanel({ children }: { children: React.ReactNode }) {
  const [entering, setEntering] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setEntering(false), 600);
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
  /** À direita do número do dia aberto: "1/6 feitos". */
  headAside?: React.ReactNode;
  /** O eixo de agora do dia aberto. */
  eixo: React.ReactNode;
  /** A lista do dia aberto, com o campo de tarefa. */
  children: React.ReactNode;
}

type Rect = { left: number; top: number; width: number; height: number };

export default function Trilhos({ days, today, selected, onSelect, headAside, eixo, children }: TrilhosProps) {
  const reduced = usePrefersReducedMotion();
  const boardRef = useRef<HTMLOListElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [cols, setCols] = useState<number[]>([]);
  const weekKey = days[0]?.day ?? selected;

  // Troca de semana: o quadro entra deslizando do lado de onde veio.
  const lastWeek = useRef(weekKey);
  const slide = useRef<"next" | "prev" | null>(null);
  if (lastWeek.current !== weekKey) {
    slide.current = weekKey > lastWeek.current ? "next" : "prev";
    lastWeek.current = weekKey;
  }

  // O cometa: na primeira abertura da sessão e quando o dia é aberto com um clique.
  const clicked = useRef(false);
  const [comet, setComet] = useState(() => !contornoVisto);
  const lastSelected = useRef(selected);
  if (lastSelected.current !== selected) {
    lastSelected.current = selected;
    const next = clicked.current;
    clicked.current = false;
    if (next !== comet) setComet(next);
  }
  useEffect(() => {
    contornoVisto = true;
  }, []);

  const measure = useCallback(() => {
    const board = boardRef.current;
    if (!board) return;
    const items = Array.from(board.children) as HTMLElement[];
    setCols(items.map((col) => col.offsetTop + Math.min(col.offsetHeight, 48) / 2));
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

  // FLIP: onde cada coluna estava antes desta troca de dia, e a altura do quadro.
  const rects = useRef<{ week: string; cols: Map<string, Rect>; height: number } | null>(null);
  useLayoutEffect(() => {
    const board = boardRef.current;
    const wrap = wrapRef.current;
    if (!board || !wrap) return;
    const items = Array.from(board.children) as HTMLElement[];
    const now = new Map<string, Rect>();
    for (const item of items) {
      now.set(item.dataset.day!, { left: item.offsetLeft, top: item.offsetTop, width: item.offsetWidth, height: item.offsetHeight });
    }
    const before = rects.current;
    const height = board.offsetHeight;
    rects.current = { week: weekKey, cols: now, height };
    if (reduced || !before || before.week !== weekKey || typeof wrap.animate !== "function") return;
    const animations: Animation[] = [];
    for (const item of items) {
      const was = before.cols.get(item.dataset.day!);
      const is = now.get(item.dataset.day!);
      if (!was || !is) continue;
      const dx = was.left - is.left;
      const dy = was.top - is.top;
      if (item.hasAttribute("data-open")) {
        // O dia aberto se revela do tamanho antigo para o novo, sem refluir o texto.
        const right = Math.max(0, is.width - was.width);
        const bottom = Math.max(0, is.height - was.height);
        animations.push(
          item.animate(
            [
              { transform: `translate(${dx}px, ${dy}px)`, clipPath: `inset(0 ${right}px ${bottom}px 0 round 14px)` },
              { transform: "none", clipPath: "inset(0 0 0 0 round 14px)" },
            ],
            { duration: FLIP_MS, easing: CURVA },
          ),
        );
        continue;
      }
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      animations.push(
        item.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], {
          duration: FLIP_MS,
          easing: CURVA,
        }),
      );
    }
    // A altura do quadro vai da antiga para a nova: o que vem embaixo desliza, não salta.
    if (Math.abs(before.height - height) > 1) {
      wrap.style.overflow = "clip";
      wrap.style.setProperty("overflow-clip-margin", "48px");
      const grow = wrap.animate([{ height: `${before.height}px` }, { height: `${height}px` }], {
        duration: FLIP_MS,
        easing: CURVA,
      });
      const release = () => {
        wrap.style.overflow = "";
        wrap.style.removeProperty("overflow-clip-margin");
      };
      grow.onfinish = release;
      grow.oncancel = release;
      animations.push(grow);
    }
    return () => animations.forEach((animation) => animation.cancel());
  }, [selected, weekKey, reduced]);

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
    clicked.current = day !== selected;
    onSelect(day);
  };

  const todayIndex = days.findIndex((day) => day.day === today);
  const template = days
    .map((day) =>
      day.day === selected ? "minmax(460px, 3.6fr)" : day.day < today ? "minmax(52px, 0.4fr)" : "minmax(0, 1fr)",
    )
    .join(" ");
  const vTicks = (length: number): Tick[] =>
    cols.map((y) => ({ at: y, size: 4, strong: true })).filter((tick) => tick.at <= length);

  return (
    <div className="pn-tr">
      <div className="pn-tr-rail-wrap" ref={wrapRef}>
        <Sinal
          className="pn-tr-rail"
          vertical
          at={todayIndex >= 0 && cols.length ? cols[todayIndex] : null}
          sigma={9}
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
            const pending = past ? day.entries.filter((entry) => !entry.done && entry.kind !== "compromisso").length : 0;
            const head = (
              <span className="pn-tr-day-head" aria-hidden="true">
                <span className="pn-tr-wd">{wd}</span>
                <span className="pn-tr-num">
                  {num}
                  {pending > 0 && !open && (
                    <i className="pn-tr-pend" title={`${pending} ${pending === 1 ? "item não feito" : "itens não feitos"}`} />
                  )}
                </span>
                {isToday && <span className="pn-tr-today">hoje</span>}
              </span>
            );
            if (open) {
              return (
                <li key={day.day} className="pn-tr-col" data-day={day.day} data-open data-today={isToday || undefined}>
                  {comet && <Contorno key={selected} prefixo="pn-tr" rx={14} />}
                  <OpenPanel key={`painel-${selected}`}>
                    <div className="pn-tr-headrow">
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
                      {headAside}
                    </div>
                    {eixo}
                    {children}
                  </OpenPanel>
                </li>
              );
            }
            const { shown, more } = clip(day.entries, MAX_MINI);
            return (
              <li
                key={day.day}
                className="pn-tr-col"
                data-day={day.day}
                data-past={past || undefined}
                data-today={isToday || undefined}
              >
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
                  <span className="pn-sr-only">{dayName(day, today, pending)} </span>
                  {head}
                  {!past && (
                    <span className="pn-tr-entries">
                      {shown.map((entry) => (
                        <MiniEntry key={entry.key} entry={entry} />
                      ))}
                      {more > 0 && (
                        <span className="pn-tr-more pn-mono">
                          +{more} {more === 1 ? "item" : "itens"}
                        </span>
                      )}
                      {!day.entries.length && <span className="pn-tr-free pn-mono">livre</span>}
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
