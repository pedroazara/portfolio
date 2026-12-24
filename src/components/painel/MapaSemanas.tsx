import React, { useEffect, useMemo, useRef, useState } from "react";
import { shiftDay } from "../../lib/dailyUpdates";
import type { CalendarInput } from "../../lib/painelCalendar";
import { formatDayHeader } from "../../lib/painelDate";
import { mapaDeSemanas, nivel, nomeDoMes, primeiroFeito, semanasEntre } from "../../lib/painelMapa";

const CELL = 14;
const GAP = 3;
const LABELS = 30;
const DIAS = ["seg", "", "qua", "", "sex", "", "dom"];

const PISO = 12;

/**
 * Quantas semanas mostrar, e quantas delas são adiante: as que cabem na
 * largura, mas não mais que as que vão do primeiro dia feito até hoje
 * (mais as de adiante), com um piso de 12. Sem meses inteiros cinza.
 */
function janela(width: number, desde: number | null) {
  const cabem = Math.max(10, Math.min(53, Math.floor((width - LABELS + GAP) / (CELL + GAP))));
  const adiante = cabem >= 20 ? 6 : 3;
  const historico = desde === null ? 0 : desde;
  const weeks = Math.min(cabem, Math.max(PISO, historico + 1 + adiante));
  return { atras: weeks - adiante - 1, adiante };
}

/** Os quadrados acendem só na primeira vez que o mapa aparece na sessão. */
let jaAcendeu = false;

/**
 * "Feito e por vir": o mapa de semanas no estilo das contribuições do
 * GitHub. Quadrado cheio é o que foi feito naquele dia (mais tom, mais
 * coisas); vazado é o que está planejado. Um toque num quadrado abre o dia.
 * As setas andam entre os dias (um só ponto de parada no Tab).
 */
export default function MapaSemanas({
  input,
  selected,
  onSelect,
}: {
  input: CalendarInput;
  selected: string;
  onSelect: (day: string) => void;
}) {
  const { today } = input;
  const boxRef = useRef<HTMLElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(box);
    return () => observer.disconnect();
  }, []);
  const first = useMemo(() => primeiroFeito(input), [input]);
  const desde = first ? semanasEntre(first, today) : null;
  const { atras, adiante } = janela(width || 600, desde);
  const [primeira] = useState(() => !jaAcendeu);
  useEffect(() => {
    jaAcendeu = true;
  }, []);
  const mapa = useMemo(() => mapaDeSemanas(input, atras, adiante), [input, atras, adiante]);
  // Sem nada feito nem planejado, o mapa fica apagado e diz para que serve.
  const vazio = ![...mapa.feitos.values(), ...mapa.planejados.values()].some(Boolean);
  const start = mapa.semanas[0]?.[0] ?? today;
  const last = mapa.semanas[mapa.semanas.length - 1]?.[6] ?? today;
  // O ponto de parada do Tab: o dia escolhido, se estiver no mapa; senão, hoje.
  const focusDay = selected >= start && selected <= last ? selected : today;

  const move = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 }[event.key];
    const current = (event.target as HTMLElement).dataset.day;
    if (!step || !current) return;
    event.preventDefault();
    const next = shiftDay(current, step);
    if (next < start || next > last) return;
    boxRef.current?.querySelector<HTMLButtonElement>(`[data-day="${next}"]`)?.focus();
  };

  return (
    <section
      ref={boxRef}
      style={{ "--semanas": mapa.semanas.length } as React.CSSProperties}
      className="pn-mapa"
      aria-label="Feito e por vir"
      data-vazio={vazio || undefined}
      data-primeira={primeira || undefined}
    >
      <div className="pn-kicker" aria-hidden="true">
        Feito e por vir
        <span className="pn-kicker-aside">
          {first && desde !== null && desde + 1 + adiante <= mapa.semanas.length
            ? `desde ${nomeDoMes(first)}`
            : `${mapa.semanas.length} semanas`}
        </span>
      </div>
      <div className="pn-mapa-body">
        <div className="pn-mapa-dias" aria-hidden="true">
          {DIAS.map((label, i) => (
            <span key={i}>{label}</span>
          ))}
        </div>
        <div className="pn-mapa-meses" aria-hidden="true">
          {mapa.meses.map((label, i) => (
            <span key={i}>{label}</span>
          ))}
        </div>
        <div className="pn-mapa-cells" role="group" aria-label="Dias" onKeyDown={move}>
          {mapa.semanas.map((semana, coluna) =>
            semana.map((day) => {
              const feitos = mapa.feitos.get(day) ?? 0;
              const planejados = mapa.planejados.get(day) ?? 0;
              const futuro = day > today;
              const resumo = futuro
                ? `${planejados} ${planejados === 1 ? "planejado" : "planejados"}`
                : `${feitos} ${feitos === 1 ? "feito" : "feitos"}${day === today && planejados ? `, ${planejados} por fazer` : ""}`;
              // "qua 23 dez: 2 feitos" (e não o nome longo do dia, que é o dos trilhos).
              const label = `${formatDayHeader(day, today)}${day === today ? ", hoje" : ""}: ${resumo}`;
              return (
                <button
                  key={day}
                  type="button"
                  className="pn-mapa-cell"
                  data-day={day}
                  data-nivel={futuro ? undefined : nivel(feitos)}
                  data-plano={futuro || (day === today && !feitos) ? Math.min(planejados, 3) || undefined : undefined}
                  data-today={day === today || undefined}
                  aria-pressed={day === selected}
                  aria-label={label}
                  title={label}
                  tabIndex={day === focusDay ? 0 : -1}
                  style={{ "--c": Math.min(coluna, 20) } as React.CSSProperties}
                  onClick={() => onSelect(day)}
                />
              );
            }),
          )}
        </div>
      </div>
      <div className="pn-mapa-foot">
        {vazio ? (
          <span className="pn-mapa-vazio">Cada coisa marcada como feita acende um quadrado.</span>
        ) : (
          <span className="pn-mono">
            {mapa.noMes} {mapa.noMes === 1 ? "feito" : "feitos"} em {nomeDoMes(today)}
            {mapa.sequencia > 1 ? ` · ${mapa.sequencia} dias seguidos` : ""}
          </span>
        )}
        <span className="pn-mapa-legend" aria-hidden="true">
          menos
          <i data-nivel="0" />
          <i data-nivel="1" />
          <i data-nivel="2" />
          <i data-nivel="3" />
          <i data-nivel="4" />
          mais
          <i data-plano="2" className="pn-mapa-legend-plano" />
          por vir
        </span>
      </div>
    </section>
  );
}
