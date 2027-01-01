import { readFileSync } from "node:fs";
import { Object3D, Vector3 } from "three";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { aplicarAjustes, papelDe, type Ajuste, type Papel } from "./detalhes";
import { carregar, type PecaSolta } from "./pecas";

type Peca = PecaSolta & { papel: Papel };
let pecas: Peca[];
beforeAll(async () => {
  vi.stubGlobal("fetch", async () => new Response(readFileSync("public/demos/lumen/modelo.bin")));
  pecas = (await carregar("modelo", new AbortController().signal)).map((p) => ({ ...p, papel: papelDe(p) }));
});
afterAll(() => vi.unstubAllGlobals());

/** Peça pelo centro: distância na direção do braço ou da lâmina (graus no CAD) e altura, em mm. */
function em(grupo: number, graus: number, ao: number, y: number, lado = 0) {
  const a = graus * Math.PI / 180, x = -Math.sin(a) * ao + Math.cos(a) * lado, z = -Math.cos(a) * ao - Math.sin(a) * lado;
  const alvo = new Vector3(x, y, z), perto = pecas.filter((p) => p.grupo === grupo).sort((p, q) => p.meio.distanceTo(alvo) - q.meio.distanceTo(alvo))[0];
  expect(perto.meio.distanceTo(alvo)).toBeLessThan(1.5);
  return perto;
}
const peca = (nome: string, tris: number) => pecas.find((p) => p.nome === nome && p.geo.index!.count / 3 === tris)!;
function estado(p: Peca, ajuste: Ajuste, valor = 0.3) {
  const no = new Object3D();
  aplicarAjustes(no, p, { posicao: 0, inclinacao: 0, grampo: 0, altura: 0, lateral: 0, [ajuste]: valor });
  const centro = p.meio.clone().applyQuaternion(no.quaternion).add(no.position).sub(p.meio);
  return { anda: centro.length() > 0.05, gira: no.quaternion.angleTo(new Object3D().quaternion) > 0.3, centro };
}

describe("ajustes do LumeN", () => {
  it("frente e trás: o fuso gira no lugar e a porca cativa anda com o carro", () => {
    const fuso = estado(em(1, 56, 33.5, 132), "posicao"), porca = estado(em(1, 56, 22, 132), "posicao"), carro = estado(peca("carro", 518), "posicao");
    expect(fuso).toMatchObject({ anda: false, gira: true });
    expect(estado(em(1, 56, 34.4, 133), "posicao")).toMatchObject({ anda: false, gira: true });
    expect(porca).toMatchObject({ anda: true, gira: false });
    expect(porca.centro.distanceTo(carro.centro)).toBeLessThan(1e-6);
    expect(estado(em(1, 56, 3.4, 130, -16), "posicao").anda).toBe(false);
  });
  it("inclinação: o parafuso de cima avança girando; o da mola se inclina com o bloco", () => {
    expect(estado(em(1, 56, -16.9, 156.5), "inclinacao", 1)).toMatchObject({ anda: true });
    expect(estado(em(1, 56, -16.9, 156.5), "inclinacao")).toMatchObject({ gira: true });
    expect(estado(em(1, 56, -16, 156.5), "posicao").anda).toBe(true);
    expect(em(1, 56, -5.5, 146.5).papel.move.has("inclinacao")).toBe(true);
    expect(em(1, 56, -17, 146.6).papel.move.has("posicao")).toBe(true);
  });
  it("altura: o fuso gira no lugar e a porca sobe com o cursor", () => {
    expect(estado(em(2, 112, 74.5, 143.8), "altura")).toMatchObject({ anda: false, gira: true });
    expect(estado(em(2, 112, 74.4, 158.3), "altura")).toMatchObject({ anda: false, gira: true });
    expect(estado(em(2, 112, 74.4, 135.7), "altura")).toMatchObject({ anda: true, gira: false });
  });
  it("lateral: fuso, botão e porca de trava andam com o carrinho; a porca do cursor fica", () => {
    for (const p of [peca("botoes", 240), peca("torre", 68)]) expect(p).toBeDefined();
    const laterais = pecas.filter((p) => p.papel.giro?.ajuste === "lateral");
    expect(laterais).toHaveLength(3);
    const carrinho = estado(peca("torre", 186), "lateral");
    for (const p of laterais) {
      expect(estado(p, "lateral").gira).toBe(true);
      expect(estado(p, "lateral").centro.distanceTo(carrinho.centro)).toBeLessThan(1e-6);
    }
    expect(estado(em(2, 112, 63.4, 111.5), "lateral")).toMatchObject({ anda: false, gira: false });
    expect(estado(peca("torre", 344), "lateral").anda).toBe(false);
  });
});
