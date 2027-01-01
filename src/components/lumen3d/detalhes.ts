import { Box3, Quaternion, Vector3, type Object3D } from "three";
import type { PecaSolta } from "./pecas";

/** Os dois conjuntos que se abrem com um clique, e os ajustes de cada um (seção 3.2 do artigo). */
export type Detalhe = "amostra" | "braco";
export type Ajuste = "posicao" | "inclinacao" | "grampo" | "altura" | "lateral";
export const AJUSTES: Record<Ajuste, { min: number }> = {
  posicao: { min: -1 }, inclinacao: { min: -1 }, grampo: { min: 0 }, altura: { min: -1 }, lateral: { min: -1 },
};

const RAD = Math.PI / 180;
// Direções na pose do CAD: a normal da lâmina (amostra a 56°) e o braço (a 112°).
const NORMAL = new Vector3(-Math.sin(56 * RAD), 0, -Math.cos(56 * RAD));
const TANGENTE = new Vector3(-NORMAL.z, 0, NORMAL.x);
const BRACO = new Vector3(-Math.sin(112 * RAD), 0, -Math.cos(112 * RAD));
const LADO_BRACO = new Vector3(-BRACO.z, 0, BRACO.x);
const VERTICAL = new Vector3(0, 1, 0);
/** Pino do bloco basculante, na altura do feixe. */
const PINO = new Vector3(4.5, 136.5, 3);
const CURSO = { posicao: 6, inclinacao: 4 * RAD, grampo: 9, saida: 40, altura: 8, lateral: 3 };

/**
 * Voltas dos parafusos do meio ao fim do curso. Na máquina são mais (até 12, com
 * passo de 0,5 mm), mas nessa velocidade a cabeça sextavada pareceria parada na tela.
 */
const VOLTAS = 2;

const DO_PORTA = new Set(["trilho", "carro", "bloco", "amostra", "grampo"]);
const DO_BRACO = new Set(["braco", "torre", "detector", "botoes"]);

export interface Papel {
  conjunto: Detalhe | null;
  /** Ajustes que deslocam a peça. */
  move: ReadonlySet<Ajuste>;
  /** Parafuso, porca de trava ou botão que gira no próprio eixo enquanto o ajuste anda. */
  giro?: { ajuste: Ajuste; eixo: Vector3 };
  especial?: "molaGrampo" | "molaInclinacao" | "parafusoInclinacao";
}

const papel = (conjunto: Detalhe, move: Ajuste[] = [], resto: Partial<Papel> = {}): Papel => ({ conjunto, move: new Set(move), ...resto });

/**
 * O que cada peça faz em cada ajuste.
 *
 * Porcas e parafusos foram conferidos pela posição em que encaixam no CAD. Em cada
 * ajuste há duas porcas: a de trava, que gira com o parafuso dentro de uma janela,
 * e a cativa, presa na peça em que a rosca trabalha.
 */
export function papelDe(p: PecaSolta): Papel {
  const metal = p.cor[0] === 178, tris = p.geo.index!.count / 3, y = p.meio.y;
  if (DO_PORTA.has(p.nome)) {
    const d = p.meio.dot(NORMAL); // distância do eixo de rotação, na direção da lâmina
    if (metal && p.nome !== "grampo") {
      if (y < 134) { // fuso do carro, na altura de 132 mm, e as travas laterais, a 130 mm
        if (d > 20 && d < 24) return papel("amostra", ["posicao"]); // porca cativa do carro
        if (d > 24) return papel("amostra", [], { giro: { ajuste: "posicao", eixo: NORMAL } }); // fuso e porca de trava
        return papel("amostra"); // travas: são do trilho
      }
      if (y < 139) return papel("amostra", ["posicao"]); // pino do bloco, apoiado nas colunas do carro
      if (y > 153) return tris === 144
        ? papel("amostra", ["posicao"], { especial: "parafusoInclinacao", giro: { ajuste: "inclinacao", eixo: NORMAL } })
        : papel("amostra", ["posicao"]); // porca cativa da coluna
      if (tris > 1000) return papel("amostra", ["posicao"], { especial: "molaInclinacao" });
      return papel("amostra", ["posicao", "inclinacao"]); // parafuso da mola e sua porca, presos no bloco
    }
    if (p.nome === "trilho") return papel("amostra");
    if (p.nome === "carro") return papel("amostra", ["posicao"]);
    const sapata = p.nome === "bloco" && tris === 64;
    return papel("amostra", p.nome === "bloco" && !sapata ? ["posicao", "inclinacao"] : ["posicao", "inclinacao", "grampo"],
      metal && tris > 1000 ? { especial: "molaGrampo" } : {});
  }
  if (DO_BRACO.has(p.nome)) {
    if (p.nome === "braco") return papel("braco");
    const { min, max } = p.geo.boundingBox!, d = p.meio.dot(BRACO), lado = p.meio.dot(LADO_BRACO);
    // fuso da altura com o botão de cima e a porca de trava, na janela da torre
    if (y > 155 || (metal && max.y - min.y > 40)) return papel("braco", [], { giro: { ajuste: "altura", eixo: VERTICAL } });
    if (p.nome === "detector") return papel("braco", ["altura", "lateral"]);
    // O fuso lateral rosqueia na porca do cursor e leva o carrinho junto: ele, o botão e a
    // porca de trava andam e giram; a porca do cursor fica.
    if (y < 115 && p.nome === "botoes" || (metal && y < 115 && Math.abs(lado) > 2)) return papel("braco", ["altura", "lateral"], { giro: { ajuste: "lateral", eixo: LADO_BRACO } });
    // à frente da torre, acima do fuso: o carrinho lateral e o parafuso que segura o detector
    return papel("braco", d < 66 && y > 115 ? ["altura", "lateral"] : ["altura"]);
  }
  return { conjunto: null, move: new Set() };
}

