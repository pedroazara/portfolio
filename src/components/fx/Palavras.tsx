import React from "react";

interface PalavrasProps {
  texto: string;
  /** Classe das palavras que entram em foco (as de antes ficam como estão). */
  classe: string;
  /** Índice da primeira palavra que entra em foco; as anteriores já estão à vista. */
  desde?: number;
  /** Espera antes da primeira, em ms. */
  base?: number;
  /** Intervalo máximo entre duas palavras, em ms. */
  passo?: number;
  /** Tempo máximo para todas entrarem: texto longo não alonga a animação. */
  janela?: number;
}

/**
 * Texto separado em palavras que entram em foco (desfoque → nítido) na ordem
 * de leitura, cada uma com o seu --atraso. Veio da prévia de post do blog;
 * o CSS de quem usa decide como a palavra entra.
 */
export default function Palavras({ texto, classe, desde = 0, base = 120, passo = 18, janela = 500 }: PalavrasProps) {
  const palavras = texto.trim().split(/\s+/);
  const intervalo = Math.min(passo, janela / Math.max(1, palavras.length - desde));
  return (
    <>
      {palavras.map((palavra, i) => {
        const oculta = i >= desde;
        return (
          // A chave muda junto com `oculta`: um elemento novo já nasce invisível, em
          // vez de fazer a transição de visível para escondido antes de aparecer.
          <React.Fragment key={oculta ? `oculta-${i}` : i}>
            {i > 0 && " "}
            <span
              data-palavra
              className={oculta ? classe : undefined}
              style={oculta ? ({ "--atraso": `${Math.round(base + (i - desde) * intervalo)}ms` } as React.CSSProperties) : undefined}
            >
              {palavra}
            </span>
          </React.Fragment>
        );
      })}
    </>
  );
}
