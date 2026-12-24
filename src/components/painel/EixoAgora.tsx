import React from "react";
import Sinal, { type Span, type Tick } from "./Sinal";
import { EIXO_ATE, EIXO_DE, fracaoDoEixo, type EixoDoDia } from "../../lib/painelEixo";

/**
 * O eixo de agora, no topo do dia aberto: 06–24 h graduado, os compromissos
 * como trechos (o que já passou apagado, o que está acontecendo no acento)
 * e, no dia de hoje, o pacote de onda na hora de agora. Embaixo, "x/y feitos
 * hoje" com uma marca por item. O número fica para o leitor de tela; o
 * desenho, não.
 */
export default function EixoAgora({ eixo, isToday }: { eixo: EixoDoDia; isToday: boolean }) {
  const x = (minutos: number, length: number) => fracaoDoEixo(minutos) * length;
  const ticks = (length: number): Tick[] => {
    const list: Tick[] = [];
    for (let h = EIXO_DE / 60; h <= EIXO_ATE / 60; h++) {
      const strong = h % 6 === 0;
      const labelled = h % 3 === 0;
      list.push({
        at: Math.min(length - 0.5, x(h * 60, length)),
        size: strong ? 5 : labelled ? 3.5 : 2,
        strong,
        label: labelled ? String(h).padStart(2, "0") : undefined,
      });
    }
    return list;
  };
  const spans = (length: number): Span[] =>
    eixo.trechos.map((trecho) => ({
      from: trecho.de * length,
      to: trecho.ate * length,
      tone: trecho.estado === "agora" ? "accent" : trecho.estado === "passou" ? "faint" : "ink",
    }));
  const { feitos, total } = eixo;
  return (
    <div className="pn-eixo" data-today={isToday || undefined}>
      <Sinal
        className="pn-eixo-sinal"
        atFraction={isToday ? eixo.agora : null}
        sigma={11}
        height={50}
        amplitude={13}
        lambda={6.5}
        ticks={ticks}
        spans={spans}
        elapsed
        live
      />
      {total > 0 && (
        <p className="pn-eixo-foot">
          <span className="pn-mono">
            {feitos}/{total} feitos{isToday ? " hoje" : ""}
          </span>
          <span className="pn-eixo-marks" aria-hidden="true">
            {Array.from({ length: Math.min(total, 24) }, (_, i) => (
              <i key={i} data-done={i < feitos || undefined} />
            ))}
          </span>
        </p>
      )}
    </div>
  );
}
