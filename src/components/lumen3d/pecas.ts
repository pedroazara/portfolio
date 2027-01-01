// Lê o modelo do LumeN (o mesmo da demo do painel), separa a malha em peças
// soltas e diz a que conjunto cada uma pertence e para onde ela vai ao desmontar.
import { BufferGeometry, Float32BufferAttribute, Vector3 } from "three";

type Vetor = [number, number, number];
interface Conjunto { d: Vetor; q: number; r?: number; lado?: number }

export interface PecaSolta {
  /** 0 fixo · 1 amostra (θ) · 2 braço (2θ) · 3 polia do motor · 4 laser */
  grupo: number;
  nome: string;
  cor: number[];
  geo: BufferGeometry;
  meio: Vector3;
  /** Quanto a peça se desloca com o aparelho todo desmontado (mm). */
  destino: Vector3;
  /** Ordem de saída na desmontagem. */
  q: number;
}

// Deslocamento de cada conjunto com o aparelho todo desmontado (mm, na pose do
// CAD: amostra a 56°, braço a 112°). `r` afasta do eixo; `q` é a ordem de saída.
const CONJUNTOS: Record<string, Conjunto> = {
  base:          { d: [0, -75, 0], q: 0 },
  parafusosBase: { d: [0, -28, 0], q: 0.1 },
  suporteMotor:  { d: [75, 0, 0], q: 0.1 },
  parafusosMotor:{ d: [75, 42, 0], q: 0.05 },
  tensor:        { d: [28, 0, 0], q: 0.1 },
  motor:         { d: [155, 4, 0], q: 0.2 },
  poliaMotor:    { d: [75, 78, 0], q: 0.05 },
  correiaAmostra:{ d: [0, -14, 0], q: 0.15 },
  correiaBraco:  { d: [0, 12, 0], q: 0.15 },
  poliaAmostra:  { d: [0, -14, 0], q: 0.15 },
  poliaBraco:    { d: [0, 12, 0], q: 0.15 },
  portico:       { d: [0, 75, 0], q: 0.2 },
  retentores:    { d: [0, 75, 0], r: 42, q: 0.1 },
  rotor:         { d: [0, 105, 0], q: 0.25 },
  eixo:          { d: [0, 60, 0], q: 0.25 },
  braco:         { d: [0, 125, 0], q: 0.3 },
  torre:         { d: [0, 125, 0], r: 34, q: 0.25 },
  detector:      { d: [0, 125, 0], r: 66, q: 0.2 },
  botoes:        { d: [0, 125, 0], r: 96, q: 0.1 },
  trilho:        { d: [0, 168, 0], q: 0.3 },
  carro:         { d: [0, 196, 0], q: 0.25 },
  bloco:         { d: [0, 226, 0], q: 0.2 },
  amostra:       { d: [0, 226, 0], lado: 46, q: 0.1 },
  grampo:        { d: [0, 256, 0], q: 0.05 },
  laser:         { d: [0, 0, 0], q: 0 },
};

function classificar(grupo: number, cor: number[], lo: number[], hi: number[], tris: number): string {
  const c = cor.join(), y = (lo[1] + hi[1]) / 2, metal = c === "178,184,194";
  const raio = Math.hypot((lo[0] + hi[0]) / 2, (lo[2] + hi[2]) / 2);
  if (grupo === 4) return "laser";
  if (grupo === 3) return "poliaMotor";
  if (grupo === 0) {
    if (c === "245,179,0") return "base";
    if (c === "24,24,27") return y < 46 ? "correiaAmostra" : "correiaBraco";
    if (c === "30,32,37") return "motor";
    if (c === "52,57,66") return lo[0] > 50 ? "suporteMotor" : "portico";
    if (y > 55) return "retentores";
    if (y > 20) return "parafusosMotor";
    return Math.abs(lo[2] + hi[2]) < 4 ? "tensor" : "parafusosBase";
  }
  if (grupo === 2) {
    if (c === "16,17,20" || (c === "245,179,0" && hi[1] < 65)) return "poliaBraco";
    if (c === "52,57,66") return "rotor";
    if (tris === 392 || raio < 30) return "braco";
    if (c === "226,160,0") return "botoes";
    if (c === "226,229,234" || c === "40,44,60" || c === "240,240,240") return "detector";
    return "torre";
  }
  if (c === "185,228,250") return "amostra";
  if (c === "16,17,20" || hi[1] < 50) return "poliaAmostra";
  if (c === "128,188,244") return y > 180 ? "grampo" : "bloco";
  if (c === "36,99,190") return lo[1] < 120 ? "trilho" : "carro";
  if (metal && lo[1] < 30) return "eixo";
  if (y > 168) return "grampo";
  if (y > 139) return "bloco";
  return raio > 20 ? "trilho" : "carro";
}

