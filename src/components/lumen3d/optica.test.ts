import { describe, expect, it } from "vitest";
import { BREWSTER, curva, refletancia } from "./optica";

describe("óptica da cena do LumeN", () => {
  it("zera a reflexão no ângulo de Brewster do vidro", () => {
    expect(BREWSTER).toBeCloseTo(56.31, 2);
    expect(refletancia(BREWSTER)).toBeCloseTo(0, 10);
  });
  it("reflete 4% em incidência normal e sobe depois do mínimo", () => {
    expect(refletancia(0)).toBeCloseTo(0.04, 10);
    expect(refletancia(80)).toBeGreaterThan(0.2);
  });
  it("desenha a curva até o ângulo pedido", () => {
    expect(curva(12, 12.2).match(/[ML]/g)).toEqual(["M", "L"]);
    expect(curva(0, 80).match(/L/g)).toHaveLength(160);
  });
});
