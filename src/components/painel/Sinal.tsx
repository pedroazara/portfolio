import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePrefersReducedMotion } from "../../hooks/usePrefersReducedMotion";
import { tracarPacote } from "../../lib/pulso";

/**
 * O traço de sinal da home como instrumento: um eixo com marcas onde elas
 * medem alguma coisa (dias, horas) e o pacote de onda sobre o ponto que
 * importa (o dia aberto, a hora de agora). Quando o ponto muda, o pacote
 * desliza até lá; ao aparecer, a portadora é varrida como no osciloscópio
 * da abertura. Decoração: fora da leitura de tela.
 */

export interface Tick {
  at: number;
  /** Meia altura da marca, em px. */
  size: number;
  label?: string;
  strong?: boolean;
}

export interface Span {
  from: number;
  to: number;
  tone?: "accent" | "ink" | "faint";
}

interface SinalProps {
  /** Posição do pacote, em px a partir do começo do eixo (nulo: só o eixo). */
  at?: number | null;
  /** Posição do pacote como fração do eixo (0 a 1), em vez de `at`. */
  atFraction?: number | null;
  /** Largura do pacote (σ do envelope), em px. */
  sigma: number;
  height?: number;
  /** Comprimento de onda da portadora. */
  lambda?: number;
  ticks?: (length: number) => Tick[];
  spans?: (length: number) => Span[];
  /** O eixo antes do pacote em tinta: o que já passou. */
  elapsed?: boolean;
  /** Eixo vertical: o mesmo desenho girado (o trilho do celular). */
  vertical?: boolean;
  /** Altura do pacote acima do eixo, em px (padrão: 42% da altura). */
  amplitude?: number;
  /** Um ponto vivo no centro do pacote, que pulsa devagar (a hora de agora). */
  live?: boolean;
  /** Trechos por cima do pacote: o compromisso de agora fica no acento, não coberto pela onda. */
  spansOnTop?: boolean;
  className?: string;
}

export default function Sinal({
  at: atPx = null,
  atFraction,
  sigma,
  height = 32,
  lambda = 9,
  ticks,
  spans,
  elapsed = false,
  vertical = false,
  live = false,
  spansOnTop = false,
  amplitude: fixedAmplitude,
  className,
}: SinalProps) {
  const reduced = usePrefersReducedMotion();
  const boxRef = useRef<HTMLDivElement>(null);
  const carrier = useRef<SVGPathElement>(null);
  const upper = useRef<SVGPathElement>(null);
  const lower = useRef<SVGPathElement>(null);
  const past = useRef<SVGLineElement>(null);
  const dot = useRef<SVGGElement>(null);
  const [length, setLength] = useState(0);
  const pos = useRef<number | null>(null);
  const at = atFraction !== undefined ? (atFraction === null || !length ? null : atFraction * length) : atPx;

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const observer = new ResizeObserver(([entry]) =>
      setLength(Math.round(vertical ? entry.contentRect.height : entry.contentRect.width)),
    );
    observer.observe(box);
    return () => observer.disconnect();
  }, [vertical]);

  const amplitude = fixedAmplitude ?? height * 0.42;
  useLayoutEffect(() => {
    if (!length || at === null) return;
    const mid = height / 2;
    const draw = (center: number) => {
      pos.current = center;
      const path = tracarPacote(length, height, center, { sigma, amplitude, lambda });
      carrier.current?.setAttribute("d", path.portadora);
      upper.current?.setAttribute("d", path.superior);
      lower.current?.setAttribute("d", path.inferior);
      past.current?.setAttribute("x2", String(Math.max(0, center)));
      dot.current?.setAttribute("transform", `translate(${center} ${mid})`);
    };
    const from = pos.current;
    if (reduced || from === null || Math.abs(from - at) < 1) {
      draw(at);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / 520);
      draw(from + (at - from) * (1 - (1 - t) ** 3));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [length, at, sigma, lambda, height, amplitude, reduced]);

  const mid = height / 2;
  const spanLines = spans?.(length).map((span, index) => (
    <line
      key={index}
      className="pn-sinal-span"
      data-tone={span.tone ?? "faint"}
      x1={span.from}
      x2={Math.max(span.from + 2, span.to)}
      y1={mid}
      y2={mid}
    />
  ));
  const svgW = vertical ? height : length;
  const svgH = vertical ? length : height;
  return (
    <div ref={boxRef} className={`pn-sinal${className ? ` ${className}` : ""}`} data-vertical={vertical || undefined} aria-hidden="true">
      {length > 0 && (
        <svg width={svgW} height={svgH} viewBox={`0 0 ${svgW} ${svgH}`}>
          <g transform={vertical ? `rotate(90) translate(0 ${-height})` : undefined}>
            <line className="pn-sinal-axis" x1={0} x2={length} y1={mid} y2={mid} />
            {elapsed && at !== null && <line ref={past} className="pn-sinal-past" x1={0} x2={0} y1={mid} y2={mid} />}
            {!spansOnTop && spanLines}
            <g className="pn-sinal-ticks">
              {ticks?.(length).map((tick) => (
                <React.Fragment key={tick.at}>
                  <line
                    data-strong={tick.strong || undefined}
                    x1={Math.round(tick.at) + 0.5}
                    x2={Math.round(tick.at) + 0.5}
                    y1={mid - tick.size}
                    y2={mid + tick.size}
                  />
                  {tick.label && !vertical && (
                    <text
                      x={tick.at}
                      y={height - 1}
                      textAnchor={tick.at < 8 ? "start" : tick.at > length - 8 ? "end" : "middle"}
                    >
                      {tick.label}
                    </text>
                  )}
                </React.Fragment>
              ))}
            </g>
            {at !== null && (
              <>
                <g className="pn-sinal-envelope">
                  <path ref={upper} />
                  <path ref={lower} />
                </g>
                <path ref={carrier} className="pn-sinal-carrier" pathLength={1000} />
              </>
            )}
            {spansOnTop && spanLines}
            {at !== null && live && (
              <g ref={dot} className="pn-sinal-live">
                <circle className="pn-sinal-live-ring" r={3} />
                <circle className="pn-sinal-live-dot" r={2.5} />
              </g>
            )}
          </g>
        </svg>
      )}
    </div>
  );
}
