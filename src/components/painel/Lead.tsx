import React, { useRef } from "react";
import Palavras from "../fx/Palavras";

/**
 * A frase de abertura em serifa. Como o resumo na prévia de post do blog,
 * as palavras entram em foco na ordem de leitura — uma vez, quando a tela
 * aparece. Quando a frase muda depois (outro dia), o texto inteiro troca
 * num crossfade curto, sem as palavras nem o violeta.
 */
export default function Lead({ text }: { text: string }) {
  const first = useRef(text);
  return (
    <p className="pn-lead">
      {text === first.current ? (
        <Palavras texto={text} classe="pn-palavra" base={60} passo={32} janela={640} />
      ) : (
        <span key={text} className="pn-lead-troca">
          {text}
        </span>
      )}
    </p>
  );
}
