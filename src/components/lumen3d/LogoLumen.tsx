/**
 * A logo do LumeN, com a mesma composição da capa do projeto.
 *
 * A entrada, que roda uma vez ao abrir a página, repete o que o aparelho faz: o
 * detector corre pelo arco enquanto a amostra gira a metade, e então o feixe
 * chega, reflete e acende o letreiro. Os movimentos estão em cenaLumen.css.
 */
export default function LogoLumen() {
  return (
    <svg className="lumen3d-logo" viewBox="4 14 886 372" role="img" aria-label="LumeN">
      <g className="logo-guia" fill="none" strokeWidth="3">
        <circle cx="200" cy="200" r="182" />
        <path d="M178,244 L113,90" strokeDasharray="8 10" />
      </g>
      <path className="logo-arco" pathLength="1" d="M93.9,93.9 A150,150 0 1 1 70.1,275" strokeWidth="18" />
      <path className="logo-feixe" pathLength="1" d="M8,244 H178 L315,104" fill="none" strokeWidth="11" />
      <g className="logo-detector"><rect x="291.9" y="80.6" width="46" height="46" transform="rotate(-40 314.9 103.6)" /></g>
      <g className="logo-amostra"><rect x="150.3" y="243.1" width="64" height="22" transform="rotate(-22.8 182.3 254.1)" /></g>
      <g transform="translate(444.4 140) scale(.8889)" strokeWidth="20">
        <path className="logo-letra" d="M0,0 H20 V90 H78 V110 H0 Z" />
        <g className="logo-letra"><path className="logo-traco" d="M102,32 V72 A28,28 0 0 0 158,72 V32" /><rect x="148" y="60" width="20" height="50" /></g>
        <path className="logo-letra logo-traco" d="M192,32 V110 M192,67 A25,25 0 0 1 242,67 V110 M242,67 A25,25 0 0 1 292,67 V110" />
        <path className="logo-letra logo-traco" d="M383,63.5 A29,29 0 1 0 377.2,89.6" />
        <g className="logo-letra"><rect x="408" width="20" height="110" /><rect x="476" width="20" height="110" /><polygon points="408,0 434,0 496,110 470,110" /></g>
        <rect className="logo-luz" x="349" y="64" width="59" height="14" />
      </g>
    </svg>
  );
}