export async function carregar(url: string, signal: AbortSignal): Promise<PecaSolta[]> {
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error(`modelo: HTTP ${r.status}`);
  const buf = await r.arrayBuffer(), dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x44334d4c) throw new Error("modelo inválido");

  const soltas: PecaSolta[] = [];
  for (let i = 0, o = 12, n = dv.getUint32(8, true); i < n; i++) {
    const [grupo, , nv, ni] = [0, 4, 8, 12].map((k) => dv.getUint32(o + k, true));
    o += 16; const v0 = o; o += nv * 12;
    const idx = new Uint16Array(buf.slice(o, o + ni * 2)); o += ni * 2 + (ni % 2) * 2;
    const cor = (k: number) => [9, 10, 11].map((d) => dv.getUint8(v0 + k * 12 + d));

    // união dos vértices que se tocam e têm a mesma cor: cada conjunto é uma peça
    const pai = Int32Array.from({ length: nv }, (_, k) => k);
    const raiz = (x: number) => { while (pai[x] !== x) x = pai[x] = pai[pai[x]]; return x; };
    const visto = new Map<string, number>();
    for (let k = 0; k < nv; k++) {
      const p = v0 + k * 12, chave = `${dv.getInt16(p, true)},${dv.getInt16(p + 2, true)},${dv.getInt16(p + 4, true)},${cor(k)}`;
      if (visto.has(chave)) pai[raiz(k)] = raiz(visto.get(chave)!); else visto.set(chave, k);
    }
    for (let k = 0; k < ni; k += 3) { pai[raiz(idx[k])] = raiz(idx[k + 1]); pai[raiz(idx[k])] = raiz(idx[k + 2]); }
    const porRaiz = new Map<number, number[]>();
    idx.forEach((v) => { const z = raiz(v); if (!porRaiz.has(z)) porRaiz.set(z, []); porRaiz.get(z)!.push(v); });

    for (const lista of porRaiz.values()) {
      const novo = new Map<number, number>(), pos: number[] = [], nor: number[] = [], ind: number[] = [];
      for (const v of lista) {
        if (!novo.has(v)) {
          const p = v0 + v * 12; novo.set(v, novo.size);
          for (let d = 0; d < 3; d++) { pos.push(dv.getInt16(p + d * 2, true) / 80); nor.push(dv.getInt8(p + 6 + d) / 127); }
        }
        ind.push(novo.get(v)!);
      }
      const g = new BufferGeometry();
      g.setAttribute("position", new Float32BufferAttribute(pos, 3));
      g.setAttribute("normal", new Float32BufferAttribute(nor, 3));
      g.setIndex(ind); g.computeBoundingBox();
      const caixa = g.boundingBox!, { min, max } = caixa, c = cor(lista[0]);
      const nome = classificar(grupo, c, min.toArray(), max.toArray(), ind.length / 3), conj = CONJUNTOS[nome];
      const meio = caixa.getCenter(new Vector3());
      const destino = new Vector3(...conj.d);
      if (conj.r) destino.add(new Vector3(meio.x, 0, meio.z).setLength(conj.r));
      // a lâmina sai pela frente, na direção da própria normal (56° na pose do CAD)
      if (conj.lado) destino.add(new Vector3(-Math.sin(56 * Math.PI / 180), 0, -Math.cos(56 * Math.PI / 180)).multiplyScalar(conj.lado));
      soltas.push({ grupo, nome, cor: c, geo: g, meio, destino, q: conj.q });
    }
  }
  return soltas;
}
