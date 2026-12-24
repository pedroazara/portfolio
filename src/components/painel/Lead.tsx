import React from "react";
import Palavras from "../fx/Palavras";

/**
 * A frase de abertura em serifa. Como o resumo na prévia de post do blog,
 * as palavras entram em foco na ordem de leitura; quando a frase muda (outro
 * dia), entram de novo.
 */
export default function Lead({ text }: { text: string }) {
  return (
    <p className="pn-lead">
      <Palavras key={text} texto={text} classe="pn-palavra" base={60} passo={32} janela={640} />
    </p>
  );
}
