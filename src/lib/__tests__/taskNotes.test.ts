import { describe, expect, it } from "vitest";
import { addLine, noteSteps, removeLine, replaceText, splitNotes, toggleStep } from "../taskNotes";

const notes = "Ter cinco pontos.\nCom calma.\n\n- [x] Pesar\n- [ ] Medir\nhttps://example.com/tabela";
const mixed = "Montagem:\n- [ ] Base\nTeste:\n- [ ] Ligar\nhttps://example.com";

describe("notas da tarefa", () => {
  it("separa o texto dos passos e links", () => {
    const parts = splitNotes(notes);
    expect(parts.text).toBe("Ter cinco pontos.\nCom calma.");
    expect(parts.lines.map((line) => [line.kind, line.label, line.done])).toEqual([
      ["step", "Pesar", true],
      ["step", "Medir", false],
      ["link", "https://example.com/tabela", false],
    ]);
  });

  it("não separa quando há texto entre os passos", () => {
    expect(splitNotes(mixed)).toEqual({ text: mixed, tail: "", lines: [] });
    expect(replaceText(mixed, mixed, mixed)).toBe(mixed);
    expect(noteSteps(mixed)).toHaveLength(2);
  });

  it("marcar um passo muda só aquela linha", () => {
    const [, medir] = noteSteps(notes);
    expect(toggleStep(notes, medir)).toBe(notes.replace("- [ ] Medir", "- [x] Medir"));
    const [, ligar] = noteSteps(mixed);
    expect(toggleStep(mixed, ligar)).toBe(mixed.replace("- [ ] Ligar", "- [x] Ligar"));
    const windows = "a\r\n- [ ] b\r\nc";
    expect(toggleStep(windows, noteSteps(windows)[0])).toBe("a\r\n- [x] b\r\nc");
  });

  it("acha o passo que mudou de lugar e ignora o que sumiu", () => {
    const [, medir] = noteSteps(notes);
    expect(toggleStep(`Nova linha\n${notes}`, medir)).toContain("- [x] Medir");
    expect(toggleStep("outra coisa", medir)).toBe("outra coisa");
    expect(removeLine("outra coisa", medir)).toBe("outra coisa");
  });

  it("não muda nada quando o texto é o mesmo e guarda os passos quando muda", () => {
    expect(replaceText(notes, splitNotes(notes).text, splitNotes(notes).text)).toBe(notes);
    expect(replaceText(notes, splitNotes(notes).text, "Outro objetivo")).toBe("Outro objetivo\n- [x] Pesar\n- [ ] Medir\nhttps://example.com/tabela");
    expect(replaceText(notes, splitNotes(notes).text, "")).toBe("- [x] Pesar\n- [ ] Medir\nhttps://example.com/tabela");
    expect(replaceText("só texto", "só texto", "  ")).toBeNull();
    expect(replaceText(null, "", "")).toBeNull();
  });

  it("passo novo vai depois do último passo; endereço, para o fim", () => {
    expect(addLine(notes, "Anotar")).toBe(notes.replace("- [ ] Medir", "- [ ] Medir\n- [ ] Anotar"));
    expect(addLine(notes, "https://a.com")).toBe(`${notes}\nhttps://a.com`);
    expect(addLine("objetivo\nhttps://a.com", "Passo")).toBe("objetivo\n- [ ] Passo\nhttps://a.com");
    expect(addLine(null, "Passo")).toBe("- [ ] Passo");
    expect(addLine(notes, "  ")).toBe(notes);
  });

  it("tira uma linha e zera quando não sobra nada", () => {
    expect(removeLine("- [ ] a", noteSteps("- [ ] a")[0])).toBeNull();
    expect(removeLine(notes, noteSteps(notes)[0])).toBe(notes.replace("- [x] Pesar\n", ""));
  });

  it("keeps steps added or ticked while the text was being written", () => {
    // O endereço digitado já tinha sido gravado como parte do texto; um passo entrou depois.
    expect(replaceText("Ver\nhttps://a.com\n- [x] Medir", "Ver\nhttps://a.com", "Ver tudo")).toBe("Ver tudo\n- [x] Medir");
    expect(replaceText("- [ ] Medir", "", "Objetivo")).toBe("Objetivo\n- [ ] Medir");
    // Mudado em outra sessão: fica o texto de agora, com os passos de lá.
    expect(replaceText("Outro\n- [ ] Medir", "Ver", "Ver tudo")).toBe("Ver tudo\n- [ ] Medir");
    expect(replaceText("Verde\n- [ ] Medir", "Ver", "Ver tudo")).toBe("Ver tudo\n- [ ] Medir");
  });
});
