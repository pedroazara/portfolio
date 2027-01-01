/** Índice de refração do vidro usado na cena. */
export const INDICE = 1.5;
const RAD = Math.PI / 180;
/** Ângulo (graus) em que a polarização p deixa de ser refletida: tan θ = n. */
export const BREWSTER = Math.atan(INDICE) / RAD;

/** Fração da luz refletida na polarização p (Fresnel), do ar para o vidro. */
export function refletancia(graus: number): number {
  const ci = Math.cos(graus * RAD), ct = Math.sqrt(1 - (Math.sin(graus * RAD) / INDICE) ** 2);
  return ((INDICE * ci - ct) / (INDICE * ci + ct)) ** 2;
}

// Medidas do gráfico (viewBox 320 × 156): 0 a 90° na horizontal, 0 a 25% na vertical.
export const graficoX = (graus: number) => 8 + graus / 90 * 304;
export const graficoY = (fracao: number) => 132 - Math.min(fracao, 0.25) / 0.25 * 112;

/** Traçado SVG da refletância entre dois ângulos. */
export function curva(de: number, ate: number): string {
  let d = "";
  for (let g = de; ; g = Math.min(ate, g + 0.5)) {
    d += `${d ? "L" : "M"}${graficoX(g).toFixed(1)} ${graficoY(refletancia(g)).toFixed(1)}`;
    if (g >= ate) return d;
  }
}
