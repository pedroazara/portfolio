import { describe, expect, it } from "vitest";
import { readDate } from "../dateWords";

// Quarta, 23 de dezembro de 2026.
const read = (text: string) => {
  const found = readDate(text, "2026-12-23");
  return found && [found.title, found.day, found.words];
};

describe("data escrita na tarefa", () => {
  it("lê palavras claras no fim", () => {
    expect(read("Comprar cola amanhã")).toEqual(["Comprar cola", "2026-12-24", "amanhã"]);
    expect(read("Comprar cola hj")).toEqual(["Comprar cola", "2026-12-23", "hj"]);
    expect(read("Imprimir a peça na sexta-feira")).toEqual(["Imprimir a peça", "2026-12-25", "sexta-feira"]);
    expect(read("Ligar para o laboratório até ter")).toEqual(["Ligar para o laboratório", "2026-12-29", "ter"]);
    expect(read("Pagar a peça dia 30")).toEqual(["Pagar a peça", "2026-12-30", "dia 30"]);
    expect(read("Entregar 8 de janeiro")).toEqual(["Entregar", "2027-01-08", "8 de janeiro"]);
  });

  it("o mesmo dia da semana é o da semana que vem, e dia que já passou vai para o mês seguinte", () => {
    expect(read("Medir quarta")?.[1]).toBe("2026-12-30");
    expect(read("Medir dia 5")?.[1]).toBe("2027-01-05");
    expect(read("Medir dia 31")?.[1]).toBe("2026-12-31");
  });

  it("deixa em paz a palavra que faz parte da frase", () => {
    for (const text of [
      "Comparar com a medida de sexta",
      "Rever os dados da segunda",
      "Usar a referência [2] e a razão 3/4",
      "amanhã",
      "Entregar 31 de fevereiro",
      "Rever a nota de 3 de março de 2020",
      "Sextante",
    ])
      expect(read(text), text).toBeNull();
  });
});