const rotacao = new Quaternion(), desvio = new Vector3();
function girarEm(no: Object3D, eixo: Vector3, angulo: number, centro: Vector3) {
  no.quaternion.copy(rotacao.setFromAxisAngle(eixo, angulo));
  no.position.add(centro).sub(desvio.copy(centro).applyQuaternion(rotacao));
}

/** Soma à posição atual do nó o deslocamento dos ajustes (cada valor vai de -1 ou 0 a 1). */
export function aplicarAjustes(no: Object3D, p: PecaSolta & { papel: Papel }, v: Record<Ajuste, number>) {
  const { move, giro, especial } = p.papel, inclina = v.inclinacao * CURSO.inclinacao;
  no.quaternion.identity(); no.scale.setScalar(1);
  if (giro) girarEm(no, giro.eixo, v[giro.ajuste] * VOLTAS * 2 * Math.PI, p.meio);
  if (move.has("inclinacao")) girarEm(no, TANGENTE, inclina, PINO);
  // o parafuso de cima avança o mesmo que a face do bloco recua na altura dele; a mola acompanha metade
  if (especial === "parafusoInclinacao") no.position.addScaledVector(NORMAL, -Math.sin(inclina) * (p.meio.y - PINO.y));
  if (especial === "molaInclinacao") no.position.addScaledVector(NORMAL, -Math.sin(inclina) * (p.meio.y - PINO.y) / 2);
  if (move.has("posicao")) no.position.addScaledVector(NORMAL, v.posicao * CURSO.posicao);
  if (move.has("altura")) no.position.y += v.altura * CURSO.altura;
  if (move.has("lateral")) no.position.addScaledVector(LADO_BRACO, v.lateral * CURSO.lateral);
  if (!move.has("grampo")) return;
  const sobe = Math.min(1, v.grampo * 2) * CURSO.grampo;
  if (p.nome === "amostra") no.position.addScaledVector(NORMAL, Math.max(0, v.grampo * 2 - 1) * CURSO.saida);
  else if (especial === "molaGrampo") { // encolhe contra o topo do bloco
    const { min, max } = p.geo.boundingBox!, k = (max.y - min.y - sobe) / (max.y - min.y);
    no.scale.y = k; no.position.y += max.y * (1 - k);
  } else no.position.y += sobe;
}

/** Câmera de cada conjunto, na pose do CAD: fechado (mexendo num ajuste) e aberto (peças separadas). */
export const VISTAS: Record<Detalhe, { grupo: number; az: number; el: number; fechado: [Vector3, number]; aberto: [Vector3, number]; ref: string }> = {
  amostra: { grupo: 1, az: 262, el: 20, fechado: [new Vector3(0, 155, 0), 400], aberto: [new Vector3(-8, 196, -6), 650], ref: "trilho" },
  braco: { grupo: 2, az: 84, el: 22, fechado: [new Vector3(-46, 130, 18), 430], aberto: [new Vector3(-78, 130, 30), 620], ref: "braco" },
};

/** Caixa, na pose do CAD, em volta do que o rótulo do conjunto precisa contornar. */
export function caixaDe(pecas: (PecaSolta & { papel: Papel })[], d: Detalhe) {
  const b = new Box3();
  for (const p of pecas) if (p.papel.conjunto === d && p.nome !== "braco") b.union(p.geo.boundingBox!);
  return b;
}
