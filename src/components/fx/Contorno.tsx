import React from "react";

/**
 * O contorno de luz da prévia de post: um traço que percorre a borda uma vez
 * (stroke-dasharray 1 1 sobre pathLength 1) e um "cometa" brilhante na frente
 * dele. Só a geometria: as classes `${prefixo}-contorno`, `-traco` e `-cometa`
 * recebem a animação no CSS de quem usa (blogCard.css, painelFx.css).
 */
export default function Contorno({ prefixo, rx }: { prefixo: string; rx: number }) {
  return (
    <svg className={`${prefixo}-contorno`}>
      <rect className={`${prefixo}-traco`} width="100%" height="100%" rx={rx} pathLength={1} />
      <rect className={`${prefixo}-cometa`} width="100%" height="100%" rx={rx} pathLength={1} />
    </svg>
  );
}
