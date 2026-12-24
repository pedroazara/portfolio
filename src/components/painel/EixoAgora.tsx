import React, { useEffect, useState } from "react";
import Sinal, { type Span, type Tick } from "./Sinal";
import { EIXO_ATE, EIXO_DE, fracaoDoEixo, linhaDoAgora, type EixoDoDia } from "../../lib/painelEixo";

/**
 * O eixo de agora, no topo do dia aberto: 06–24 h, os compromissos como
 * trechos (o que já passou apagado, o que está acontecendo no acento, por
 * cima do pacote) e, só no dia de hoje, o pacote de onda na hora de agora —
 * o único lugar do painel onde a onda aparece. Embaixo, a linha que diz o
 * que o desenho mostra: "agora 14:32 · Revisão até 15:30 · próximo 18:30
 * Academia". Em outro dia sem compromisso com hora, o eixo não aparece.
 */
export default function EixoAgora({ eixo, now }: { eixo: EixoDoDia; now: number | null }) {
  const isToday = now !== null;
  const linha = linhaDoAgora(eixo, now);
  // A onda viva sossega depois de uns segundos; volta ao voltar para a aba.
  const [vez, setVez] = useState(0);
  useEffect(() => {
    if (!isToday) return;
    const onVisible = () => document.visibilityState === "visible" && setVez((n) => n + 1);
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [isToday]);
  if (!linha) return null;
  const x = (minutos: number, length: number) => fracaoDoEixo(minutos) * length;
  const ticks = (length: number): Tick[] => {
    const list: Tick[] = [];
    for (let h = EIXO_DE / 60; h <= EIXO_ATE / 60; h += 3) {
      const labelled = h % 6 === 0;
      list.push({
        at: Math.min(length - 0.5, x(h * 60, length)),
        size: labelled ? 4 : 2,
        strong: labelled,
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
  return (
    <div className="pn-eixo" data-today={isToday || undefined}>
      <Sinal
        key={vez}
        className="pn-eixo-sinal"
        atFraction={isToday ? eixo.agora : null}
        sigma={6}
        height={34}
        amplitude={9}
        lambda={5}
        ticks={ticks}
        spans={spans}
        spansOnTop
        elapsed
        live
      />
      <p className="pn-eixo-linha pn-mono">
        {linha.agora ? (
          <>
            <span className="pn-eixo-seg pn-eixo-agora">agora {linha.agora}</span>
            {linha.atual && (
              <span className="pn-eixo-seg">
                <span aria-hidden="true">&nbsp;·&nbsp;</span>
                <span className="pn-eixo-nome">{linha.atual.titulo}</span> até {linha.atual.ate}
              </span>
            )}
            <span className="pn-eixo-seg">
              <span aria-hidden="true">&nbsp;·&nbsp;</span>
              {linha.proximo ? (
                <>
                  próximo {linha.proximo.hora} <span className="pn-eixo-nome">{linha.proximo.titulo}</span>
                </>
              ) : (
                <>{linha.atual ? "depois, nada marcado" : "nada mais marcado hoje"}</>
              )}
            </span>
          </>
        ) : (
          linha.resumo
        )}
      </p>
    </div>
  );
}
